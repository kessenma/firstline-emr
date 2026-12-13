// Imports a file through the admin job routes and measures it: plan and apply time, database
// growth, and an estimate of what a phone downloads for the new patient rows. Scratch stacks
// only; nothing is undone (use a fresh scratch database per run).
//
//   BASE_URL=http://localhost:3425 DATABASE_URL=postgres://… \
//     bun scripts/openemr-test/size/measure-import.ts <file.zip> [--out result.json]
//
// Sign-in as in the e2e scripts (E2E_EMAIL / E2E_PASSWORD, or E2E_TOKEN of an admin).
//
// Phone download (estimate, no PowerSync service involved): the sync rules put `SELECT * FROM
// patients` in the `reference_data` bucket (every signed-in user) and again in `global`
// (admins). The estimate is the JSON text of every column of each new patients row
// (row_to_json), raw and gzip-compressed. PowerSync adds its own per-row envelope (op id, bucket,
// object type and id, checksum) on top. external_identifiers isn't in any bucket;
// patient_list_items syncs in clinical_lists (Phase 5; measured by ../powersync/measure-buckets.ts).

import { SQL } from "bun";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { gzipSync } from "node:zlib";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3425").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL;
const file = process.argv[2];
if (!DATABASE_URL || !file) {
  console.error("usage: DATABASE_URL=… measure-import.ts <file.zip> [--out result.json]");
  process.exit(2);
}
const outAt = process.argv.indexOf("--out");
const sql = new SQL(DATABASE_URL);
const JOBS = `${BASE_URL}/api/admin/data-exchange/jobs`;

let token = process.env.E2E_TOKEN ?? "";
if (!token) {
  const res = await fetch(`${BASE_URL}/api/auth/mobile-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: process.env.E2E_EMAIL ?? "amira@demo.firstline.local",
      password: process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo",
    }),
  });
  token = (await res.json()).authToken;
  if (!token) throw new Error(`mobile login answered ${res.status}`);
}
const auth = { Authorization: `Bearer ${token}` };

async function sizes() {
  const [r] = await sql`
    SELECT
      pg_database_size(current_database())::bigint AS database,
      pg_total_relation_size('patients')::bigint AS patients,
      pg_total_relation_size('patient_list_items')::bigint AS patient_list_items,
      pg_total_relation_size('external_identifiers')::bigint AS external_identifiers,
      (SELECT count(*) FROM patients)::int AS patient_rows,
      (SELECT count(*) FROM patient_list_items)::int AS item_rows,
      (SELECT count(*) FROM external_identifiers)::int AS link_rows`;
  return Object.fromEntries(Object.entries(r as Record<string, unknown>).map(([k, v]) => [k, Number(v)]));
}

async function step(id: string, until: string): Promise<{ job: any; steps: number }> {
  for (let i = 1; i <= 5000; i++) {
    const res = await fetch(`${JOBS}/${id}/step`, { method: "POST", headers: auth });
    const job = (await res.json()).job;
    if (res.status !== 200 || !job) throw new Error(`step answered ${res.status}`);
    if (job.status === until) return { job, steps: i };
    if (["failed", "cancelled", "undone"].includes(job.status)) throw new Error(`job ${job.status}: ${job.error ?? ""}`);
  }
  throw new Error("too many steps");
}

// Warm-up: a dev server compiles each route on its first request, which would count as import
// time. Every call below is refused (no job) and writes nothing.
const NIL = "00000000-0000-4000-8000-000000000000";
await fetch(JOBS, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: "{}" });
await fetch(`${JOBS}/${NIL}/step`, { method: "POST", headers: auth });
await fetch(`${JOBS}/${NIL}/confirm`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: "{}" });

await sql`CHECKPOINT`;
await sql`VACUUM ANALYZE`;
const before = await sizes();
const data = readFileSync(file);

const t0 = performance.now();
const form = new FormData();
form.set("kind", "import_file");
form.set("file", new File([data], basename(file), { type: "application/zip" }));
const created = await fetch(JOBS, { method: "POST", headers: auth, body: form });
const job = (await created.json()).job;
if (created.status !== 201) throw new Error(`create answered ${created.status}`);
const t1 = performance.now();
const planned = await step(job.id, "awaiting_confirmation");
const t2 = performance.now();
const confirmed = await fetch(`${JOBS}/${job.id}/confirm`, {
  method: "POST",
  headers: { ...auth, "Content-Type": "application/json" },
  body: "{}",
});
if (confirmed.status !== 200) throw new Error(`confirm answered ${confirmed.status}`);
const applied = await step(job.id, "done");
const t3 = performance.now();

await sql`CHECKPOINT`;
await sql`VACUUM ANALYZE`;
const after = await sizes();

// The new patients and what a phone would receive for them.
const rows: Array<{ j: string }> = await sql`
  SELECT row_to_json(p)::text AS j FROM patients p
  JOIN external_identifiers e ON e.local_id = p.id AND e.resource_type = 'Patient'
  WHERE e.created_by_job_id = ${job.id} AND e.system NOT LIKE '%#identifier:%'`;
const json = rows.map((r) => r.j);
const rawBytes = json.reduce((n, s) => n + Buffer.byteLength(s), 0);
const gzBytes = gzipSync(Buffer.from(json.join("\n"))).length;

const report = planned.job.report?.byType ?? {};
const result = {
  file: basename(file),
  fileBytes: data.length,
  newPatients: applied.job.report?.byType?.Patient?.new ?? null,
  newByType: Object.fromEntries(Object.entries(applied.job.report?.byType ?? {}).map(([t, r]: [string, any]) => [t, r.new])),
  previewPatients: report.Patient?.new ?? null,
  ms: {
    upload: Math.round(t1 - t0),
    plan: Math.round(t2 - t1),
    apply: Math.round(t3 - t2),
    planPlusApply: Math.round(t3 - t1),
  },
  steps: { plan: planned.steps, apply: applied.steps },
  before,
  after,
  growth: Object.fromEntries(Object.keys(before).map((k) => [k, after[k] - before[k]])),
  phoneEstimate: {
    rows: json.length,
    jsonBytes: rawBytes,
    jsonBytesPerRow: json.length ? Math.round(rawBytes / json.length) : 0,
    gzipBytes: gzBytes,
  },
};
console.log(JSON.stringify(result, null, 2));
if (outAt > 0 && process.argv[outAt + 1]) writeFileSync(process.argv[outAt + 1], JSON.stringify(result, null, 2));
await sql.close();
