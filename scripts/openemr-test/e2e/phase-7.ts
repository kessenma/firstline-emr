// Phase 7 end-to-end check: the read-only FHIR API, driven by the sample client
// (scripts/fhir-api-client/) against a scratch stack. No OpenEMR needed. Made-up data only.
//
//   BASE_URL=http://localhost:3476 DATABASE_URL=postgres://… bun scripts/openemr-test/e2e/phase-7.ts
//
// What it does, in order: checks the API is off (every /api/fhir path 404) while no client
// exists; makes a mission with two made-up patients; registers two clients through the admin
// routes with keys made at run time (a mission-scoped one with a pasted ES384 key set, an
// all-patients one with an RS384 key set served at a local URL), and checks a pasted private key
// and a non-admin are refused; discovery and metadata; tokens (and a wrong key, a replayed
// assertion); reads and searches of a patient's problems, paging through `next` links, a
// patient of another mission (404), a deleted patient (410); bulk exports at system, Patient and
// Group level with `_since` after deleting a made-up patient (it and its problems are in
// `deleted`, only changed records in `output`), and without `_since` (Organization present, no
// `deleted`); revoking a client mid-export (next poll 401, its files gone from storage); the rate
// limit (429 with Retry-After, counted as refused in the admin list; the token route's 429 says
// `rate_limited`); version ids and ETags on reads (304 for an unchanged record); and the API off
// again once the last client is revoked.
//
// THE TEN-MINUTE OVERLAP IS SHORTENED BY SQL: an export's transactionTime is the kick-off minus 10
// minutes (RD10), so a deletion is listed only once it is 10 minutes old. Instead of waiting, the
// run moves the made-up patients' updated_at and the deletion records' deleted_at 15 minutes back
// (E2E_WAIT_OVERLAP=1 waits the 10 minutes instead and moves nothing). A backup restore newer than
// `_since` turns `_since` exports into full ones (RD10); phase-6.ts makes one, so a `restore` log
// row from the last 20 minutes is moved back as well (both ways of running).
//
// Settings (environment):
//   BASE_URL           the Firstline server (its NEXTAUTH_URL must be the same address).
//   DATABASE_URL       that server's database (scope, deletion and usage checks).
//   E2E_EMAIL / E2E_PASSWORD   the admin sign-in (mobile login), as phase-6.ts.
//   E2E_OTHER_EMAIL    a non-admin for the 403 check (default huda@demo.firstline.local).
//   E2E_OUT            folder for metadata, a search Bundle and the export files (default under
//                      TMPDIR); E2E_VALIDATE=1 runs scripts/fhir-validate/validate.sh on them
//                      (FHIR_VALIDATE_CACHE as that script reads it).
//   OBJECT_STORAGE_*   the server's object storage (the revoke step lists the export's files);
//                      E2E_STORAGE_ENV its first path part (default dev).
//   E2E_SERVER_LOG     the web server's log, checked for made-up patient names.
//   E2E_KEY_URL=0      register the all-patients client with a pasted key too (a server that
//                      can't reach this machine's key set URL: phase-7-test-install.sh).
//
// The run expects no other active API client (the "off" checks), registers its own and revokes
// them; revoked rows stay listed, as in the app. Prints one PASS/FAIL line per step and a total;
// exits 1 on failure.

import { SQL, S3Client } from "bun";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FhirApiClient, makeKeyPair, privateJwk, publicJwks, signAssertion, type BulkManifest, type KeyPair } from "../../fhir-api-client/client";
import { API_RESOURCE_TYPES } from "../../../apps/web/lib/fhir/api/types";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3476").replace(/\/$/, "");
const FHIR = `${BASE_URL}/api/fhir`;
const DATABASE_URL = process.env.DATABASE_URL ?? "";
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const OTHER = process.env.E2E_OTHER_EMAIL ?? "huda@demo.firstline.local";
const SERVER_LOG = process.env.E2E_SERVER_LOG ?? "";
const WAIT_OVERLAP = process.env.E2E_WAIT_OVERLAP === "1";
const VALIDATE = process.env.E2E_VALIDATE === "1";
const KEY_URL = process.env.E2E_KEY_URL !== "0";
const CLIENTS = "/api/admin/data-exchange/api-clients";
const REPO = join(import.meta.dir, "..", "..", "..");

if (!DATABASE_URL) {
  console.log("FAIL  phase-7 needs DATABASE_URL (scope, deletion and usage checks)");
  process.exit(1);
}
const sql = new SQL(DATABASE_URL);
const run = Date.now().toString(36).replace(/\d/g, (d) => "abcdefghij"[Number(d)]);
const OUT = process.env.E2E_OUT ?? join(process.env.TMPDIR ?? "/tmp", `phase-7-${run}`);
mkdirSync(OUT, { recursive: true });
let passed = 0;
let failed = 0;
const skipped: string[] = [];
const serverLogStart = SERVER_LOG && existsSync(SERVER_LOG) ? statSync(SERVER_LOG).size : 0;

// ---------- helpers ----------

class Check extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Check(msg);
}
function eq<T>(actual: T, expected: T, what: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Check(`${what}: expected ${e}, got ${a}`);
}
function need<T>(value: T | null | undefined | "", what: string): T {
  if (value === null || value === undefined || value === "") throw new Check(`needs ${what} (an earlier step failed)`);
  return value as T;
}
async function step(name: string, fn: () => Promise<void>) {
  const t0 = performance.now();
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name} (${((performance.now() - t0) / 1000).toFixed(1)} s): ${err instanceof Error ? err.message : String(err)}`);
  }
}
function skip(name: string, why: string) {
  skipped.push(`${name} (${why})`);
  console.log(`SKIP  ${name}: ${why}`);
}
const sleep = (ms: number) => Bun.sleep(ms);
const sorted = (xs: string[]) => [...xs].sort();

interface ApiRes {
  status: number;
  json: any;
  headers: Headers;
}
let adminToken = "";
async function call(method: string, path: string, opts: { body?: unknown; auth?: string | null; headers?: Record<string, string> } = {}): Promise<ApiRes> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  const auth = opts.auth === undefined ? adminToken : opts.auth;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(path.startsWith("http") ? path : `${BASE_URL}${path}`, { method, headers, body });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, headers: res.headers };
}
async function login(email: string): Promise<string> {
  const res = await call("POST", "/api/auth/mobile-login", { body: { email, password: PASSWORD }, auth: null });
  expect(res.status === 200 && res.json?.authToken, `mobile login for ${email} answered ${res.status}`);
  return res.json.authToken as string;
}
/** The DB server's now (all times compared with rows use it). */
async function dbNow(): Promise<Date> {
  const [r] = await sql`SELECT clock_timestamp() AS t`;
  return new Date(r.t);
}
const ids = (bundle: any, type?: string) =>
  (bundle?.entry ?? []).map((e: any) => e.resource).filter((r: any) => !type || r.resourceType === type).map((r: any) => r.id as string);
const deletedUrls = (files: Record<string, any[]>) =>
  (files.Bundle ?? []).flatMap((b: any) => (b.entry ?? []).map((e: any) => e.request?.url as string));

/** Every path of the API with a method, for the off checks. */
const OFF_PATHS: Array<[string, string]> = [
  ["GET", "metadata"],
  ["GET", ".well-known/smart-configuration"],
  ["POST", "auth/token"],
  ["GET", "Patient"],
  ["GET", "Patient/00000000-0000-4000-8000-000000000001"],
  ["GET", "$export"],
  ["GET", "bulk/00000000-0000-4000-8000-000000000002"],
];
async function allOff(): Promise<string[]> {
  const wrong: string[] = [];
  for (const [method, path] of OFF_PATHS) {
    const res = await fetch(`${FHIR}/${path}`, { method });
    await res.arrayBuffer();
    if (res.status !== 404) wrong.push(`${method} ${path} ${res.status}`);
  }
  return wrong;
}

// ---------- state ----------

const keys: { m?: KeyPair; all?: KeyPair } = {};
const clients: { m?: string; all?: string } = {};
const views: Record<string, any> = {};
let m: FhirApiClient | null = null; // mission-scoped
let all: FhirApiClient | null = null; // all patients
let missionX = "";
let otherMission = "";
const made: Record<"a" | "b", { id: string; first: string; last: string; problems: string[] }> = {
  a: { id: "", first: `Zzp7e${run}a`, last: `Zzp7e Testperson ${run}`, problems: [] },
  b: { id: "", first: `Zzp7e${run}b`, last: `Zzp7e Removed ${run}`, problems: [] },
};
let since: Date | null = null;
const jwksServerKeys: KeyPair[] = [];
const jwksServer = Bun.serve({
  port: 0,
  hostname: "localhost",
  fetch: () => Response.json(publicJwks(...jwksServerKeys), { headers: { "Cache-Control": "max-age=60" } }),
});
const jwksUrl = `http://localhost:${jwksServer.port}/jwks.json`;

// ---------- steps ----------

await step("no client yet: every /api/fhir path answers 404", async () => {
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM fhir_api_clients WHERE revoked_at IS NULL`;
  eq(n, 0, "active API clients before the run (use a database without one)");
  eq(await allOff(), [], "paths not answering 404");
});

await step("admin sign-in; a mission with two made-up patients and their problems", async () => {
  adminToken = await login(EMAIL);
  const mission = await call("POST", "/api/admin/POST/create-mission", { body: { name: `Zzp7e mission ${run}`, country: "Exampleland", city: "Sampletown", status: "active" } });
  expect(mission.status === 201, `create mission answered ${mission.status}`);
  missionX = mission.json.mission.id;
  for (const [key, n] of [["a", 3], ["b", 1]] as const) {
    const p = made[key];
    const res = await call("POST", "/api/patient", {
      body: { firstName: p.first, lastName: p.last, dob: "1980-05-05", gender: "Female", city: "Sampletown", country: "Exampleland", language: "Arabic", email: "made-up@example.org", missionId: missionX },
    });
    expect(res.status === 201, `create patient answered ${res.status}`);
    p.id = res.json.patient.id;
    const items = Array.from({ length: n }, (_, i) => ({ kind: "problem", text: `Made-up problem ${i + 1} (${run})` }));
    const li = await call("POST", `/api/patient/${p.id}/list-items`, { body: { items } });
    expect(li.status === 201, `list items answered ${li.status}`);
    p.problems = li.json.items.map((i: { id: string }) => i.id);
  }
  const [o] = await sql`SELECT id FROM missions WHERE id <> ${missionX} AND EXISTS (SELECT 1 FROM patients p WHERE p.mission_id = missions.id) LIMIT 1`;
  otherMission = need(o?.id as string, "a seed mission with patients");
});

await step("register: a pasted private key and a non-admin are refused", async () => {
  const k = makeKeyPair("ES384");
  const body = { name: `Zzp7e refused ${run}`, jwks: { keys: [privateJwk(k)] }, resourceTypes: ["Patient"], bulkAllowed: true, patientScope: "missions", missionIds: [missionX] };
  const bad = await call("POST", CLIENTS, { body });
  eq(bad.status, 400, "private key status");
  expect(JSON.stringify(bad.json).includes("public key only"), `private key message: ${JSON.stringify(bad.json).slice(0, 120)}`);
  expect(!JSON.stringify(bad.json).includes(String(privateJwk(k).d)), "the answer repeats key material");
  const other = await login(OTHER);
  eq((await call("POST", CLIENTS, { body: { ...body, jwks: publicJwks(k) }, auth: other })).status, 403, "non-admin register");
  eq((await call("GET", CLIENTS, { auth: other })).status, 403, "non-admin list");
  eq((await call("GET", CLIENTS, { auth: null })).status, 401, "signed out list");
});

await step(`register a mission-scoped client (pasted ES384 key) and an all-patients one (RS384 key ${KEY_URL ? "set URL" : "pasted"})`, async () => {
  keys.m = makeKeyPair("ES384");
  keys.all = makeKeyPair("RS384");
  jwksServerKeys.push(keys.all);
  const types = [...API_RESOURCE_TYPES];
  const rm = await call("POST", CLIENTS, {
    body: { name: `Zzp7e district reader ${run}`, contact: "Made-up data team", jwks: publicJwks(keys.m), resourceTypes: types, bulkAllowed: true, patientScope: "missions", missionIds: [missionX] },
  });
  expect(rm.status === 201, `register mission client answered ${rm.status}: ${JSON.stringify(rm.json).slice(0, 160)}`);
  const ra = await call("POST", CLIENTS, {
    body: { name: `Zzp7e national reader ${run}`, ...(KEY_URL ? { jwksUrl } : { jwks: publicJwks(keys.all) }), resourceTypes: types, bulkAllowed: true, patientScope: "all", missionIds: [], confirmAllPatients: true },
  });
  expect(ra.status === 201, `register all-patients client answered ${ra.status}: ${JSON.stringify(ra.json).slice(0, 160)}`);
  clients.m = rm.json.id;
  clients.all = ra.json.id;
  views.m = rm.json;
  views.all = ra.json;
  eq([rm.json.fhirBaseUrl, rm.json.keyIds, ra.json.keySource], [FHIR, [keys.m.kid], KEY_URL ? "url" : "jwks"], "views");
  m = new FhirApiClient({ fhirBase: rm.json.fhirBaseUrl, clientId: rm.json.id, key: keys.m });
  all = new FhirApiClient({ fhirBase: ra.json.fhirBaseUrl, clientId: ra.json.id, key: keys.all });
});

await step("discovery and metadata (no token needed once a client exists)", async () => {
  const d = await need(m, "client").discovery();
  eq(d.token_endpoint, views.m.tokenUrl, "token_endpoint = the admin view's token URL");
  expect((d.token_endpoint_auth_signing_alg_values_supported ?? []).includes("ES384"), "ES384 offered");
  const meta = await fetch(`${FHIR}/metadata`, { headers: { Accept: "application/fhir+json" } });
  eq(meta.status, 200, "metadata status");
  const cs = await meta.json();
  eq([cs.resourceType, cs.fhirVersion], ["CapabilityStatement", "4.0.1"], "metadata");
  writeFileSync(join(OUT, "metadata.json"), JSON.stringify(cs, null, 1));
});

await step("tokens: both clients; a wrong key and a replayed assertion are refused", async () => {
  await need(m, "client").token();
  await need(all, "client").token();
  expect(m!.grantedScope?.includes("system/Patient.rs") || m!.grantedScope?.includes("system/*.rs"), `granted: ${m!.grantedScope}`);
  const wrong = new FhirApiClient({ fhirBase: FHIR, clientId: need(clients.m, "client"), key: makeKeyPair("ES384") });
  const w = await wrong.requestToken();
  eq([w.status, w.body?.error], [401, "invalid_client"], "wrong key");
  const tokenUrl = views.m.tokenUrl as string;
  const assertion = signAssertion(keys.m!, clients.m!, tokenUrl);
  const form = () =>
    new URLSearchParams({ grant_type: "client_credentials", scope: "system/*.rs", client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: assertion });
  const first = await fetch(tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form() });
  await first.arrayBuffer();
  const again = await fetch(tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form() });
  eq([first.status, again.status], [200, 401], "assertion used twice");
});

await step("read a patient and its problems; search the problems", async () => {
  const a = made.a;
  const p = await need(m, "client").read("Patient", a.id);
  eq([p.status, p.body?.id], [200, a.id], "Patient read");
  const problems = await m!.problems(a.id);
  expect(a.problems.every((id) => problems.some((r) => r.id === id)), `problems ${problems.map((r) => r.id).join(",")} lack the made-up ones`);
  expect(problems.every((r) => r.subject?.reference === `Patient/${a.id}`), "a problem of another patient");
  const one = await m!.search("Condition", { patient: a.id });
  writeFileSync(join(OUT, "search-condition.json"), JSON.stringify(one.body, null, 1));
  eq([one.status, one.body?.type], [200, "searchset"], "search Bundle");
});

await step("versions: meta.versionId and a weak ETag; If-None-Match answers 304 until the record changes", async () => {
  const a = made.a;
  const c = need(m, "client");
  const first = await c.read("Patient", a.id);
  const v = first.body?.meta?.versionId as string | undefined;
  expect(typeof v === "string" && v.length > 0, "no meta.versionId on the read");
  eq(first.headers.get("etag"), `W/"${v}"`, "ETag");
  const same = await c.get(`Patient/${a.id}`, { "If-None-Match": `W/"${v}"` });
  eq([same.status, same.text, same.headers.get("etag")], [304, "", `W/"${v}"`], "If-None-Match with the current version");
  const s = await c.search("Patient", { _id: a.id });
  eq(s.body?.entry?.[0]?.resource?.meta?.versionId, v, "the search gives the read's version");
  expect((await c.search("Condition", { patient: a.id })).body?.entry?.every((e: any) => e.search?.mode !== "match" || typeof e.resource?.meta?.versionId === "string"), "a search entry without versionId");
  await sql`UPDATE patients SET updated_at = now() WHERE id = ${a.id}`;
  const changed = await c.get(`Patient/${a.id}`, { "If-None-Match": `W/"${v}"` });
  eq(changed.status, 200, "If-None-Match after a change");
  expect(changed.body?.meta?.versionId && changed.body.meta.versionId !== v, "the version didn't change");
});

await step("paging: Condition?patient=…&_count=1 through next links, each record once", async () => {
  const a = made.a;
  const pages = await need(m, "client").searchAll("Condition", { patient: a.id, _count: "1" });
  const seen = pages.flatMap((pg) => ids(pg, "Condition"));
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM patient_list_items WHERE patient_id = ${a.id} AND kind = 'problem'`;
  expect(pages.length >= 3, `only ${pages.length} pages`);
  eq(new Set(seen).size, seen.length, "a record on two pages");
  expect(a.problems.every((id) => seen.includes(id)), "a made-up problem missing from the pages");
  expect(seen.length >= n, `pages hold ${seen.length} Conditions, the chart ${n} problems`);
  const cursor = (pages[0].link ?? []).find((l: any) => l.relation === "next").url as string;
  const other = new URL(cursor);
  other.searchParams.set("patient", made.b.id);
  eq((await m!.get(other.toString())).status, 400, "a cursor reused with another query");
});

await step("out of scope: a patient of another mission is 404 by read and absent from search", async () => {
  const [p] = await sql`SELECT id FROM patients WHERE mission_id = ${otherMission} LIMIT 1`;
  eq((await need(m, "client").read("Patient", p.id)).status, 404, "read");
  const s = await m!.search("Condition", { patient: p.id });
  eq([s.status, ids(s.body).length], [200, 0], "search");
  eq((await m!.read("Group", otherMission)).status, 404, "Group of another mission");
  eq((await m!.read("Group", missionX)).status, 200, "Group of its mission");
  eq((await need(all, "client").read("Patient", p.id)).status, 200, "the all-patients client reads it");
});

await step("deleting a made-up patient: read answers 410 (patient and problem)", async () => {
  const b = made.b;
  const del = await call("DELETE", `/api/patient/${b.id}`);
  expect(del.status === 200 || del.status === 204, `delete answered ${del.status}`);
  eq((await need(m, "client").read("Patient", b.id)).status, 410, "Patient read");
  eq((await m!.read("Condition", b.problems[0])).status, 410, "Condition read");
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM fhir_deleted_resources WHERE patient_id = ${b.id}`;
  expect(n >= 2, `${n} deletion records`);
});

await step(WAIT_OVERLAP ? "wait out the 10-minute overlap" : "move the made-up records 15 minutes back (instead of waiting 10)", async () => {
  const now = await dbNow();
  since = new Date(now.getTime() - 20 * 60_000);
  // A backup restore newer than `_since` makes every export with it a full one (RD10: "_since is
  // before the last backup restore"). phase-6.ts restores a backup, so right after it on the same
  // database the `_since` checks below would get every record and no `deleted` file. Like the
  // records, that run's `restore` log row is moved back: before the earliest `_since` used here.
  const earliest = new Date(Math.min(since.getTime(), now.getTime() - 60_000) - 60_000);
  const restores = await sql`UPDATE data_exchange_log SET created_at = ${earliest} WHERE action = 'restore' AND created_at >= ${earliest} RETURNING id`;
  if (restores.length) console.log(`      (${restores.length} backup restore log row(s) of an earlier run moved before _since)`);
  if (WAIT_OVERLAP) {
    since = new Date(now.getTime() - 60_000);
    await sleep(10.5 * 60_000);
    return;
  }
  const back = new Date(now.getTime() - 15 * 60_000);
  await sql`UPDATE patients SET updated_at = ${back} WHERE id = ${made.a.id}`;
  await sql`UPDATE patient_list_items SET updated_at = ${back} WHERE patient_id = ${made.a.id}`;
  const moved = await sql`UPDATE fhir_deleted_resources SET deleted_at = ${back} WHERE patient_id = ${made.b.id} RETURNING id`;
  expect(moved.length >= 2, `${moved.length} deletion records moved`);
});

async function checkSinceManifest(manifest: BulkManifest, label: string) {
  expect(manifest.requiresAccessToken === true, `${label}: requiresAccessToken`);
  expect(Array.isArray(manifest.deleted), `${label}: no deleted key with _since`);
  const tt = new Date(manifest.transactionTime).getTime();
  const now = (await dbNow()).getTime();
  expect(tt <= now - 9 * 60_000, `${label}: transactionTime ${manifest.transactionTime} isn't 10 minutes back`);
}
function checkWindow(files: Record<string, any[]>, label: string, tt: string) {
  const s = need(since, "since").getTime();
  const end = new Date(tt).getTime();
  for (const [type, lines] of Object.entries(files)) {
    for (const r of lines) {
      const at = r.meta?.lastUpdated ? new Date(r.meta.lastUpdated).getTime() : null;
      expect(at !== null, `${label}: ${type}/${r.id} has no meta.lastUpdated`);
      expect(at! > s && at! <= end + 999, `${label}: ${type}/${r.id} changed at ${r.meta.lastUpdated}, outside the window`);
    }
  }
}
async function exportSince(c: FhirApiClient, level: "system" | "patient" | "group", label: string) {
  const { manifest } = await c.bulkExport({ level, group: level === "group" ? missionX : undefined, types: ["Patient", "Condition"], since: need(since, "since") });
  await checkSinceManifest(manifest, label);
  const files = await c.download(manifest, join(OUT, `since-${level}`));
  const notes = (files.error.OperationOutcome ?? []).map((o: any) => o.issue?.[0]?.diagnostics ?? "");
  expect(!notes.some((n: string) => /backup restore/.test(n)), `${label}: a backup restore is newer than _since, so the export is a full one`);
  checkWindow(files.output, label, manifest.transactionTime);
  const del = deletedUrls(files.deleted);
  expect(del.includes(`Patient/${made.b.id}`), `${label}: the deleted patient isn't in deleted (${del.length} entries)`);
  expect(made.b.problems.every((id) => del.includes(`Condition/${id}`)), `${label}: its problems aren't in deleted`);
  const patients = (files.output.Patient ?? []).map((r) => r.id as string);
  expect(patients.includes(made.a.id), `${label}: the changed made-up patient isn't in output`);
  expect(!patients.includes(made.b.id), `${label}: the deleted patient is in output`);
  return { manifest, files, patients };
}

await step("system $export with _since (all-patients client): only changed records; the deleted patient in deleted", async () => {
  const { patients } = await exportSince(need(all, "client"), "system", "system");
  const [old] = await sql`SELECT id FROM patients WHERE updated_at <= ${need(since, "since")} LIMIT 1`;
  if (old) expect(!patients.includes(old.id), "a patient unchanged since _since is in output");
  else console.log("      (no patient older than _since on this database; the unchanged check is the window check)");
});

await step("Patient/$export with _since (mission client): its mission only; the deleted patient in deleted", async () => {
  const { patients } = await exportSince(need(m, "client"), "patient", "patient");
  const rows = await sql`SELECT id FROM patients WHERE id IN ${sql(patients)} AND (mission_id IS NULL OR mission_id <> ${missionX})`;
  eq(rows.length, 0, "patients of another mission in output");
});

await step("Group/<mission>/$export with _since: the deleted patient in deleted", async () => {
  await exportSince(need(m, "client"), "group", "group");
});

await step("system $export without _since: Organization present, no deleted key; mission client sees its mission only", async () => {
  const { manifest } = await need(all, "client").bulkExport({ level: "system", types: ["Organization", "Location"] });
  eq(manifest.deleted, undefined, "deleted key without _since");
  const files = await all!.download(manifest, join(OUT, "full-system"));
  eq((files.output.Organization ?? []).length, 1, "Organization lines");
  const g = await need(m, "client").bulkExport({ level: "group", group: missionX, types: ["Patient"] });
  const gf = await m!.download(g.manifest, join(OUT, "full-group"));
  const pids = (gf.output.Patient ?? []).map((r) => r.id as string);
  expect(pids.includes(made.a.id), "the made-up patient missing from its Group export");
  const rows = pids.length ? await sql`SELECT id FROM patients WHERE id IN ${sql(pids)} AND (mission_id IS NULL OR mission_id <> ${missionX})` : [];
  eq(rows.length, 0, "patients of another mission in the Group export");
});

await step("revoke mid-export: next poll 401, the running export cancelled, every export's files gone", async () => {
  const c = need(m, "client");
  // A finished export with files, then one started and not yet stepped (the seed is too small for
  // an export to span two steps): revoking cancels the second and deletes both one's files.
  const done = await c.bulkExport({ level: "group", group: missionX });
  const doneJob = done.statusUrl.split("/").pop()!;
  const started = await c.startExport({ level: "group", group: missionX, types: ["Patient"] });
  eq(started.status, 202, "second kick-off");
  const statusUrl = need(started.statusUrl, "status URL");
  const job = statusUrl.split("/").pop()!;
  const s3 = process.env.OBJECT_STORAGE_ENDPOINT
    ? new S3Client({
        endpoint: process.env.OBJECT_STORAGE_ENDPOINT,
        accessKeyId: process.env.OBJECT_STORAGE_KEY,
        secretAccessKey: process.env.OBJECT_STORAGE_SECRET,
        bucket: process.env.OBJECT_STORAGE_BUCKET,
        region: process.env.OBJECT_STORAGE_REGION ?? "us-east-1",
      })
    : null;
  const objects = async (j: string) =>
    ((await s3!.list({ prefix: `${process.env.E2E_STORAGE_ENV ?? "dev"}/fhir-api-export/${j}/` })).contents ?? []).length;
  if (s3) expect((await objects(doneJob)) > 0, "the finished export has no files in storage");
  const [before] = await sql`SELECT status FROM fhir_jobs WHERE id = ${job}`;
  expect(before.status === "queued" || before.status === "running", `second export is ${before.status} before the revoke`);

  const rev = await call("POST", `${CLIENTS}/${clients.m}/revoke`);
  eq([rev.status, rev.json?.state], [200, "revoked"], "revoke");
  await sleep(2100);
  eq((await c.get(statusUrl)).status, 401, "poll after revoke");
  eq((await c.get(done.statusUrl)).status, 401, "finished export's status after revoke");
  const rows = await sql`SELECT id, status, options->>'filesDeletedAt' AS gone FROM fhir_jobs WHERE id IN ${sql([job, doneJob])}`;
  const byId = Object.fromEntries(rows.map((r: any) => [r.id, r]));
  eq([byId[job]?.status, byId[doneJob]?.status], ["cancelled", "done"], "job statuses");
  expect(byId[doneJob]?.gone, "the finished export's files aren't marked deleted");
  if (s3) eq([await objects(doneJob), await objects(job)], [0, 0], "objects left under the exports' folders");
  else console.log("      (OBJECT_STORAGE_* not set: storage itself not listed)");
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM fhir_api_tokens WHERE client_id = ${clients.m}`;
  eq(n, 0, "tokens left for the revoked client");
  const tok = await c.requestToken();
  eq([tok.status, tok.body?.error], [401, "invalid_client"], "token for the revoked client");
});

await step("rate limit: a burst past 60 answers 429 with Retry-After; refused requests are counted", async () => {
  const c = need(all, "client");
  await c.token();
  // Ten at a time: well past the burst of 60 within a second or two, without opening 90 sockets.
  const results: Awaited<ReturnType<FhirApiClient["search"]>>[] = [];
  for (let wave = 0; wave < 9; wave++) {
    results.push(...(await Promise.all(Array.from({ length: 10 }, () => c.search("Patient", { _count: "1" })))));
  }
  const limited = results.filter((r) => r.status === 429);
  expect(limited.length > 0, `no 429 in ${results.length} requests (${[...new Set(results.map((r) => r.status))].join(",")})`);
  expect(limited.every((r) => Number(r.headers.get("retry-after")) >= 1), "a 429 without Retry-After");
  expect(limited.every((r) => r.body?.issue?.[0]?.code === "throttled"), "a 429 whose OperationOutcome isn't throttled");
  expect(results.every((r) => r.status === 200 || r.status === 429), `other statuses: ${[...new Set(results.map((r) => r.status))].join(",")}`);
  const list = await call("GET", CLIENTS);
  const v = list.json.clients.find((x: any) => x.id === clients.all);
  expect(v.refused24h >= limited.length, `refused24h ${v.refused24h} < ${limited.length}`);
  expect(v.requests24h >= results.length, `requests24h ${v.requests24h} < ${results.length}`);
  expect(v.lastUsedAt && v.lastTokenAt, "last used / last token not set");
  const vm = list.json.clients.find((x: any) => x.id === clients.m);
  eq(vm.state, "revoked", "the revoked client stays listed");
});

await step("token rate limit: past 30 tokens a minute answers 429 rate_limited with Retry-After", async () => {
  const c = need(all, "client");
  const answers: Awaited<ReturnType<FhirApiClient["requestToken"]>>[] = [];
  for (let wave = 0; wave < 4; wave++) answers.push(...(await Promise.all(Array.from({ length: 10 }, () => c.requestToken()))));
  const limited = answers.filter((r) => r.status === 429);
  expect(limited.length > 0, `no 429 in ${answers.length} token requests (${[...new Set(answers.map((r) => r.status))].join(",")})`);
  expect(answers.every((r) => r.status === 200 || r.status === 429), `other statuses: ${[...new Set(answers.map((r) => r.status))].join(",")}`);
  expect(limited.every((r) => r.body?.error === "rate_limited" && /30 token requests/.test(r.body?.error_description ?? "")), "a 429 without error rate_limited and its description");
  expect(limited.every((r) => Number(r.retryAfter) >= 1), "a token 429 without Retry-After");
});

await step("revoking the last client: every /api/fhir path answers 404 again", async () => {
  const rev = await call("POST", `${CLIENTS}/${clients.all}/revoke`);
  eq(rev.status, 200, "revoke");
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM fhir_api_clients WHERE revoked_at IS NULL`;
  eq(n, 0, "active clients");
  eq(await allOff(), [], "paths not answering 404");
  const [log] = await sql`SELECT count(*)::int AS n FROM data_exchange_log WHERE api_client_id IN ${sql([clients.m!, clients.all!])} AND action = 'api_client'`;
  expect(log.n >= 4, `${log.n} admin log rows (registered and revoked, two clients)`);
});

if (VALIDATE) {
  await step("HL7 validator: metadata, a search Bundle and every export file", async () => {
    const files = spawnSync("find", [OUT, "-name", "*.json", "-o", "-name", "*.ndjson"], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
    const nonEmpty = files.filter((f) => statSync(f).size > 0);
    const res = spawnSync("bash", [join(REPO, "scripts/fhir-validate/validate.sh"), ...nonEmpty], { encoding: "utf8", env: process.env, maxBuffer: 64 * 1024 * 1024 });
    writeFileSync(join(OUT, "validate.txt"), `${res.stdout}\n${res.stderr}`);
    const tail = (res.stdout || res.stderr).trim().split("\n").slice(-1)[0];
    console.log(`      ${nonEmpty.length} files; ${tail}`);
    eq(res.status, 0, `validator exit (see ${join(OUT, "validate.txt")})`);
  });
} else {
  skip("HL7 validator", "E2E_VALIDATE not set");
}

await step("server log: no made-up patient name", async () => {
  if (!SERVER_LOG || !existsSync(SERVER_LOG)) {
    console.log("      (skipped: E2E_SERVER_LOG not set)");
    return;
  }
  const text = readFileSync(SERVER_LOG).subarray(serverLogStart).toString("utf8");
  const names = Object.values(made).flatMap((p) => [p.first, p.last]);
  const hits = text.split("\n").filter((l) => names.some((n) => l.includes(n)));
  console.log(`      ${text.length} bytes; hits ${hits.length}`);
  eq(hits.length, 0, "log lines with a made-up name");
});

// ---------- total ----------

jwksServer.stop(true);
await sql.close();
if (skipped.length) console.log(`\n(skipped: ${skipped.join("; ")})`);
console.log(`(run ${run}: mission ${missionX || "-"}, clients ${[clients.m, clients.all].filter(Boolean).join(", ") || "-"}; files in ${OUT})`);
console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-7: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);
