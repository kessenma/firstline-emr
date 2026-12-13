// Phase 3 end-to-end check: connect a Firstline server to the test OpenEMR through the admin
// connection routes, pull, send two Firstline-made patients (notes with a call transcript, a
// surgery, a medicine order, problems, allergies), send again, pull again, catch a record changed
// in OpenEMR, and stop on a revoked sign-in. Made-up data only; scratch stacks and the test
// OpenEMR only (it is reset at the start).
//
//   BASE_URL=http://localhost:3433 DATABASE_URL=postgres://… FHIR_CONNECTION_KEY=… \
//     bun scripts/openemr-test/e2e/phase-3.ts
//
// The test OpenEMR: the local one by default (https://localhost:9380); run the script through
// remote-run.sh (`scripts/openemr-test/remote-run.sh e2e/phase-3.ts`) for the one on the test
// server, which sets OPENEMR_TEST_BASE, the admin login and SQL over SSH (lib.ts).
//
// Settings (environment):
//   BASE_URL            the Firstline server (its NEXTAUTH_URL is the sign-in callback's address).
//   DATABASE_URL        that server's database, for the database checks. Optional: without it the
//                       script runs the API-level checks and lists the database checks it skipped.
//   FHIR_CONNECTION_KEY optional; with DATABASE_URL, checks the stored sign-in decrypts with it.
//   E2E_EMAIL / E2E_PASSWORD / E2E_TOKEN   the admin sign-in, as phase-2.ts (mobile login).
//   E2E_NON_ADMIN_EMAIL non-admin for the 403 check (default huda@demo.firstline.local; "" skips).
//   E2E_RESET           local | remote | skip. Default: local for a localhost OpenEMR, else skip.
//                       local = reset.sh + up.sh with the certificate kept (p3-reset.ts); remote =
//                       remote-down.sh + remote-up.sh. Both seed and register the Phase 0 clients.
//   OPENEMR_RESET_LOG   file that gets a line with the time before each reset (shared OpenEMR).
//   E2E_SERVER_LOG      the Firstline server's log file: checked at the end for any made-up
//                       patient name written while connecting, pulling and sending (a failing
//                       send included). Patient creation and edits through the app's own routes
//                       are counted apart (older routes, not Phase 3).
//   E2E_EXPECT_NO_KEY=1 only check a server started without FHIR_CONNECTION_KEY: the connection
//                       routes answer 503 naming the setting, other admin routes still work.
//
// The local OpenEMR uses a self-signed certificate (CA:TRUE, kept in scripts/openemr-test/.tls/ and
// put back after every reset). The script connects without it first (refused, with the reason),
// then pastes it as the organization's own certificate authority (Q54), so the dev server needs no
// NODE_EXTRA_CA_CERTS. A server started with it anyway skips only the refusal check. Then it
// switches to trusting that certificate by its fingerprint (Q35: check, confirm, a changed one
// refused) and pulls and sends through the pinned check; E2E_TLS=ca goes back to the CA instead.
//
// Also covered: the "Firstline summary" document (Q17: one copy per send while unchanged, a new
// dated copy after a change) and the mission choice on a pull (Q55: created patients get it,
// matched patients keep theirs).
//
// Safe to run again: earlier pull jobs are undone, the connection is removed and made again, and
// (with DATABASE_URL) links to the OpenEMR that the reset threw away are deleted. Each run makes
// new patients named "Zzp3e …". At the end this run's pulls are undone too (phase-2.ts imports the
// same seed patients and would see duplicates); E2E_KEEP_PULLED=1 keeps them. The connection and
// the patients sent to OpenEMR stay. Prints one PASS/FAIL line per step and a total; exits 1 on
// failure.

import { SQL } from "bun";
import { X509Certificate } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { API, BASE, FHIR, db as oeDb, http, rows, sqlString, userToken, type Res } from "../lib";
import { completeOpenEmrSignIn } from "../p3-sign-in";
import { resetTestOpenEmr, TLS_CERT } from "../p3-reset";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3433").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL ?? "";
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const NON_ADMIN = process.env.E2E_NON_ADMIN_EMAIL ?? "huda@demo.firstline.local";
const LOCAL_OPENEMR = /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE);
const RESET = (process.env.E2E_RESET ?? (LOCAL_OPENEMR ? "local" : "skip")) as "local" | "remote" | "skip";
const SERVER_LOG = process.env.E2E_SERVER_LOG ?? "";
const EXPECT_NO_KEY = process.env.E2E_EXPECT_NO_KEY === "1";

/** What seed.ts puts in a fresh OpenEMR (README; p3b-pull-smoke.ts). */
const SEED = { patients: 10, problems: 20, allergies: 11, surgeries: 2, medicines: 20 };

const CONN = "/api/admin/data-exchange/connection";
const JOBS = "/api/admin/data-exchange/jobs";
const CATEGORY = "medical_record";

const sql = DATABASE_URL ? new SQL(DATABASE_URL) : null;
const run = Date.now().toString(36).replace(/\d/g, (d) => "abcdefghij"[Number(d)]);
let token = process.env.E2E_TOKEN ?? "";
let adminUserId = "";
let passed = 0;
let failed = 0;
const skippedDbChecks: string[] = [];

// ---------- helpers ----------

class Check extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Check(msg);
}
/** JSON with object keys sorted, so key order never decides a comparison. */
function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x,
  );
}
function eq<T>(actual: T, expected: T, what: string) {
  const a = canon(actual);
  const e = canon(expected);
  if (a !== e) throw new Check(`${what}: expected ${e}, got ${a}`);
}
function need<T>(value: T | null | undefined | "", what: string): T {
  if (value === null || value === undefined || value === "") throw new Check(`needs ${what} (an earlier step failed)`);
  return value as T;
}

async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`FAIL  ${name}: ${msg}`);
  }
}

/** Runs a database check, or notes it as skipped when the database isn't reachable. */
async function dbCheck(what: string, fn: (s: SQL) => Promise<void>) {
  if (!sql) {
    skippedDbChecks.push(what);
    return;
  }
  await fn(sql);
}

interface ApiRes {
  status: number;
  json: any;
  text: string;
  headers: Headers;
}

async function call(
  method: string,
  path: string,
  opts: { body?: unknown; auth?: string | null; cookie?: string; redirect?: RequestRedirect } = {},
): Promise<ApiRes> {
  const headers: Record<string, string> = {};
  const auth = opts.auth === undefined ? token : opts.auth;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(path.startsWith("http") ? path : `${BASE_URL}${path}`, {
    method,
    headers,
    body,
    redirect: opts.redirect ?? "follow",
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text, headers: res.headers };
}

async function login(email: string): Promise<{ token: string; userId: string | null }> {
  const res = await call("POST", "/api/auth/mobile-login", { body: { email, password: PASSWORD }, auth: null });
  expect(res.status === 200 && res.json?.authToken, `mobile login for ${email} answered ${res.status}`);
  return { token: res.json.authToken, userId: res.json.user?.id ?? null };
}

interface JobView {
  id: string;
  kind: string;
  status: string;
  missionId?: string | null;
  counts: Record<string, number>;
  report: any;
  error: string | null;
  needsStep: boolean;
}

/** Steps a job until it reaches one of `until`, the way the admin screen does. */
async function stepUntil(id: string, until: string[], max = 600): Promise<JobView> {
  let job: JobView | null = null;
  for (let i = 0; i < max; i++) {
    const res = await call("POST", `${JOBS}/${id}/step`);
    expect(res.status === 200, `step answered ${res.status} ${res.json?.error ?? ""}`);
    job = res.json.job as JobView;
    if (until.includes(job.status)) return job;
    if (["failed", "cancelled", "undone", "done"].includes(job.status)) {
      throw new Check(`job ended as ${job.status}${job.error ? ` (${job.error})` : ""}`);
    }
    const retry = Number(res.headers.get("Retry-After") ?? 0);
    if (retry > 0) await Bun.sleep(Math.min(retry, 5) * 1000);
  }
  throw new Check(`job still ${job?.status} after ${max} steps`);
}

function byType(report: any, type: string): { new: number; matched: number; skipped: number } {
  const t = report?.byType?.[type];
  const skipped = (t?.skipped ?? []).reduce((n: number, s: any) => n + Number(s.count ?? 0), 0);
  return { new: t?.new ?? 0, matched: t?.matched ?? 0, skipped };
}

type Item = { kind: string; localId: string; outcome: string; reason?: string };
function items(job: JobView, patientId?: string): Item[] {
  const sent = (job.report?.send ?? []) as Array<{ patientId: string; items: Item[] }>;
  return sent.filter((p) => !patientId || p.patientId === patientId).flatMap((p) => p.items);
}
function tally(list: Item[]): Record<string, number> {
  const t: Record<string, number> = {};
  for (const i of list) t[`${i.kind}:${i.outcome}`] = (t[`${i.kind}:${i.outcome}`] ?? 0) + 1;
  return t;
}

// ---------- OpenEMR reads (the Phase 0 user client from register-clients.ts) ----------

async function oe(method: string, url: string, body?: unknown): Promise<Res> {
  return http(method, url, {
    token: await userToken(),
    body,
    headers: { Accept: url.includes("/fhir/") ? "application/fhir+json" : "application/json", ...(body ? { "Content-Type": url.includes("/fhir/") ? "application/fhir+json" : "application/json" } : {}) },
  });
}

async function fhirEntries(path: string): Promise<any[]> {
  const res = await oe("GET", `${FHIR}/${path}`);
  expect(res.status === 200, `OpenEMR GET ${path.split("?")[0]} answered ${res.status}`);
  return (res.json?.entry ?? []).map((e: any) => e.resource).filter(Boolean);
}

interface OeCounts {
  copies: number;
  conditions: number;
  allergies: number;
  medicines: number;
  procedures: number;
  documents: string[];
  surgeries: number;
  medicationList: number;
}

/** What OpenEMR holds for one Firstline patient (by its FHIR id), counts and file names only. */
async function countThere(lastName: string, uuid: string): Promise<OeCounts> {
  const found = (await fhirEntries(`Patient?family=${encodeURIComponent(lastName)}`)).filter((p) =>
    (p.name ?? []).some((n: any) => n.family === lastName),
  );
  const pidRes = await oe("GET", `${API}/patient/${uuid}`);
  const pid = String(pidRes.json?.data?.pid ?? "");
  expect(/^\d+$/.test(pid), `OpenEMR's own API gave no numeric id for the patient (status ${pidRes.status})`);
  const docs = await oe("GET", `${API}/patient/${pid}/document?path=${CATEGORY}`);
  const surg = await oe("GET", `${API}/patient/${pid}/surgery`);
  const meds = await oe("GET", `${API}/patient/${pid}/medication`);
  return {
    copies: found.length,
    conditions: (await fhirEntries(`Condition?patient=${uuid}`)).length,
    allergies: (await fhirEntries(`AllergyIntolerance?patient=${uuid}`)).length,
    medicines: (await fhirEntries(`MedicationRequest?patient=${uuid}`)).length,
    procedures: (await fhirEntries(`Procedure?patient=${uuid}`)).length,
    documents: rows(docs).map((d: any) => String(d.filename)).sort(),
    surgeries: rows(surg).length,
    medicationList: rows(meds).length,
  };
}

// ---------- server log (privacy check) ----------

const logMark = () => (SERVER_LOG && existsSync(SERVER_LOG) ? statSync(SERVER_LOG).size : 0);
const runStartMark = logMark();
/** Byte ranges written while the app's own (non-Phase 3) routes made or edited patients. */
const appRouteWindows: Array<[number, number]> = [];
async function appRoutes<T>(fn: () => Promise<T>): Promise<T> {
  const start = logMark();
  try {
    return await fn();
  } finally {
    await Bun.sleep(300); // let the server flush its log lines for these requests
    appRouteWindows.push([start, logMark()]);
  }
}

// ---------- state shared by the steps ----------

interface Made {
  id: string;
  first: string;
  last: string;
  problems: Array<{ id: string; text: string }>;
  allergies: string[];
  surgeries: string[];
  medicines: string[];
  familyHistory: string[];
  orderLines: number;
  notes: { finished: string[]; transcript: string | null; draft: string | null };
}

let connection: any = null;
let pullClientId = "";
let sendClientId = "";
let system = "";
const made: Record<"a" | "b" | "refused" | "notReady", Made | null> = { a: null, b: null, refused: null, notReady: null };
const external: Record<string, string> = {};
const afterFirstSend: Record<string, OeCounts> = {};
let firstPullDone = false;
let seedNames: string[] = [];
/** The seed's two missions (Q55): the first pull uses the first, the second pull the other. */
let pullMissions: Array<{ id: string; name: string }> = [];

// ---------- no-key mode ----------

if (EXPECT_NO_KEY) {
  await step("sign in as the demo admin", async () => {
    if (!token) token = (await login(EMAIL)).token;
  });
  await step("without FHIR_CONNECTION_KEY every connection route answers 503 naming the setting", async () => {
    const routes: Array<[string, string, unknown?]> = [
      ["GET", CONN],
      ["POST", CONN, { baseUrl: "https://openemr.example.org" }],
      ["POST", `${CONN}/test`, { what: "pull" }],
      ["GET", `${CONN}/sign-in`],
      ["POST", `${CONN}/pull`, {}],
      ["POST", `${CONN}/readiness`, { patientIds: [] }],
      ["POST", `${CONN}/send`, { selection: { patientIds: [] } }],
      ["DELETE", CONN],
    ];
    for (const [method, path, body] of routes) {
      const res = await call(method, path, { body, redirect: "manual" });
      eq([res.status, res.json?.setting], [503, "FHIR_CONNECTION_KEY"], `${method} ${path}`);
      expect(String(res.json?.error ?? "").includes("FHIR_CONNECTION_KEY"), `${method} ${path}: the message names the setting`);
    }
    eq((await call("GET", CONN, { auth: null })).status, 401, "still 401 without a sign-in");
  });
  await step("other admin routes are unaffected (jobs list, staff list, export job)", async () => {
    eq((await call("GET", `${JOBS}?limit=5`)).status, 200, "GET jobs");
    eq((await call("GET", "/api/admin/GET/confirmed-users")).status, 200, "GET confirmed users");
    const created = await call("POST", JOBS, { body: { kind: "export_all" } });
    eq(created.status, 201, "create an export job");
    eq((await call("POST", `${JOBS}/${created.json.job.id}/cancel`)).status, 200, "cancel it");
  });
  console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-3 (no key): ${passed} passed, ${failed} failed, ${passed + failed} total`);
  process.exit(failed === 0 ? 0 : 1);
}

// ---------- steps ----------

await step("sign in as the demo admin", async () => {
  if (!token) {
    const l = await login(EMAIL);
    token = l.token;
    adminUserId = l.userId ?? "";
  }
  await dbCheck("the admin is an admin in the database", async (s) => {
    const [u] = await s`SELECT u.id FROM users u JOIN admins a ON a.user_id = u.id WHERE u.email = ${EMAIL}`;
    expect(u, `${EMAIL} is not an admin in this database`);
    adminUserId ||= u.id;
  });
  need(adminUserId, "the admin's user id (mobile login answer)");
});

await step("connection routes: no token 401, non-admin 403", async () => {
  eq((await call("GET", CONN, { auth: null })).status, 401, "GET without token");
  eq((await call("POST", `${CONN}/pull`, { auth: null })).status, 401, "pull without token");
  eq((await call("POST", `${CONN}/certificate`, { body: { baseUrl: BASE }, auth: null })).status, 401, "certificate check without token");
  if (NON_ADMIN) {
    const other = (await login(NON_ADMIN)).token;
    eq((await call("GET", CONN, { auth: other })).status, 403, "non-admin GET");
    eq((await call("POST", `${CONN}/send`, { body: { selection: { patientIds: [] } }, auth: other })).status, 403, "non-admin send");
    eq((await call("POST", `${CONN}/certificate`, { body: { baseUrl: BASE }, auth: other })).status, 403, "non-admin certificate check");
  }
});

await step("refused addresses: metadata, private without the tick, plain http", async () => {
  for (const [baseUrl, privateNetwork] of [
    ["https://169.254.169.254", false],
    ["https://10.0.0.5", false],
    ["http://example.org", false],
  ] as const) {
    const res = await call("POST", CONN, { body: { baseUrl, privateNetwork } });
    eq(res.status, 400, `${baseUrl} status`);
    const reason = String(res.json?.error ?? "");
    expect(reason.length > 10, `${baseUrl}: no reason given`);
    console.log(`      ${baseUrl} → 400 "${reason}"`);
    // "Check certificate" (Q35) follows the same address rules.
    eq((await call("POST", `${CONN}/certificate`, { body: { baseUrl, privateNetwork } })).status, 400, `${baseUrl} certificate check`);
  }
});

await step("leftovers from an earlier run: pulls undone, connection removed, old links deleted", async () => {
  const list = await call("GET", `${JOBS}?limit=100`);
  eq(list.status, 200, "list jobs");
  // Newest first: a later pull is undone before the one it matched.
  for (const j of list.json.jobs as JobView[]) {
    if (j.kind !== "pull" && j.kind !== "send") continue;
    if (j.kind === "pull" && j.status === "done") {
      // 409: nothing to undo (a pull that ended with "nothing new").
      const u = await call("POST", `${JOBS}/${j.id}/undo`);
      expect(u.status === 200 || u.status === 409, `undo pull ${j.id} answered ${u.status} ${u.json?.error ?? ""}`);
    } else if (["queued", "running", "awaiting_confirmation"].includes(j.status)) {
      const c = await call("POST", `${JOBS}/${j.id}/cancel`);
      expect(c.status === 200, `cancel ${j.kind} ${j.id} answered ${c.status}`);
    } else if (j.status === "applying") {
      await stepUntil(j.id, ["done"]);
      const u = await call("POST", `${JOBS}/${j.id}/undo`);
      expect(u.status === 200, `undo pull ${j.id} answered ${u.status}`);
    }
  }
  const current = await call("GET", CONN);
  eq(current.status, 200, "GET connection");
  if (current.json.connection) {
    const del = await call("DELETE", CONN);
    eq(del.status, 204, "disconnect");
  }
  eq((await call("GET", CONN)).json?.connection, null, "no connection after disconnect");
  await dbCheck("links to the reset OpenEMR deleted", async (s) => {
    // The reset gives OpenEMR new ids at the same address; links to the old ones are stale.
    const sys = `${BASE}/apis/default/fhir`;
    await s`DELETE FROM external_identifiers WHERE system = ${sys} OR system LIKE ${`${sys}#%`}`;
  });
});

await step(`reset and seed the test OpenEMR (${RESET})`, async () => {
  if (RESET !== "skip") await resetTestOpenEmr(RESET, (l) => console.log(l));
  const [[n]] = oeDb("SELECT count(*) FROM patient_data");
  console.log(`      OpenEMR at ${new URL(BASE).host}: ${n} patients`);
  if (RESET !== "skip") eq(Number(n), SEED.patients, "patients after the seed");
  seedNames = oeDb("SELECT fname, lname FROM patient_data").flatMap(([f, l]) => [`${f} ${l}`, l]);
});

/** The local OpenEMR's certificate, pasted as the organization's own CA (Q54); null for a remote one. */
const OWN_CA = LOCAL_OPENEMR && existsSync(TLS_CERT) ? readFileSync(TLS_CERT, "utf8") : null;

await step("own certificate authority (Q54): refused without it, with a plain reason; a bad paste is refused", async () => {
  if (!OWN_CA) {
    console.log("      (skipped: not the local test OpenEMR, or no saved certificate)");
    return;
  }
  const bad = await call("POST", CONN, { body: { baseUrl: BASE, caCertificate: ["-----BEGIN ", "PRIVATE KEY-----\nabc\n-----END ", "PRIVATE KEY-----"].join("") } });
  eq(bad.status, 400, "a private key pasted");
  expect(/private key/i.test(bad.json?.error ?? ""), `reason: ${bad.json?.error}`);
  const garbage = await call("POST", CONN, { body: { baseUrl: BASE, caCertificate: "not a certificate" } });
  eq(garbage.status, 400, "text that isn't a certificate");
  const res = await call("POST", CONN, { body: { baseUrl: BASE } });
  if (res.status === 201) {
    // The dev server trusts the certificate process-wide (NODE_EXTRA_CA_CERTS): start over.
    console.log("      (the server trusts the certificate process-wide: refusal check skipped)");
    eq((await call("DELETE", CONN)).status, 204, "disconnect");
    return;
  }
  eq(res.status, 502, "connect without the CA");
  const reason = String(res.json?.error ?? "");
  console.log(`      without the CA → ${res.status} "${reason}"`);
  expect(/doesn't trust OpenEMR's certificate/.test(reason) && reason.includes("This server uses our own certificate authority"), "the reason names the certificate and the switch");
  eq((await call("GET", CONN)).json?.connection, null, "nothing stored after the refusal");
});

await step("connect: POST /connection registers both clients and makes the pull key", async () => {
  const res = await call("POST", CONN, { body: { baseUrl: BASE, ...(OWN_CA ? { caCertificate: OWN_CA } : {}) } });
  expect(res.status === 201, `connect answered ${res.status} ${res.json?.error ?? ""} ${(res.json?.details ?? []).join(" ")}`);
  connection = res.json.connection;
  pullClientId = need(connection?.pull?.clientId, "pull client id");
  sendClientId = need(connection?.send?.clientId, "send client id");
  system = connection.baseUrl;
  eq(system, `${BASE}/apis/default/fhir`, "stored FHIR base");
  expect(connection.pull.publicJwk && !("d" in connection.pull.publicJwk), "the view shows the public key only");
  eq(connection.send.signedIn, false, "not signed in yet");
  const notes = (res.json.notes ?? []).join(" ");
  expect(/API Clients/.test(notes), "the answer says where to enable the clients");
  console.log(`      ${connection.serverSoftware} ${connection.serverVersion ?? "(version after sign-in)"}, FHIR ${connection.fhirVersion}`);
  eq((await call("POST", CONN, { body: { baseUrl: BASE } })).status, 409, "a second connect");
  if (OWN_CA) {
    eq(connection.caCertificates?.[0]?.subject, "localhost", "the view names the trusted CA");
    expect(!JSON.stringify(connection).includes("BEGIN CERTIFICATE"), "the view never carries the PEM");
    await dbCheck("the CA is stored on the connection row", async (s) => {
      const [row] = await s`SELECT ca_certificate FROM fhir_connections`;
      expect(String(row.ca_certificate ?? "").startsWith("-----BEGIN CERTIFICATE-----"), "ca_certificate holds the PEM");
    });
  }
});

await step("own certificate authority (Q54): removed, Firstline can't reach OpenEMR; put back, it can; logged", async () => {
  if (!OWN_CA) {
    console.log("      (skipped: not the local test OpenEMR)");
    return;
  }
  need(sendClientId, "a connection");
  const off = await call("PATCH", CONN, { body: { caCertificate: null } });
  eq(off.status, 200, "remove");
  eq(off.json.connection.caCertificates, null, "no CA after removing it");
  const offNote = (off.json.notes ?? []).at(-1) ?? "";
  console.log(`      removed → "${offNote}"`);
  if (/reached OpenEMR with the public/.test(offNote)) console.log("      (the server trusts the certificate process-wide)");
  else expect(/can't reach OpenEMR without it/.test(offNote), "the note says OpenEMR can't be reached without it");
  const on = await call("PATCH", CONN, { body: { caCertificate: OWN_CA } });
  eq(on.status, 200, "put back");
  expect(/reached OpenEMR with this certificate authority/.test((on.json.notes ?? []).at(-1) ?? ""), `note: ${(on.json.notes ?? []).at(-1)}`);
  eq((await call("PATCH", CONN, { body: { caCertificate: "nope" } })).status, 400, "a bad replacement");
  await dbCheck("both changes are in the exchange log, without the certificate", async (s) => {
    const rows = await s`SELECT detail FROM data_exchange_log WHERE action = 'connection_update' AND created_at > now() - interval '5 minutes' ORDER BY created_at`;
    const details = rows.map((r: any) => r.detail);
    expect(details.includes("certificate authority removed") && details.includes("certificate authority set"), `log details: ${details.join(", ")}`);
    expect(!JSON.stringify(rows).includes("BEGIN"), "no PEM in the log");
  });
});

// "Trust this server's certificate" (Q35). The local OpenEMR's certificate is self-signed; from
// here on the run trusts it by fingerprint instead of as its own CA (E2E_TLS=ca keeps the CA), so
// pulling and sending below go through the pinned check (the local-test skip doesn't apply).
const PIN_FP = OWN_CA ? new X509Certificate(OWN_CA).fingerprint256 : null;
const MADE_UP_FP = Array.from({ length: 32 }, (_, i) => (i * 7 + 16).toString(16).toUpperCase().padStart(2, "0")).join(":");

await step("trust this server's certificate (Q35): check, confirm, connect through it; logged with the fingerprint only", async () => {
  if (!PIN_FP) {
    console.log("      (skipped: not the local test OpenEMR)");
    return;
  }
  need(sendClientId, "a connection");
  const check = await call("POST", `${CONN}/certificate`, { body: {} });
  eq(check.status, 200, "check certificate");
  eq(check.json.fingerprint256, PIN_FP, "the fingerprint of the certificate OpenEMR presents");
  eq([check.json.subject, check.json.selfSigned, check.json.namesHost, check.json.problem], ["localhost", true, true, null], "facts");
  expect(!check.text.includes("BEGIN CERTIFICATE"), "the check never returns the certificate");
  // Before connecting, the typed address works the same.
  eq((await call("POST", `${CONN}/certificate`, { body: { baseUrl: BASE } })).json?.fingerprint256, PIN_FP, "check by address");
  const both = await call("PATCH", CONN, { body: { pinnedCertificate: { fingerprint256: PIN_FP } } });
  eq(both.status, 409, "trust it while the own CA is on");
  expect(/not both/.test(both.json?.error ?? ""), `reason: ${both.json?.error}`);
  eq((await call("PATCH", CONN, { body: { caCertificate: null } })).status, 200, "own CA off");
  const stale = await call("PATCH", CONN, { body: { pinnedCertificate: { fingerprint256: MADE_UP_FP } } });
  eq(stale.status, 409, "confirming a fingerprint the server doesn't present");
  eq(stale.json?.error, "The server's certificate changed since you checked it. Check it again.", "reason");
  eq((await call("PATCH", CONN, { body: { pinnedCertificate: { fingerprint256: "AB:CD" } } })).status, 400, "not a fingerprint");
  const on = await call("PATCH", CONN, { body: { pinnedCertificate: { fingerprint256: PIN_FP } } });
  eq(on.status, 200, "trust it");
  eq(on.json.connection.pinnedCertificate?.fingerprint256, PIN_FP, "the view shows the trusted fingerprint");
  expect(String(on.json.connection.pinnedCertificate?.expiresAt ?? "").startsWith("20"), "and its expiry");
  eq(on.json.connection.caCertificates, null, "no CA alongside it");
  expect(/reached OpenEMR with this certificate/.test((on.json.notes ?? []).at(-1) ?? ""), `note: ${(on.json.notes ?? []).at(-1)}`);
  eq((await call("PATCH", CONN, { body: { caCertificate: OWN_CA } })).status, 409, "own CA while a certificate is trusted");
  await dbCheck("the fingerprint is stored, the CA isn't; the log holds the fingerprint, never the certificate", async (s) => {
    const [row] = await s`SELECT ca_certificate, pinned_certificate_sha256, pinned_certificate_expires_at FROM fhir_connections`;
    eq([row.ca_certificate, row.pinned_certificate_sha256], [null, PIN_FP], "stored");
    expect(row.pinned_certificate_expires_at, "expiry stored");
    const logs = await s`SELECT action, detail FROM data_exchange_log WHERE created_at > now() - interval '5 minutes' AND (action = 'certificate_check' OR detail LIKE 'trusted server certificate%')`;
    const details = logs.map((r: any) => `${r.action}: ${r.detail}`);
    expect(details.includes(`certificate_check: SHA-256 ${PIN_FP}`), `log: ${details.join(" | ")}`);
    expect(details.includes(`connection_update: trusted server certificate SHA-256 ${PIN_FP}`), `log: ${details.join(" | ")}`);
    expect(!JSON.stringify(logs).includes("BEGIN"), "no certificate in the log");
  });
});

await step("trust this server's certificate (Q35): a different certificate is refused with the reason, never skipped", async () => {
  if (!PIN_FP) {
    console.log("      (skipped: not the local test OpenEMR)");
    return;
  }
  // The stored fingerprint stands for a server whose certificate was replaced.
  if (!sql) {
    skippedDbChecks.push("a changed certificate is refused");
    return;
  }
  await sql`UPDATE fhir_connections SET pinned_certificate_sha256 = ${MADE_UP_FP}`;
  try {
    const test = await call("POST", `${CONN}/test`, { body: { what: "pull" } });
    eq(test.status, 200, "test status");
    eq([test.json?.ok, test.json?.message], [false, "The server's certificate changed. Check it again."], "pull test with another certificate");
    const view = await call("GET", CONN);
    eq(view.json.connection.lastError, "The server's certificate changed. Check it again.", "the status shows the reason");
  } finally {
    await sql`UPDATE fhir_connections SET pinned_certificate_sha256 = ${PIN_FP}`;
  }
  if (process.env.E2E_TLS === "ca") {
    eq((await call("PATCH", CONN, { body: { pinnedCertificate: null } })).status, 200, "stop trusting it");
    eq((await call("PATCH", CONN, { body: { caCertificate: OWN_CA } })).status, 200, "own CA back (E2E_TLS=ca)");
  }
});

await step("enable both Firstline clients in OpenEMR (Admin → System → API Clients, as SQL)", async () => {
  need(sendClientId, "the registered clients");
  const ids = [pullClientId, sendClientId].map(sqlString).join(", ");
  const before = oeDb(`SELECT client_id, is_enabled FROM oauth_clients WHERE client_id IN (${ids})`);
  eq(before.length, 2, "both clients registered in OpenEMR");
  oeDb(`UPDATE oauth_clients SET is_enabled = 1 WHERE client_id IN (${ids})`);
  const after = oeDb(`SELECT is_enabled FROM oauth_clients WHERE client_id IN (${ids})`);
  eq(after.map((r) => r[0]), ["1", "1"], "enabled");
  const test = await call("POST", `${CONN}/test`, { body: { what: "pull" } });
  eq(test.status, 200, "test status");
  expect(test.json?.ok === true, `pull test: ${test.json?.message} ${test.json?.fix ?? ""}`);
});

await step("sign in for sending: /sign-in → OpenEMR login and consent (scripted) → /callback", async () => {
  need(sendClientId, "a connection");
  const start = await call("GET", `${CONN}/sign-in`, { redirect: "manual" });
  eq(start.status, 302, "sign-in status");
  const authorizeUrl = start.headers.get("location") ?? "";
  expect(authorizeUrl.startsWith(BASE), "sign-in redirects to the OpenEMR server");
  const cookie = (start.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("fl_openemr_signin="));
  expect(cookie, "the sign-in cookie is set");
  const redirectUri = new URL(authorizeUrl).searchParams.get("redirect_uri") ?? "";
  expect(redirectUri.endsWith(`${CONN}/callback`), "the redirect URI is the callback route");
  const back = await completeOpenEmrSignIn(authorizeUrl, redirectUri);
  // The callback is called on BASE_URL (the same server; its public address may differ locally).
  const cb = new URL(back);
  const done = await call("GET", `${CONN}/callback${cb.search}`, { cookie, redirect: "manual" });
  eq(done.status, 302, "callback status");
  const to = done.headers.get("location") ?? "";
  expect(to.includes("signedIn=1"), `callback went to ${to.replace(/\?.*$/, "")} with ${new URL(to, BASE_URL).searchParams.toString()}`);
  const view = (await call("GET", CONN)).json.connection;
  eq(view.send.signedIn, true, "signed in");
  expect(/^.{2}…?.*.{2}$/.test(view.send.tokenHint ?? "") && (view.send.tokenHint ?? "").length < 12, "token shown as a hint only");
  connection = view;
  const test = await call("POST", `${CONN}/test`, { body: { what: "send" } });
  expect(test.json?.ok === true, `send test: ${test.json?.message} ${test.json?.fix ?? ""}`);
  console.log(`      ${test.json.message}`);
  await dbCheck("the stored sign-in is encrypted", async (s) => {
    const [row] = await s`SELECT refresh_token_enc, send_client_secret_enc, pull_private_key_enc FROM fhir_connections`;
    for (const v of [row.refresh_token_enc, row.send_client_secret_enc, row.pull_private_key_enc]) {
      expect(v && !String(v).includes("BEGIN") && !String(v).startsWith("{"), "secret columns hold encrypted values");
    }
    if (process.env.FHIR_CONNECTION_KEY) {
      const { decryptSecret } = await import("../../../apps/web/lib/fhir/secrets");
      expect(decryptSecret(row.refresh_token_enc).length > 20, "the refresh token decrypts with FHIR_CONNECTION_KEY");
    }
  });
});

let dbBefore: Record<string, number> = {};
async function dbCounts(s: SQL) {
  const [c] = await s`
    SELECT (SELECT count(*) FROM patients)::int AS patients,
      (SELECT count(*) FROM notes)::int AS notes,
      (SELECT count(*) FROM patient_list_items WHERE kind = 'problem')::int AS problem,
      (SELECT count(*) FROM patient_list_items WHERE kind = 'allergy')::int AS allergy,
      (SELECT count(*) FROM patient_list_items WHERE kind = 'surgery')::int AS surgery,
      (SELECT count(*) FROM patient_list_items WHERE kind = 'medication')::int AS medication`;
  return c as Record<string, number>;
}

await step("first pull: preview has the seed, nothing written; confirm, apply, rows added", async () => {
  need(connection?.send?.signedIn, "a connection");
  await dbCheck("database before the pull", async (s) => {
    dbBefore = await dbCounts(s);
  });
  // Q55: the seed's missions; the first pull puts the patients it creates in the first one.
  await dbCheck("the seed's missions", async (s) => {
    pullMissions = (await s`SELECT id, name FROM missions ORDER BY name LIMIT 2`) as Array<{ id: string; name: string }>;
  });
  const mission = pullMissions[0] ?? null;
  eq((await call("POST", `${CONN}/pull`, { body: { missionId: "not-a-mission" } })).status, 400, "an unknown mission");
  const created = await call("POST", `${CONN}/pull`, { body: mission ? { missionId: mission.id } : {} });
  expect(created.status === 201, `pull answered ${created.status} ${created.json?.error ?? ""}`);
  const id = created.json.job.id as string;
  eq(created.json.job.missionId ?? null, mission?.id ?? null, "the pull job carries the mission (the preview's mission line)");
  const planned = await stepUntil(id, ["awaiting_confirmation"]);
  eq(planned.missionId ?? null, mission?.id ?? null, "the preview still names the mission");
  const r = planned.report;
  const got = {
    patients: byType(r, "Patient").new,
    matched: byType(r, "Patient").matched,
    problems: byType(r, "Condition").new,
    allergies: byType(r, "AllergyIntolerance").new,
    surgeries: byType(r, "Procedure").new,
    medicines: byType(r, "MedicationRequest").new,
  };
  console.log(`      preview ${JSON.stringify(got)}; not taken ${JSON.stringify(r.notTaken ?? {})}`);
  eq(got, { ...SEED, matched: 0 }, "preview");
  await dbCheck("pull preview writes nothing", async (s) => {
    eq(await dbCounts(s), dbBefore, "database after the preview");
  });
  const c = await call("POST", `${JOBS}/${id}/confirm`, { body: {} });
  eq(c.status, 200, "confirm");
  const done = await stepUntil(id, ["done"]);
  eq(byType(done.report, "Patient").new, SEED.patients, "report Patient new");
  await dbCheck("rows added by the first pull", async (s) => {
    const now = await dbCounts(s);
    eq(
      { patients: now.patients - dbBefore.patients, problem: now.problem - dbBefore.problem, allergy: now.allergy - dbBefore.allergy, surgery: now.surgery - dbBefore.surgery, medication: now.medication - dbBefore.medication },
      { patients: SEED.patients, problem: SEED.problems, allergy: SEED.allergies, surgery: SEED.surgeries, medication: SEED.medicines },
      "added rows",
    );
  });
  await dbCheck("the patients the first pull created are in the chosen mission (Q55)", async (s) => {
    const rowsIn = await s`SELECT p.mission_id FROM patients p JOIN external_identifiers e ON e.local_id = p.id
      WHERE e.created_by_job_id = ${id} AND e.resource_type = 'Patient' AND e.system = ${system}`;
    eq(rowsIn.length, SEED.patients, "pulled patients");
    eq([...new Set(rowsIn.map((r: any) => r.mission_id))], [need(mission, "a seed mission").id], "their mission");
  });
  const view = (await call("GET", CONN)).json.connection;
  expect(view.pull.lastPullAt, "last pull time recorded");
  eq(view.counts.patients >= SEED.patients, true, "connection counts the pulled patients");
  firstPullDone = true;
});

// Made-up patients, made through the app's own routes (POST /api/patient, list items, notes, orders).
async function makePatient(
  key: keyof typeof made,
  p: { first: string; last: string; gender: string; dob: string; email?: string; smokeCount?: string; drinkCount?: string; chiefComplaint?: string },
  plan: {
    problems?: Array<{ text: string; startDate?: string }>;
    allergies?: Array<{ text: string; reaction?: string }>;
    surgeries?: Array<{ text: string; startDate?: string }>;
    medicines?: Array<{ text: string; doseText?: string; startDate?: string }>;
    familyHistory?: Array<{ text: string; relation?: string }>;
    orderLines?: Array<{ diagnosis: string; medication: string; dosage: string; frequency: string; quantity: string }>;
    notes?: Array<{ noteType: string; content: unknown; draft?: boolean }>;
  } = {},
): Promise<Made> {
  const res = await call("POST", "/api/patient", {
    body: {
      firstName: p.first,
      lastName: p.last,
      dob: p.dob,
      gender: p.gender,
      city: "Sampletown",
      country: "Exampleland",
      language: "Arabic",
      phone: "+10000000000",
      email: p.email ?? "made-up@example.org",
    },
  });
  expect(res.status === 201, `create patient answered ${res.status}`);
  const id = res.json.patient.id as string;
  if (p.smokeCount || p.drinkCount || p.chiefComplaint) {
    // Create doesn't take them; the chart's own edit route does.
    const upd = await call("PATCH", "/api/patient", { body: { id, smokeCount: p.smokeCount, drinkCount: p.drinkCount, chiefComplaint: p.chiefComplaint } });
    expect(upd.status === 200, `patient edit answered ${upd.status}`);
  }
  const m: Made = { id, first: p.first, last: p.last, problems: [], allergies: [], surgeries: [], medicines: [], familyHistory: [], orderLines: 0, notes: { finished: [], transcript: null, draft: null } };
  const listItems = [
    ...(plan.problems ?? []).map((x) => ({ kind: "problem", ...x })),
    ...(plan.allergies ?? []).map((x) => ({ kind: "allergy", ...x })),
    ...(plan.surgeries ?? []).map((x) => ({ kind: "surgery", ...x })),
    ...(plan.medicines ?? []).map((x) => ({ kind: "medication", ...x })),
    ...(plan.familyHistory ?? []).map((x) => ({ kind: "family_history", ...x })),
  ];
  if (listItems.length) {
    const li = await call("POST", `/api/patient/${id}/list-items`, { body: { items: listItems } });
    expect(li.status === 201, `list items answered ${li.status} ${JSON.stringify(li.json?.details ?? "")}`);
    for (const it of li.json.items as Array<{ id: string; kind: string; text: string }>) {
      if (it.kind === "problem") m.problems.push({ id: it.id, text: it.text });
      if (it.kind === "allergy") m.allergies.push(it.id);
      if (it.kind === "surgery") m.surgeries.push(it.id);
      if (it.kind === "medication") m.medicines.push(it.id);
      if (it.kind === "family_history") m.familyHistory.push(it.id);
    }
  }
  if (plan.orderLines?.length) {
    const o = await call("POST", `/api/patient/${id}/medications/med-order`, {
      body: {
        doctorSpecialty: "General Medicine",
        prescribingDr: "Dr Made-up Example",
        drEmail: "made-up-doctor@example.org",
        drId: adminUserId,
        patientName: `${p.first} ${p.last}`,
        patientPhone: "+10000000000",
        patientCity: "Sampletown",
        patientCountry: "Exampleland",
        orderDate: "2026-12-10",
        validated: true,
        medications: plan.orderLines,
      },
    });
    expect(o.status === 201 || o.status === 200, `med order answered ${o.status} ${o.json?.error ?? ""}`);
    m.orderLines = plan.orderLines.length;
  }
  for (const n of plan.notes ?? []) {
    const r = await call("POST", `/api/patient/${id}/notes/doctor-notes`, {
      body: { noteType: n.noteType, content: n.content, draft: n.draft ?? false, email: EMAIL, authorName: "Dr Made-up Example", authorID: adminUserId },
    });
    expect(r.status === 201 || r.status === 200, `note answered ${r.status} ${r.json?.error ?? ""}`);
    const noteId = (r.json?.note?.id ?? r.json?.notes?.[0]?.id ?? r.json?.[0]?.id ?? r.json?.id) as string;
    expect(noteId, "note id in the answer");
    if (n.draft) m.notes.draft = noteId;
    else if (n.noteType === "patient_call") m.notes.transcript = noteId;
    else m.notes.finished.push(noteId);
  }
  made[key] = m;
  return m;
}

await step("make two Firstline patients (notes with a call transcript, surgery, medicine order, problems, allergies)", async () => {
  await appRoutes(async () => {
    await makePatient("a", { first: "Yasmin", last: `Zzp3e Haddad ${run}`, gender: "Female", dob: "1986-04-12", smokeCount: "Made-up: 5 a day", drinkCount: "Made-up: none", chiefComplaint: "Made-up: headache for two days" }, {
      problems: [
        { text: "Made-up essential hypertension", startDate: "2019-03-01" },
        { text: "Made-up type 2 diabetes" },
      ],
      allergies: [{ text: "Made-up penicillin allergy", reaction: "Rash" }],
      surgeries: [{ text: "Made-up laparoscopic appendectomy", startDate: "2015-09-14" }],
      familyHistory: [{ text: "Made-up type 2 diabetes", relation: "Mother" }],
      orderLines: [
        { diagnosis: "Made-up hypertension", medication: "Made-up amlodipine 5 mg", dosage: "1 tablet", frequency: "once daily", quantity: "30" },
        { diagnosis: "Made-up diabetes", medication: "Made-up metformin 500 mg", dosage: "1 tablet", frequency: "twice daily", quantity: "60" },
      ],
      notes: [
        { noteType: "subjective", content: { subjective: "Made-up: headache for two days.", objective: "Made-up: BP 150/95.", assessment: "Made-up: uncontrolled hypertension.", plan: "Made-up: adjust dose, review in a week." } },
        {
          noteType: "patient_call",
          content: {
            callStartedAt: "2026-12-11T15:00:00.000Z", durationSeconds: 95, doctorLocale: "en-US", patientLocale: "ar-JO", mode: "post_call",
            engine: "made-up engine", languageSupported: true,
            segments: [
              { speaker: "doctor", text: "Made-up: how is the headache today?", startMs: 0 },
              { speaker: "patient", text: "Made-up: better since yesterday.", startMs: 4100 },
            ],
          },
        },
        { noteType: "subjective", content: { subjective: "Made-up draft that must not be sent." }, draft: true },
      ],
    });
    await makePatient("b", { first: "Tariq", last: `Zzp3e Nasser ${run}`, gender: "Male", dob: "1979-11-02" }, {
      problems: [{ text: "Made-up chronic low back pain", startDate: "2021-06-15" }],
      allergies: [{ text: "Made-up sulfa allergy", reaction: "Hives" }],
      medicines: [{ text: "Made-up ibuprofen 400 mg", doseText: "1 tablet when needed", startDate: "2026-11-01" }],
      orderLines: [{ diagnosis: "Made-up back pain", medication: "Made-up paracetamol 500 mg", dosage: "2 tablets", frequency: "three times daily", quantity: "40" }],
      notes: [{ noteType: "blank", content: { noteField: "Made-up: follow-up visit, pain improving. نص تجريبي فقط." } }],
    });
    // For the failing send: OpenEMR refuses this one (its email isn't valid there), and one that
    // isn't ready (a one-letter last name).
    await makePatient("refused", { first: "Rami", last: `Zzp3e Refused ${run}`, gender: "Male", dob: "1990-01-20", email: "not-an-email" }, {
      problems: [{ text: "Made-up asthma", startDate: "2010-01-01" }],
    });
    await makePatient("notReady", { first: "Huda", last: "Z", gender: "Female", dob: "1995-05-05" });
  });
  const a = need(made.a, "patient A");
  eq([a.problems.length, a.allergies.length, a.surgeries.length, a.notes.finished.length, !!a.notes.transcript, !!a.notes.draft], [2, 1, 1, 1, true, true], "patient A rows");
  await dbCheck("the made-up patients' rows", async (s) => {
    const [n] = await s`SELECT count(*)::int AS n FROM notes WHERE patient_id = ${a.id} AND draft = false`;
    eq(n.n, 2, "finished notes of patient A");
    const [o] = await s`SELECT coalesce(sum(json_array_length(medications)), 0)::int AS n FROM med_orders WHERE patient_id IN (${a.id}, ${need(made.b, "patient B").id})`;
    eq(o.n, 3, "order lines");
  });
});

await step("readiness: the two are ready, the one-letter last name is not (with a reason)", async () => {
  const ids = [need(made.a, "patients").id, need(made.b, "patients").id, need(made.notReady, "patients").id];
  const res = await call("POST", `${CONN}/readiness`, { body: { patientIds: ids } });
  eq(res.status, 200, "readiness status");
  const byId = new Map((res.json.rows as any[]).map((r) => [r.patientId, r]));
  eq([byId.get(ids[0])?.ready, byId.get(ids[1])?.ready, byId.get(ids[2])?.ready], [true, true, false], "ready flags");
  expect((byId.get(ids[2])?.reasons ?? []).some((x: string) => /last name/i.test(x)), "the reason names the last name");
  console.log(`      not ready: "${byId.get(ids[2]).reasons.join("; ")}"; sending to ${res.json.serverName}`);
});

async function send(patientIds: string[], until = ["done"]): Promise<JobView> {
  const res = await call("POST", `${CONN}/send`, { body: { selection: { patientIds } } });
  expect(res.status === 201, `send answered ${res.status} ${res.json?.error ?? ""}`);
  return stepUntil(res.json.job.id, until);
}

await step("send the two: created in OpenEMR with their lists, orders, surgery and notes", async () => {
  const a = need(made.a, "patients");
  const b = need(made.b, "patients");
  const job = await send([a.id, b.id]);
  const sent = job.report.send as Array<{ patientId: string; externalId: string | null; ready: boolean; items: Item[] }>;
  for (const p of sent) if (p.externalId) external[p.patientId] = p.externalId;
  console.log(`      outcomes ${JSON.stringify(tally(items(job)))}`);
  const bad = items(job).filter((i) => ["refused", "failed"].includes(i.outcome));
  for (const i of bad) console.log(`      ${i.kind} ${i.outcome}: ${i.reason}`);
  expect(external[a.id] && external[b.id], "both patients have an OpenEMR id");
  eq(bad.length, 0, "refused or failed items");
  const created = (pid: string, kind: string) => items(job, pid).filter((i) => i.kind === kind && i.outcome === "created").length;
  eq(
    [created(a.id, "patient"), created(a.id, "problem"), created(a.id, "allergy"), created(a.id, "surgery"), created(a.id, "note"), created(a.id, "summary")],
    [1, 2, 1, 1, 2, 1],
    "patient A created (patient, problems, allergy, surgery, notes, Firstline summary)",
  );
  expect(!items(job, a.id).some((i) => i.kind === "family_history" || i.kind === "social_history"), "family and social history aren't listed as not sent any more");
  expect(!items(job, a.id).some((i) => i.kind === "chief_complaint"), "the chief complaint isn't listed as not sent any more (it is in the summary)");
  expect(!items(job, b.id).some((i) => i.kind === "summary"), "patient B has nothing to summarise: no summary");
  eq([created(b.id, "patient"), created(b.id, "problem"), created(b.id, "allergy"), created(b.id, "medication"), created(b.id, "note")], [1, 1, 1, 1, 1], "patient B created");
  const orderLines = items(job).filter((i) => i.kind !== "medication" && /order/.test(i.kind) && i.outcome === "created").length;
  eq(orderLines, 3, "medicine order lines created");
  expect(!items(job, a.id).some((i) => i.localId === a.notes.draft), "the draft note isn't in the report");

  const ca = await countThere(a.last, external[a.id]);
  const cb = await countThere(b.last, external[b.id]);
  afterFirstSend[a.id] = ca;
  afterFirstSend[b.id] = cb;
  console.log(`      OpenEMR A ${JSON.stringify({ ...ca, documents: ca.documents.length })}, B ${JSON.stringify({ ...cb, documents: cb.documents.length })}`);
  eq([ca.copies, cb.copies], [1, 1], "one OpenEMR patient each");
  eq([ca.conditions, ca.allergies, ca.medicines, ca.procedures, ca.surgeries], [2, 1, 2, 1, 1], "patient A in OpenEMR (problems, allergy, order lines, Procedure, surgery list)");
  eq([cb.conditions, cb.allergies, cb.medicationList], [1, 1, 1], "patient B in OpenEMR (problem, allergy, medication list)");
  eq(cb.medicines, 2, "patient B MedicationRequests (order line + medication list entry, V3)");
  eq(ca.documents.length, 3, "patient A documents (note + transcript + Firstline summary; no draft)");
  const summaryFiles = ca.documents.filter((n) => /^Firstline summary \d{4}-\d{2}-\d{2} v1\.txt$/.test(n));
  eq(summaryFiles.length, 1, "one Firstline summary document, dated, copy 1");
  {
    const pid = String((await oe("GET", `${API}/patient/${external[a.id]}`)).json?.data?.pid ?? "");
    const doc = rows(await oe("GET", `${API}/patient/${pid}/document?path=${CATEGORY}`)).find((d: any) => String(d.filename).startsWith("Firstline summary "));
    const file = await http("GET", `${API}/patient/${pid}/document/${doc?.id}`, { token: await userToken(), headers: { Accept: "*/*" } });
    for (const want of ["Firstline summary", "Chief complaint\nMade-up: headache for two days", "Family history", "Made-up type 2 diabetes", "Relative: Mother", "Smoking: Made-up: 5 a day", "Alcohol use: Made-up: none"]) {
      expect(file.text.includes(want), `the summary file has "${want}"`);
    }
  }
  eq(ca.documents.filter((n) => n.startsWith("Firstline transcript ")).length, 1, "the transcript is labelled");
  {
    const pid = String((await oe("GET", `${API}/patient/${external[a.id]}`)).json?.data?.pid ?? "");
    const doc = rows(await oe("GET", `${API}/patient/${pid}/document?path=${CATEGORY}`)).find((d: any) => String(d.filename).startsWith("Firstline transcript "));
    const file = await http("GET", `${API}/patient/${pid}/document/${doc?.id}`, { token: await userToken(), headers: { Accept: "*/*" } });
    expect(/machine transcript/i.test(file.text.split("\n")[0] ?? ""), "the transcript file's first line says it is a machine transcript");
  }
  eq(cb.documents.length, 1, "patient B documents");
  expect([...ca.documents, ...cb.documents].every((n) => !n.includes("Yasmin") && !n.includes("Haddad") && !n.includes("Tariq") && !n.includes("Nasser")), "file names carry no patient name");
  await dbCheck("links stored for everything sent", async (s) => {
    const [l] = await s`SELECT count(*)::int AS n FROM external_identifiers WHERE system = ${system} AND external_id NOT LIKE 'pending:%'
      AND local_id IN (SELECT id FROM patients WHERE id IN (${a.id}, ${b.id})
        UNION SELECT id FROM patient_list_items WHERE patient_id IN (${a.id}, ${b.id})
        UNION SELECT id FROM notes WHERE patient_id IN (${a.id}, ${b.id}))`;
    // 2 patients + 7 list items + 3 notes (order lines are keyed by their own ids; the family
    // history item has none: it went in the summary, whose link is keyed by a derived id)
    eq(l.n, 12, "links for patients, list items and notes");
    const [sl] = await s`SELECT external_alt_id, external_version FROM external_identifiers WHERE system = ${system}
      AND resource_type = 'DocumentReference' AND external_alt_id LIKE 'Firstline summary %'`;
    expect(sl && /^s1:[0-9a-f]{64}$/.test(sl.external_version), "the summary link stores its content hash");
  });
});

await step("send again: nothing new in OpenEMR, no second copy of any note", async () => {
  const a = need(made.a, "patients");
  const b = need(made.b, "patients");
  need(afterFirstSend[a.id], "the first send");
  const job = await send([a.id, b.id]);
  const t = tally(items(job));
  console.log(`      outcomes ${JSON.stringify(t)}`);
  eq(items(job).filter((i) => i.outcome === "created" || i.outcome === "updated").length, 0, "created or updated items");
  eq(await countThere(a.last, external[a.id]), afterFirstSend[a.id], "patient A in OpenEMR");
  eq(await countThere(b.last, external[b.id]), afterFirstSend[b.id], "patient B in OpenEMR");
  eq(items(job, a.id).find((i) => i.kind === "summary")?.outcome, "unchanged", "the Firstline summary is unchanged (no second copy)");
});

await step("change the family history and chief complaint: the Firstline summary goes again as a second dated copy, once", async () => {
  const a = need(made.a, "patients");
  const fh = need(a.familyHistory[0], "patient A's family history item");
  await appRoutes(async () => {
    const patch = await call("PATCH", `/api/patient/${a.id}/list-items/${fh}`, { body: { relation: "Father" } });
    eq(patch.status, 200, "local edit");
    const cc = await call("PATCH", "/api/patient", { body: { id: a.id, chiefComplaint: "Made-up: headache, now with fever" } });
    eq(cc.status, 200, "chief complaint edit");
  });
  const job = await send([a.id]);
  const it = items(job, a.id).find((i) => i.kind === "summary");
  console.log(`      summary: ${it?.outcome} "${it?.reason ?? ""}"`);
  eq(it?.outcome, "updated", "the summary outcome");
  const there = await countThere(a.last, external[a.id]);
  const copies = there.documents.filter((n) => n.startsWith("Firstline summary "));
  eq(copies.length, 2, "summary copies in OpenEMR");
  expect(copies.some((n) => / v2\.txt$/.test(n)), `the second copy is numbered v2 (${copies.join(", ")})`);
  eq(there.documents.length, afterFirstSend[a.id].documents.length + 1, "only one new document");
  {
    const pid = String((await oe("GET", `${API}/patient/${external[a.id]}`)).json?.data?.pid ?? "");
    const doc = rows(await oe("GET", `${API}/patient/${pid}/document?path=${CATEGORY}`)).find((d: any) => / v2\.txt$/.test(String(d.filename)) && String(d.filename).startsWith("Firstline summary "));
    const file = await http("GET", `${API}/patient/${pid}/document/${doc?.id}`, { token: await userToken(), headers: { Accept: "*/*" } });
    expect(file.text.includes("Relative: Father"), "the second copy has the change");
    expect(file.text.includes("Chief complaint\nMade-up: headache, now with fever"), "the second copy has the new chief complaint");
  }
  const again = await send([a.id]);
  eq(items(again, a.id).find((i) => i.kind === "summary")?.outcome, "unchanged", "sent again unchanged");
  eq((await countThere(a.last, external[a.id])).documents.filter((n) => n.startsWith("Firstline summary ")).length, 2, "still two copies");
  afterFirstSend[a.id] = await countThere(a.last, external[a.id]);
});

await step("pull again: the sent patients and notes come back matched, not as new records", async () => {
  expect(firstPullDone, "needs the first pull (an earlier step failed)");
  const a = need(made.a, "patients");
  const b = need(made.b, "patients");
  let sentMissionsBefore: unknown[] = [];
  await dbCheck("database before the second pull", async (s) => {
    dbBefore = await dbCounts(s);
    sentMissionsBefore = (await s`SELECT mission_id FROM patients WHERE id IN (${a.id}, ${b.id}) ORDER BY id`).map((r: any) => r.mission_id);
  });
  // Q55: another mission this time; every patient is matched, so nobody's mission changes.
  const otherMission = pullMissions[1] ?? null;
  const created = await call("POST", `${CONN}/pull`, { body: otherMission ? { missionId: otherMission.id } : {} });
  expect(created.status === 201, `pull answered ${created.status} ${created.json?.error ?? ""}`);
  const id = created.json.job.id as string;
  eq(created.json.job.missionId ?? null, otherMission?.id ?? null, "the second pull carries its mission");
  const planned = await stepUntil(id, ["awaiting_confirmation", "done"]);
  const r = planned.report;
  const got = Object.fromEntries(
    ["Patient", "Condition", "AllergyIntolerance", "Procedure", "MedicationRequest", "DocumentReference"].map((t) => [t, byType(r, t)]),
  );
  console.log(`      preview ${JSON.stringify(got)}`);
  const skips = Object.entries(r.byType ?? {}).flatMap(([t, v]: [string, any]) => (v.skipped ?? []).map((s: any) => `${t} ${s.code} ${s.count}`));
  if (skips.length) console.log(`      skipped: ${skips.join(", ")}`);
  expect(planned.status === "awaiting_confirmation", `the second pull ended as ${planned.status}: ${(r?.notes ?? []).join(" ")}`);
  eq(got.Patient.new, 0, "new patients");
  expect(got.Patient.matched >= 2, `the sent patients are matched (matched ${got.Patient.matched})`);
  for (const t of ["Condition", "AllergyIntolerance", "Procedure", "MedicationRequest"]) eq(got[t].new, 0, `new ${t}`);
  const docSkips = (r.byType?.DocumentReference?.skipped ?? []).find((x: any) => x.code === "sent_from_firstline")?.count ?? 0;
  // 3 notes + 2 copies of patient A's Firstline summary
  expect(docSkips >= 5, `notes and summaries Firstline sent are skipped as sent from Firstline (${docSkips})`);
  eq((await call("POST", `${JOBS}/${id}/confirm`, { body: {} })).status, 200, "confirm");
  const done = await stepUntil(id, ["done"]);
  eq(done.counts?.new ?? 0, 0, "counts.new");
  await dbCheck("nothing added by the second pull", async (s) => {
    eq(await dbCounts(s), dbBefore, "database after the second pull");
    const [n] = await s`SELECT count(*)::int AS n FROM notes WHERE patient_id IN (${a.id}, ${b.id})`;
    eq(n.n, 4, "notes of the two patients (3 finished + 1 draft)");
    // Matched patients keep their missions (Q55): the seed patients stay in the first pull's
    // mission, the two sent patients in theirs.
    const seedMissions = await s`SELECT DISTINCT p.mission_id FROM patients p JOIN external_identifiers e ON e.local_id = p.id
      WHERE e.resource_type = 'Patient' AND e.system = ${system} AND e.created_by_job_id IN (SELECT id FROM fhir_jobs WHERE kind = 'pull')`;
    eq(seedMissions.map((r: any) => r.mission_id), pullMissions[0] ? [pullMissions[0].id] : [null], "pulled patients' mission after the second pull");
    const sent = await s`SELECT mission_id FROM patients WHERE id IN (${a.id}, ${b.id}) ORDER BY id`;
    eq(sent.map((r: any) => r.mission_id), sentMissionsBefore, "the sent patients' mission after the second pull");
  });
});

let editedConditionId = "";
let editedTitle = "";
await step("edit a sent problem in OpenEMR and here, send: \"changed in OpenEMR\", not overwritten", async () => {
  const a = need(made.a, "patients");
  const uuid = need(external[a.id], "patient A in OpenEMR");
  const problem = a.problems[0];
  const conditions = await fhirEntries(`Condition?patient=${uuid}`);
  const cond = conditions.find((c) => (c.code?.text ?? c.code?.coding?.[0]?.display) === problem.text);
  expect(cond, "the sent problem is in OpenEMR under its title");
  editedConditionId = cond.id;
  editedTitle = `${problem.text} (edited in OpenEMR)`;
  const before = cond.meta?.lastUpdated;
  await Bun.sleep(1100); // lastUpdated has one-second resolution
  const put = await oe("PUT", `${FHIR}/Condition/${cond.id}`, { ...cond, code: { text: editedTitle } });
  expect(put.status === 200 || put.status === 201, `OpenEMR PUT Condition answered ${put.status}`);
  const reread = (await oe("GET", `${FHIR}/Condition/${cond.id}`)).json;
  eq(reread?.code?.text ?? reread?.code?.coding?.[0]?.display, editedTitle, "OpenEMR has the new title");
  expect(reread?.meta?.lastUpdated && reread.meta.lastUpdated !== before, "OpenEMR's lastUpdated moved");
  // Firstline sends an item again only when it changed here too.
  await appRoutes(async () => {
    const patch = await call("PATCH", `/api/patient/${a.id}/list-items/${problem.id}`, { body: { text: `${problem.text} (edited in Firstline)` } });
    eq(patch.status, 200, "local edit");
  });
  const job = await send([a.id]);
  const it = items(job, a.id).find((i) => i.localId === problem.id);
  console.log(`      outcomes ${JSON.stringify(tally(items(job)))}`);
  eq(it?.outcome, "changed_there", "outcome of the edited problem");
  expect(/changed in OpenEMR/i.test(it?.reason ?? ""), `reason: ${it?.reason}`);
  const after = (await oe("GET", `${FHIR}/Condition/${cond.id}`)).json;
  eq(after?.code?.text ?? after?.code?.coding?.[0]?.display, editedTitle, "OpenEMR's edit is kept");
});

await step("a failing send: OpenEMR refuses one patient, one isn't ready; the job finishes", async () => {
  const bad = need(made.refused, "the refused patient");
  const nr = need(made.notReady, "the not-ready patient");
  const job = await send([bad.id, nr.id]);
  const sent = job.report.send as Array<{ patientId: string; ready: boolean; reasons: string[]; externalId: string | null; items: Item[] }>;
  const r = sent.find((p) => p.patientId === bad.id);
  const n = sent.find((p) => p.patientId === nr.id);
  const patientItem = r?.items.find((i) => i.kind === "patient");
  console.log(`      refused: ${patientItem?.outcome} "${patientItem?.reason ?? ""}"; not ready: "${(n?.reasons ?? []).join("; ")}"`);
  eq(patientItem?.outcome, "refused", "OpenEMR refused the patient");
  expect(!r?.externalId, "no OpenEMR id for the refused patient");
  expect((r?.items ?? []).filter((i) => i.kind !== "patient").every((i) => i.outcome !== "created"), "nothing of the refused patient created");
  eq(n?.ready, false, "the one-letter last name isn't ready");
  eq((await fhirEntries(`Patient?family=${encodeURIComponent(bad.last)}`)).length, 0, "the refused patient isn't in OpenEMR");
});

await step("revoke the send sign-in in OpenEMR, send: the job stops with \"Sign in to OpenEMR again\"", async () => {
  const a = need(made.a, "patients");
  need(sendClientId, "a connection");
  const id = sqlString(sendClientId);
  oeDb(`UPDATE api_refresh_token SET revoked = 1 WHERE client_id = ${id}`);
  oeDb(`UPDATE api_token SET revoked = 1 WHERE client_id = ${id}`);
  const [[left]] = oeDb(`SELECT count(*) FROM api_refresh_token WHERE client_id = ${id} AND revoked = 0`);
  eq(left, "0", "refresh tokens left active");
  // Change something so the send has work to do.
  await appRoutes(async () => {
    const patch = await call("PATCH", `/api/patient/${a.id}/list-items/${a.problems[1].id}`, { body: { text: `${a.problems[1].text} (second edit)` } });
    eq(patch.status, 200, "local edit");
  });
  const job = await send([a.id], ["failed", "done"]);
  eq([job.status, job.error], ["failed", "Sign in to OpenEMR again"], "job status and message");
  const view = (await call("GET", CONN)).json.connection;
  console.log(`      connection says: "${view.lastError ?? ""}"`);
  expect(/sign in/i.test(view.lastError ?? ""), "the connection says to sign in again");
  const test = await call("POST", `${CONN}/test`, { body: { what: "send" } });
  expect(test.json?.ok === false && /sign in/i.test(test.json?.message ?? ""), `send test after the revoke: ${test.json?.message}`);
});

await step("server log: no made-up patient name while connecting, pulling and sending", async () => {
  if (!SERVER_LOG) {
    console.log("      (skipped: E2E_SERVER_LOG not set)");
    return;
  }
  await Bun.sleep(500);
  const buf = readFileSync(SERVER_LOG);
  const names = [
    ...Object.values(made).filter((m): m is Made => !!m).flatMap((m) => [`${m.first} ${m.last}`, m.last.length > 2 ? m.last : "", m.last.split(" ").slice(1).join(" ")]),
    ...seedNames,
  ].filter((n) => n.length >= 4);
  const mask = (line: string) => names.reduce((l, n) => l.split(n).join("<name>"), line);
  const scan = (from: number, to: number) => {
    const out: string[] = [];
    for (const line of buf.subarray(from, to).toString("utf8").split("\n")) if (names.some((n) => line.includes(n))) out.push(mask(line).slice(0, 90));
    return out;
  };
  const inPhase3: string[] = [];
  const inAppRoutes: string[] = [];
  let cursor = runStartMark;
  for (const [s, e] of appRouteWindows) {
    inPhase3.push(...scan(cursor, s));
    inAppRoutes.push(...scan(s, e));
    cursor = e;
  }
  inPhase3.push(...scan(cursor, buf.length));
  console.log(`      ${buf.length - runStartMark} bytes, ${names.length} names; hits: Phase 3 routes ${inPhase3.length}, patient create/edit routes ${inAppRoutes.length}`);
  for (const l of [...new Set(inAppRoutes)].slice(0, 6)) console.log(`        (create/edit) ${l}`);
  for (const l of [...new Set(inPhase3)].slice(0, 10)) console.log(`        (phase 3) ${l}`);
  eq(inPhase3.length, 0, "log lines with a patient name outside the patient create/edit routes");
});

await step("clean up: undo this run's pulls (other e2e scripts import the same seed patients)", async () => {
  if (process.env.E2E_KEEP_PULLED === "1") {
    console.log("      (kept: E2E_KEEP_PULLED=1)");
    return;
  }
  const list = await call("GET", `${JOBS}?limit=100`);
  eq(list.status, 200, "list jobs");
  let undone = 0;
  for (const j of list.json.jobs as JobView[]) {
    if (j.kind !== "pull") continue;
    if (j.status === "done") {
      const u = await call("POST", `${JOBS}/${j.id}/undo`);
      expect(u.status === 200 || u.status === 409, `undo pull ${j.id} answered ${u.status} ${u.json?.error ?? ""}`);
      if (u.status === 200) undone++;
      const kept = u.json?.job?.report?.undo?.kept ?? [];
      eq(kept, [], `pull ${j.id}: nothing kept by the undo`);
    } else if (["queued", "running", "awaiting_confirmation"].includes(j.status)) {
      eq((await call("POST", `${JOBS}/${j.id}/cancel`)).status, 200, `cancel pull ${j.id}`);
    }
  }
  console.log(`      undid ${undone} pull(s); the sent patients stay in OpenEMR`);
  await dbCheck("pulled seed patients removed", async (s) => {
    const [n] = await s`SELECT count(*)::int AS n FROM external_identifiers WHERE resource_type = 'Patient' AND system LIKE ${`${system}#identifier:%`}`;
    eq(n.n, 0, "pulled patient record-number links left");
  });
});

// ---------- total ----------

await sql?.close();
if (skippedDbChecks.length) console.log(`\n(database checks skipped, no DATABASE_URL: ${skippedDbChecks.join("; ")})`);
for (const m of Object.values(made)) if (m && external[m.id]) console.log(`(sent patient: last name "${m.last}", OpenEMR id ${external[m.id]})`);
console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-3: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);
