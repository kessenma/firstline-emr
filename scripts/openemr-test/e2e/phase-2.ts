// Phase 2 end-to-end check: export one chart and all charts as FHIR, validate them, import the
// OpenEMR 8.6.0 fixture through the admin job routes, re-import it, undo, and check the database
// at every turn. Scratch stacks only (made-up data; the import is undone at the end).
//
//   BASE_URL=http://localhost:3425 DATABASE_URL=postgres://… bun scripts/openemr-test/e2e/phase-2.ts
//
// The server needs object storage (OBJECT_STORAGE_*): export files and uploads live there. When
// the same OBJECT_STORAGE_* variables are set for this script, it also removes the export
// files it made. Sign-in: the mobile login route with the demo admin (E2E_EMAIL, default
// amira@demo.firstline.local; E2E_PASSWORD, default DEMO_PASSWORD or the seed's public default),
// or E2E_TOKEN (a mobile auth token of an admin). E2E_NON_ADMIN_EMAIL (default
// huda@demo.firstline.local, same password) proves the routes refuse a non-admin; set it to ""
// to skip that check. E2E_SKIP_VALIDATE=1 skips the HL7 validator (Docker).
//
// Safe to run again: imports this script left behind (file name phase2-e2e-*) are undone or
// cancelled first. Prints one PASS/FAIL line per step and a total; exits 1 when any step fails.

import { S3Client, SQL } from "bun";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { makeZip } from "../zip";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3425").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is required (the scratch database the server uses).");
  process.exit(2);
}
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const NON_ADMIN = process.env.E2E_NON_ADMIN_EMAIL ?? "huda@demo.firstline.local";
const SKIP_VALIDATE = process.env.E2E_SKIP_VALIDATE === "1";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const FIXTURE_DIR = join(REPO, "apps/web/lib/fhir/__fixtures__/openemr-8.6.0");
const VALIDATE = join(REPO, "scripts/fhir-validate/validate.sh");
const FILE_PREFIX = "phase2-e2e-";

/** What the 8.6.0 fixture holds (its README and manifest; import.db.test.ts FIXTURE_EXPECT). */
const FIXTURE = {
  patients: 10,
  byType: { Condition: 20, AllergyIntolerance: 11, Procedure: 2 } as Record<string, number>,
  byKind: { problem: 20, allergy: 11, surgery: 2 } as Record<string, number>,
  // Phase 4: visits and vitals (2 readings × pulse, temperature, height, weight, blood pressure).
  visits: 2,
  vitals: 10,
  notTaken: { Organization: 1 },
  sentFromFirstline: 2,
};
const FIXTURE_ITEMS = Object.values(FIXTURE.byType).reduce((a, b) => a + b, 0);
/** One link per patient, one per record number, one per item, visit and vital. */
const FIXTURE_LINKS = FIXTURE.patients * 2 + FIXTURE_ITEMS + FIXTURE.visits + FIXTURE.vitals;

const sql = new SQL(DATABASE_URL);
const out = mkdtempSync(join(tmpdir(), "phase2-e2e-"));
let token = process.env.E2E_TOKEN ?? "";
let passed = 0;
let failed = 0;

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

interface Res {
  status: number;
  json: any;
  text: string;
  headers: Headers;
}

async function call(
  method: string,
  path: string,
  opts: { body?: unknown; form?: FormData; auth?: string | null; redirect?: RequestRedirect } = {},
): Promise<Res> {
  const headers: Record<string, string> = {};
  const auth = opts.auth === undefined ? token : opts.auth;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body, redirect: opts.redirect });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text, headers: res.headers };
}

async function login(email: string): Promise<string> {
  const res = await call("POST", "/api/auth/mobile-login", { body: { email, password: PASSWORD }, auth: null });
  expect(res.status === 200 && res.json?.authToken, `mobile login for ${email} answered ${res.status} ${res.json?.error ?? ""}`);
  return res.json.authToken;
}

const JOBS = "/api/admin/data-exchange/jobs";

interface JobView {
  id: string;
  kind: string;
  status: string;
  counts: Record<string, number>;
  report: any;
  fileName: string | null;
  error: string | null;
  needsStep: boolean;
}

/** Steps a job until it reaches one of `until` (or fails), the way the admin screen does. */
async function stepUntil(id: string, until: string[], max = 500): Promise<JobView> {
  let job: JobView | null = null;
  for (let i = 0; i < max; i++) {
    const res = await call("POST", `${JOBS}/${id}/step`);
    expect(res.status === 200, `step answered ${res.status} ${res.json?.error ?? ""}`);
    job = res.json.job as JobView;
    if (until.includes(job.status)) return job;
    if (["failed", "cancelled", "undone"].includes(job.status)) {
      throw new Check(`job ended as ${job.status}${job.error ? ` (${job.error})` : ""}`);
    }
    const retry = Number(res.headers.get("Retry-After") ?? 0);
    if (retry > 0) await Bun.sleep(Math.min(retry, 5) * 1000);
  }
  throw new Check(`job still ${job?.status} after ${max} steps`);
}

async function uploadImport(name: string, zip: Buffer, missionId: string | null): Promise<JobView> {
  const form = new FormData();
  form.set("kind", "import_file");
  form.set("file", new File([zip], name, { type: "application/zip" }));
  if (missionId) form.set("missionId", missionId);
  const res = await call("POST", JOBS, { form });
  expect(res.status === 201, `create import job answered ${res.status} ${res.json?.error ?? ""}`);
  return res.json.job as JobView;
}

function fixtureZip(): Buffer {
  const files = readdirSync(FIXTURE_DIR)
    .filter((n) => n.endsWith(".ndjson") || n === "manifest.json")
    .sort()
    .map((name) => ({ name, data: readFileSync(join(FIXTURE_DIR, name)) }));
  return makeZip(files);
}

/** Counts and content fingerprints of what an import may touch. */
async function snapshot() {
  const [c] = await sql`
    SELECT
      (SELECT count(*) FROM patients)::int AS patients,
      (SELECT count(*) FROM external_identifiers)::int AS links,
      (SELECT count(*) FROM imported_practitioners)::int AS practitioners,
      (SELECT count(*) FROM notifications)::int AS notifications,
      (SELECT count(*) FROM users)::int AS users,
      (SELECT md5(coalesce(string_agg(row_to_json(p)::text, '|' ORDER BY p.id), '')) FROM patients p) AS patients_md5,
      (SELECT md5(coalesce(string_agg(row_to_json(i)::text, '|' ORDER BY i.id), '')) FROM patient_list_items i) AS items_md5,
      (SELECT md5(coalesce(string_agg(row_to_json(e)::text, '|' ORDER BY e.id), '')) FROM external_identifiers e) AS links_md5`;
  const kinds: Array<{ kind: string; n: number }> = await sql`
    SELECT kind, count(*)::int AS n FROM patient_list_items GROUP BY kind`;
  const byKind: Record<string, number> = {};
  for (const k of ["problem", "allergy", "medication", "surgery", "family_history"]) byKind[k] = 0;
  for (const k of kinds) byKind[k.kind] = k.n;
  return { ...(c as Record<string, any>), byKind };
}
type Snapshot = Awaited<ReturnType<typeof snapshot>>;

function diffKinds(after: Snapshot, before: Snapshot): Record<string, number> {
  const d: Record<string, number> = {};
  for (const k of Object.keys(after.byKind)) {
    const n = after.byKind[k] - (before.byKind[k] ?? 0);
    if (n) d[k] = n;
  }
  return d;
}

function newCount(report: any, type: string): number {
  return report?.byType?.[type]?.new ?? 0;
}

// ---------- steps ----------

let missionId: string | null = null;
let chartPatientId = "";
const exportJobs: string[] = [];
let before: Snapshot;
let afterFirst: Snapshot;
let firstJobId = "";
let secondJobId = "";
const validateFiles: string[] = [];

await step("sign in as the demo admin", async () => {
  if (!token) token = await login(EMAIL);
  const [u] = await sql`
    SELECT u.id FROM users u JOIN admins a ON a.user_id = u.id WHERE u.email = ${EMAIL}`;
  expect(u, `${EMAIL} is not an admin in this database`);
});

await step("admin routes: no token 401, non-admin 403", async () => {
  eq((await call("GET", JOBS, { auth: null })).status, 401, "no token");
  eq((await call("POST", JOBS, { body: { kind: "export_all" }, auth: null })).status, 401, "create without token");
  if (NON_ADMIN) {
    const other = await login(NON_ADMIN);
    eq((await call("GET", JOBS, { auth: other })).status, 403, "non-admin list");
    eq((await call("POST", JOBS, { body: { kind: "export_all" }, auth: other })).status, 403, "non-admin export");
  }
});

await step("leftovers from an earlier run are undone or cancelled", async () => {
  const res = await call("GET", `${JOBS}?limit=100`);
  eq(res.status, 200, "list jobs");
  const mine = (res.json.jobs as JobView[]).filter(
    (j) => j.kind === "import_file" && (j.fileName ?? "").startsWith(FILE_PREFIX),
  );
  // Newest first (the list is newest first), so a re-import is undone before the import it matched.
  for (const j of mine) {
    if (j.status === "done") {
      const u = await call("POST", `${JOBS}/${j.id}/undo`);
      expect(u.status === 200, `undo leftover ${j.id} answered ${u.status}`);
    } else if (["queued", "running", "awaiting_confirmation"].includes(j.status)) {
      const c = await call("POST", `${JOBS}/${j.id}/cancel`);
      expect(c.status === 200, `cancel leftover ${j.id} answered ${c.status}`);
    } else if (j.status === "applying") {
      await stepUntil(j.id, ["done"]);
      const u = await call("POST", `${JOBS}/${j.id}/undo`);
      expect(u.status === 200, `undo leftover ${j.id} answered ${u.status}`);
    }
  }
  const [left] = await sql`
    SELECT count(*)::int AS n FROM external_identifiers e JOIN fhir_jobs j ON j.id = e.created_by_job_id
    WHERE j.file_name LIKE ${FILE_PREFIX + "%"}`;
  eq(left.n, 0, "links left by earlier runs");
  const [m] = await sql`SELECT id FROM missions ORDER BY created_at, id LIMIT 1`;
  missionId = m?.id ?? null;
});

await step("export one chart: GET /api/patient/{id}/export/fhir is a collection Bundle", async () => {
  const [p] = await sql`
    SELECT p.id FROM patients p JOIN patient_list_items i ON i.patient_id = p.id
    GROUP BY p.id ORDER BY count(*) DESC, p.id LIMIT 1`;
  expect(p, "no patient with list items (seed the database first)");
  chartPatientId = p.id;
  eq((await call("GET", `/api/patient/${chartPatientId}/export/fhir`, { auth: null })).status, 401, "no token");
  const [logBefore] = await sql`SELECT count(*)::int AS n FROM data_exchange_log`;
  const res = await call("GET", `/api/patient/${chartPatientId}/export/fhir`);
  eq(res.status, 200, "status");
  expect((res.headers.get("content-type") ?? "").includes("application/fhir+json"), "content type");
  const bundle = res.json;
  eq([bundle?.resourceType, bundle?.type], ["Bundle", "collection"], "bundle type");
  const types: Record<string, number> = {};
  for (const e of bundle.entry ?? []) types[e.resource.resourceType] = (types[e.resource.resourceType] ?? 0) + 1;
  eq(types.Patient, 1, "one Patient");
  eq(bundle.entry.find((e: any) => e.resource.resourceType === "Patient").resource.id, chartPatientId, "Patient id");
  const kinds: Array<{ kind: string; n: number }> = await sql`
    SELECT kind, count(*)::int AS n FROM patient_list_items WHERE patient_id = ${chartPatientId} GROUP BY kind`;
  const k = Object.fromEntries(kinds.map((r) => [r.kind, r.n]));
  eq(types.AllergyIntolerance ?? 0, k.allergy ?? 0, "AllergyIntolerance entries = allergy rows");
  eq(types.Procedure ?? 0, k.surgery ?? 0, "Procedure entries = surgery rows");
  eq(types.FamilyMemberHistory ?? 0, k.family_history ?? 0, "FamilyMemberHistory entries = family history rows");
  expect((types.Condition ?? 0) >= (k.problem ?? 0), "Condition entries cover the problem rows");
  expect((types.MedicationRequest ?? 0) >= (k.medication ?? 0), "MedicationRequest entries cover the medicine rows");
  expect(!/telegram/i.test(res.text), "nothing Telegram-related in the Bundle");
  const [logAfter] = await sql`SELECT count(*)::int AS n FROM data_exchange_log`;
  eq(logAfter.n - logBefore.n, 1, "data_exchange_log rows written");
  const file = join(out, "chart-bundle.json");
  writeFileSync(file, res.text);
  validateFiles.push(file);
});

// The same expectations as apps/web/lib/fhir/export/scripts/run-export-all.ts.
async function expectedExportLines(): Promise<Record<string, number>> {
  const [row] = await sql`
    SELECT
      1 AS "Organization",
      (SELECT count(*) FROM missions)::int AS "Location",
      (SELECT count(*) FROM users WHERE authorized = true)::int AS "Practitioner",
      (SELECT count(*) FROM patients)::int AS "Patient",
      ((SELECT count(*) FROM patient_list_items WHERE kind = 'problem')
        + (SELECT count(*) FROM patients WHERE coalesce(trim(diagnosis), '') <> ''
             OR coalesce(trim(regexp_replace(icd10, '[,;\\n]', '', 'g')), '') <> '')
        + (SELECT count(*) FROM patients WHERE coalesce(trim(chief_complaint), '') <> ''))::int AS "Condition",
      (SELECT count(*) FROM patient_list_items WHERE kind = 'allergy')::int AS "AllergyIntolerance",
      ((SELECT count(*) FROM patient_list_items WHERE kind = 'medication')
        + (SELECT coalesce(sum(json_array_length(medications)), 0) FROM med_orders)
        -- an order's item rows (Phase 4); an order without rows yet exports its JSON lines
        + (SELECT coalesce(sum(CASE WHEN EXISTS (SELECT 1 FROM rx_order_items i WHERE i.rx_order_id = r.id)
             THEN (SELECT count(*) FROM rx_order_items i WHERE i.rx_order_id = r.id)
             ELSE json_array_length(r.prescriptions) END), 0) FROM rx_orders r))::int AS "MedicationRequest",
      (SELECT count(*) FROM patient_list_items WHERE kind = 'surgery')::int AS "Procedure",
      (SELECT count(*) FROM patient_list_items WHERE kind = 'family_history')::int AS "FamilyMemberHistory",
      (SELECT count(*) FROM patient_encounters)::int AS "Encounter",
      ((SELECT coalesce(sum((coalesce(trim(smoke_count), '') <> '')::int + (coalesce(trim(drink_count), '') <> '')::int
        + (coalesce(trim(other_drugs), '') <> '')::int), 0) FROM patients)
        + (SELECT count(*) FROM patient_observations)
        -- one BMI per visit (not removed) with a height and a weight it can convert
        + (SELECT count(*) FROM patient_encounters e WHERE e.status <> 'entered_in_error'
             AND EXISTS (SELECT 1 FROM patient_observations o WHERE o.encounter_id = e.id
               AND o.code = '8302-2' AND o.status <> 'entered_in_error' AND o.value_num > 0
               AND o.unit IN ('cm', 'm', '[in_i]'))
             AND EXISTS (SELECT 1 FROM patient_observations o WHERE o.encounter_id = e.id
               AND o.code = '29463-7' AND o.status <> 'entered_in_error' AND o.value_num > 0
               AND o.unit IN ('kg', 'g', '[lb_av]'))))::int AS "Observation",
      (SELECT count(*) FROM notes WHERE draft = false)::int AS "DocumentReference",
      (SELECT count(DISTINCT patient_id) FROM patient_care_team WHERE removed_at IS NULL)::int AS "CareTeam"`;
  return Object.fromEntries(Object.entries(row as Record<string, number>).filter(([, n]) => Number(n) > 0));
}

await step("export all: job steps to done; one file per type, lines = database rows", async () => {
  const created = await call("POST", JOBS, { body: { kind: "export_all" } });
  eq(created.status, 201, "create status");
  const id = created.json.job.id as string;
  exportJobs.push(id);
  eq((await call("GET", `${JOBS}/${id}/files/Patient`)).status, 409, "download before done");
  const job = await stepUntil(id, ["done"]);
  const files = (job.report?.files ?? []) as Array<{ resourceType: string; lines: number }>;
  const expected = await expectedExportLines();
  eq(files.map((f) => f.resourceType).sort(), Object.keys(expected).sort(), "file types");
  const dir = join(out, "export-all");
  mkdirSync(dir, { recursive: true });
  for (const f of files) {
    const link = await call("GET", `${JOBS}/${id}/files/${f.resourceType}`, { redirect: "manual" });
    eq(link.status, 302, `${f.resourceType} download status`);
    const location = link.headers.get("location");
    expect(location, `${f.resourceType}: no Location`);
    const res = await fetch(location);
    eq(res.status, 200, `${f.resourceType} signed link status`);
    const text = await res.text();
    const lines = text.split("\n").filter(Boolean);
    eq(lines.length, f.lines, `${f.resourceType} lines vs report`);
    eq(lines.length, Number(expected[f.resourceType]), `${f.resourceType} lines vs database`);
    const parsed = lines.map((l) => JSON.parse(l));
    expect(parsed.every((r) => r.resourceType === f.resourceType), `${f.resourceType}: wrong resourceType in file`);
    eq(new Set(parsed.map((r) => r.id)).size, lines.length, `${f.resourceType} unique ids`);
    expect(!/telegram/i.test(text), `${f.resourceType}: Telegram-related text`);
    const file = join(dir, `${f.resourceType}.ndjson`);
    writeFileSync(file, text);
    validateFiles.push(file);
  }
  eq((await call("GET", `${JOBS}/${id}/files/Nonsense`)).status, 404, "unknown type");
});

await step("exports validate with the HL7 validator (0 errors)", async () => {
  if (SKIP_VALIDATE) {
    console.log("      (skipped: E2E_SKIP_VALIDATE=1)");
    return;
  }
  expect(validateFiles.length > 1, "nothing to validate (export steps failed)");
  const r = spawnSync("bash", [VALIDATE, ...validateFiles], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const lines = `${r.stdout}`.trim().split("\n");
  const summary = lines[lines.length - 1] ?? "";
  console.log(`      ${summary}`);
  if (r.status !== 0) {
    for (const l of lines.slice(0, -1).slice(0, 10)) console.log(`      ${l}`);
    if (r.stderr) console.log(`      ${r.stderr.trim().split("\n").slice(-3).join("\n      ")}`);
  }
  eq(r.status, 0, "validate.sh exit code");
});

await step("import the OpenEMR fixture: preview counts, nothing written yet", async () => {
  before = await snapshot();
  const job = await uploadImport(`${FILE_PREFIX}openemr-8.6.0.zip`, fixtureZip(), missionId);
  firstJobId = job.id;
  eq(job.status, "queued", "new job status");
  const planned = await stepUntil(firstJobId, ["awaiting_confirmation"]);
  const r = planned.report;
  eq(
    { new: r.byType.Patient.new, matched: r.byType.Patient.matched, dup: r.byType.Patient.possibleDuplicate },
    { new: FIXTURE.patients, matched: 0, dup: 0 },
    "Patient preview",
  );
  for (const [type, n] of Object.entries(FIXTURE.byType)) eq(newCount(r, type), n, `${type} preview new`);
  eq(r.notTaken, FIXTURE.notTaken, "not taken");
  eq(
    r.byType.DocumentReference?.skipped?.find((s: any) => s.code === "sent_from_firstline")?.count,
    FIXTURE.sentFromFirstline,
    "documents Firstline sent are skipped",
  );
  const failures = Object.entries(r.byType).filter(([, t]: [string, any]) => t.failed.length);
  eq(failures.map(([t]) => t), [], "types with failures");
  const now = await snapshot();
  eq(
    [now.patients, now.links, now.byKind, now.notifications],
    [before.patients, before.links, before.byKind, before.notifications],
    "database unchanged by the preview",
  );
  eq((await call("POST", `${JOBS}/${firstJobId}/undo`)).status, 409, "undo before confirm");
});

await step("confirm and apply: patients, list items by kind, external_identifiers", async () => {
  const c = await call("POST", `${JOBS}/${firstJobId}/confirm`, { body: {} });
  eq(c.status, 200, "confirm status");
  eq(c.json.job.status, "applying", "status after confirm");
  const done = await stepUntil(firstJobId, ["done"]);
  eq(newCount(done.report, "Patient"), FIXTURE.patients, "report Patient new");
  afterFirst = await snapshot();
  eq(afterFirst.patients - before.patients, FIXTURE.patients, "new patients");
  eq(diffKinds(afterFirst, before), FIXTURE.byKind, "new list items by kind");
  eq(afterFirst.links - before.links, FIXTURE_LINKS, "new external_identifiers");
  eq(afterFirst.practitioners, before.practitioners, "imported_practitioners (the fixture has none)");
  eq(afterFirst.users, before.users, "nobody added as a user");
  const [links] = await sql`
    SELECT count(*)::int AS n FROM external_identifiers WHERE created_by_job_id = ${firstJobId}`;
  eq(links.n, FIXTURE_LINKS, "links carry the job id");
  const imported: Array<{ id: string; mission_id: string | null; mrn: number | null }> = await sql`
    SELECT p.id, p.mission_id, p.mrn FROM patients p
    JOIN external_identifiers e ON e.local_id = p.id AND e.resource_type = 'Patient'
    WHERE e.created_by_job_id = ${firstJobId} AND e.system NOT LIKE '%#identifier:%'`;
  eq(imported.length, FIXTURE.patients, "patients linked to the job");
  expect(imported.every((p) => p.mission_id === missionId), "patients land in the chosen mission");
  expect(imported.every((p) => p.mrn !== null), "patients get a record number");
  const [src] = await sql`
    SELECT count(*) FILTER (WHERE source <> 'import')::int AS other FROM patient_list_items
    WHERE patient_id IN ${sql(imported.map((p) => p.id))}`;
  eq(src.other, 0, "imported rows not marked source=import");
  eq(newCount(done.report, "Encounter"), FIXTURE.visits, "report Encounter new");
  eq(newCount(done.report, "Observation"), FIXTURE.vitals, "report Observation new");
  const [visits] = await sql`
    SELECT
      (SELECT count(*)::int FROM patient_encounters WHERE patient_id IN ${sql(imported.map((p) => p.id))}) AS visits,
      (SELECT count(*)::int FROM patient_observations WHERE patient_id IN ${sql(imported.map((p) => p.id))}) AS vitals,
      (SELECT count(*)::int FROM patient_observations WHERE patient_id IN ${sql(imported.map((p) => p.id))}
         AND encounter_id IS NOT NULL) AS in_visit`;
  eq(visits, { visits: FIXTURE.visits, vitals: FIXTURE.vitals, in_visit: FIXTURE.vitals }, "visits and vitals");
});

await step("import sends one summary notification and none per patient", async () => {
  eq(afterFirst.notifications - before.notifications, 1, "new notifications rows");
  const rows: Array<{ type: string; patient_id: string | null }> = await sql`
    SELECT type, patient_id FROM notifications WHERE source_id = ${firstJobId}`;
  eq(rows.map((r) => [r.type, r.patient_id]), [["system_notification", null]], "the summary row");
  const [perPatient] = await sql`
    SELECT count(*)::int AS n FROM notifications n
    JOIN external_identifiers e ON e.local_id = n.patient_id AND e.resource_type = 'Patient'
    WHERE e.created_by_job_id = ${firstJobId}`;
  eq(perPatient.n, 0, "notifications about imported patients");
});

await step("re-import the same file: everything matched, nothing new", async () => {
  const job = await uploadImport(`${FILE_PREFIX}openemr-8.6.0-again.zip`, fixtureZip(), missionId);
  secondJobId = job.id;
  const planned = await stepUntil(secondJobId, ["awaiting_confirmation"]);
  eq(
    { new: planned.report.byType.Patient.new, matched: planned.report.byType.Patient.matched },
    { new: 0, matched: FIXTURE.patients },
    "Patient preview",
  );
  for (const type of Object.keys(FIXTURE.byType)) eq(newCount(planned.report, type), 0, `${type} preview new`);
  eq((await call("POST", `${JOBS}/${secondJobId}/confirm`, { body: {} })).status, 200, "confirm status");
  const done = await stepUntil(secondJobId, ["done"]);
  eq(done.counts.new ?? 0, 0, "counts.new");
  const now = await snapshot();
  eq(
    [now.patients, now.byKind, now.links, now.patients_md5, now.items_md5],
    [afterFirst.patients, afterFirst.byKind, afterFirst.links, afterFirst.patients_md5, afterFirst.items_md5],
    "database after re-import",
  );
  // An import that adds nothing sends no notification; the admin who ran it sees the report.
  eq(now.notifications - afterFirst.notifications, 0, "no notification for a re-import that added nothing");
});

await step("undo both imports: database back to before", async () => {
  const u2 = await call("POST", `${JOBS}/${secondJobId}/undo`);
  eq(u2.status, 200, "undo re-import status");
  eq(u2.json.job.status, "undone", "re-import status after undo");
  const u1 = await call("POST", `${JOBS}/${firstJobId}/undo`);
  eq(u1.status, 200, "undo import status");
  const undo = u1.json.job.report?.undo;
  eq(undo?.removed?.Patient, FIXTURE.patients, "removed patients");
  const removedItems = Object.entries(undo?.removed ?? {})
    .filter(([t]) => !["Patient", "Practitioner", "Encounter", "Observation"].includes(t))
    .reduce((n, [, v]) => n + Number(v), 0);
  eq(removedItems, FIXTURE_ITEMS, "removed list items");
  eq([undo?.removed?.Encounter, undo?.removed?.Observation], [FIXTURE.visits, FIXTURE.vitals], "removed visits, vitals");
  eq(undo?.kept, [], "kept");
  const now = await snapshot();
  eq(
    {
      patients: now.patients,
      byKind: now.byKind,
      links: now.links,
      practitioners: now.practitioners,
      patients_md5: now.patients_md5,
      items_md5: now.items_md5,
      links_md5: now.links_md5,
    },
    {
      patients: before.patients,
      byKind: before.byKind,
      links: before.links,
      practitioners: before.practitioners,
      patients_md5: before.patients_md5,
      items_md5: before.items_md5,
      links_md5: before.links_md5,
    },
    "database vs before the import",
  );
  eq((await call("POST", `${JOBS}/${firstJobId}/undo`)).status, 409, "second undo");
});

// ---------- cleanup + total ----------

try {
  const { OBJECT_STORAGE_ENDPOINT: endpoint, OBJECT_STORAGE_KEY: key, OBJECT_STORAGE_SECRET: secret } = process.env;
  const bucket = process.env.OBJECT_STORAGE_BUCKET;
  if (exportJobs.length && endpoint && key && secret && bucket) {
    const s3 = new S3Client({
      endpoint,
      accessKeyId: key,
      secretAccessKey: secret,
      bucket,
      region: process.env.OBJECT_STORAGE_REGION ?? "us-east-1",
    });
    let removed = 0;
    for (const id of exportJobs) {
      const rows: Array<{ report: any }> = await sql`SELECT report FROM fhir_jobs WHERE id = ${id}`;
      for (const f of rows[0]?.report?.files ?? []) {
        if (f.key) {
          await s3.delete(f.key);
          removed++;
        }
      }
    }
    console.log(`(removed ${removed} export file(s) from the bucket)`);
  }
} catch (err) {
  console.log(`(cleanup failed: ${err instanceof Error ? err.name : "error"})`);
}
rmSync(out, { recursive: true, force: true });
await sql.close();

console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-2: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);
