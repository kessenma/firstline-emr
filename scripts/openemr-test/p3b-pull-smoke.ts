// P3-B smoke check: pull from the shared test OpenEMR into a scratch Firstline database through the
// job runner, apply, and compare the seed patients' rows with an import of the Phase 0 fixture
// (apps/web/lib/fhir/__fixtures__/openemr-8.6.0/) on a second scratch database; then pull again and
// check nothing new is added (phase 3 → P3-B "Done when"). Made-up data only. Prints counts, never
// patient content.
//
//   cd apps/web && FHIR_CONNECTION_KEY=<32+ random chars> OBJECT_STORAGE_…=<scratch bucket> \
//     DATABASE_URL=postgres://…/<scratch> REF_DATABASE_URL=postgres://…/<second scratch> \
//     bun ../../scripts/openemr-test/p3b-pull-smoke.ts [--keep]
//
// Needs `bun scripts/openemr-test/register-clients.ts` first: the pull client in .state/ becomes the
// connection row (its key encrypted under FHIR_CONNECTION_KEY). The shared OpenEMR also holds
// patients other workers create (last names starting "Zz"): only the seed patients (public ids
// FLT-0001…FLT-0010) are compared; the others are counted and reported as extras.
// The script removes what it created (rows, jobs, stored files) unless --keep. Exits 1 on failure.

import { SQL } from "bun";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readState, FHIR } from "./lib";

type Clients = { backend: { client_id: string; kid: string; private_jwk: JsonWebKey } };
type Row = { flt: string; kind: string; text: string; code: string | null; code_system: string | null; status: string; start_date: string | null; dose_text: string | null };
type PatientRow = { flt: string; first_name: string | null; last_name: string | null; dob: string | null; gender: string | null };
type Snapshot = {
  seedPatients: number;
  seedPatientRows: string[];
  seedItems: Record<string, number>;
  seedItemRows: string[];
  extraPatients: number;
  extraItems: Record<string, number>;
};

const FIXTURE_DIR = new URL("../../apps/web/lib/fhir/__fixtures__/openemr-8.6.0/", import.meta.url).pathname;
const SEED_PREFIX = "FLT-";
const keep = process.argv.includes("--keep");
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
}

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is required (see the header of this script)`);
  return v;
}

/** Seed and extra patients' rows that came from `system` (counts + comparable tuples, in memory only). */
async function snapshot(sql: SQL, system: string): Promise<Snapshot> {
  const idSystem = `${system}#identifier:%`;
  const patients: PatientRow[] = await sql`
    SELECT ext.external_id AS flt, p.first_name, p.last_name, to_char(p.dob AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS dob, p.gender
    FROM external_identifiers ext JOIN patients p ON p.id = ext.local_id
    WHERE ext.resource_type = 'Patient' AND ext.system LIKE ${idSystem} AND ext.external_id LIKE ${SEED_PREFIX + "%"}`;
  const items: Row[] = await sql`
    SELECT ext.external_id AS flt, li.kind::text AS kind, li.text, li.code, li.code_system, li.status::text AS status,
           li.start_date::text AS start_date, li.dose_text
    FROM patient_list_items li
    JOIN external_identifiers ext ON ext.local_id = li.patient_id
      AND ext.resource_type = 'Patient' AND ext.system LIKE ${idSystem} AND ext.external_id LIKE ${SEED_PREFIX + "%"}
    WHERE li.source = 'import'`;
  const extra: Array<{ kind: string | null; n: number }> = await sql`
    SELECT li.kind::text AS kind, count(li.id)::int AS n
    FROM external_identifiers ext
    LEFT JOIN patient_list_items li ON li.patient_id = ext.local_id AND li.source = 'import'
    WHERE ext.resource_type = 'Patient' AND ext.system = ${system}
      AND ext.local_id NOT IN (
        SELECT local_id FROM external_identifiers
        WHERE resource_type = 'Patient' AND system LIKE ${idSystem} AND external_id LIKE ${SEED_PREFIX + "%"})
    GROUP BY li.kind`;
  const [extraPatients] = await sql`
    SELECT count(DISTINCT ext.local_id)::int AS n FROM external_identifiers ext
    WHERE ext.resource_type = 'Patient' AND ext.system = ${system}
      AND ext.local_id NOT IN (
        SELECT local_id FROM external_identifiers
        WHERE resource_type = 'Patient' AND system LIKE ${idSystem} AND external_id LIKE ${SEED_PREFIX + "%"})`;
  const seedItems: Record<string, number> = {};
  for (const r of items) seedItems[r.kind] = (seedItems[r.kind] ?? 0) + 1;
  const extraItems: Record<string, number> = {};
  for (const r of extra) if (r.kind) extraItems[r.kind] = r.n;
  return {
    seedPatients: patients.length,
    seedPatientRows: patients.map((p) => JSON.stringify([p.flt, p.first_name, p.last_name, p.dob, p.gender])).sort(),
    seedItems,
    seedItemRows: items
      .map((r) => JSON.stringify([r.flt, r.kind, r.text, r.code, r.code_system, r.status, r.start_date, r.dose_text]))
      .sort(),
    extraPatients: extraPatients?.n ?? 0,
    extraItems,
  };
}

/** Rows in one multiset and not the other (counts only leave this function). */
function diff(a: string[], b: string[]): { onlyA: number; onlyB: number; onlyAKinds: Record<string, number> } {
  const count = new Map<string, number>();
  for (const x of a) count.set(x, (count.get(x) ?? 0) + 1);
  let onlyB = 0;
  for (const x of b) {
    const n = count.get(x) ?? 0;
    if (n > 0) count.set(x, n - 1);
    else onlyB++;
  }
  let onlyA = 0;
  const onlyAKinds: Record<string, number> = {};
  for (const [x, n] of count) {
    if (n <= 0) continue;
    onlyA += n;
    const kind = String((JSON.parse(x) as unknown[])[1] ?? "?");
    onlyAKinds[kind] = (onlyAKinds[kind] ?? 0) + n;
  }
  return { onlyA, onlyB, onlyAKinds };
}

// ── The reference import (child process: the app's db reads DATABASE_URL once) ──

async function referenceChild(): Promise<void> {
  const { db } = await import("../../apps/web/db");
  const runner = await import("../../apps/web/lib/fhir/jobs/runner");
  const steps = await import("../../apps/web/lib/fhir/import/steps");
  const { folderImportStore } = await import("../../apps/web/lib/fhir/import/store");
  const { makeZip } = await import("../../apps/web/lib/fhir/import/testSupport");
  const { undoImportJob } = await import("../../apps/web/lib/fhir/import/undo");
  const sql = new SQL(need("DATABASE_URL"));
  const dir = mkdtempSync(join(tmpdir(), "p3b-ref-"));
  const out: Record<string, unknown> = {};
  try {
    const files = readdirSync(FIXTURE_DIR)
      .filter((n) => n.endsWith(".ndjson"))
      .map((name) => ({ name, data: readFileSync(join(FIXTURE_DIR, name)) }));
    const jobId = crypto.randomUUID();
    const key = `ref/${jobId}/upload.zip`;
    const store = folderImportStore(dir);
    const zipPath = join(dir, "fixture.zip");
    writeFileSync(zipPath, makeZip(files));
    await store.upload(key, zipPath, "application/zip");
    await sql`INSERT INTO fhir_jobs (id, kind, file_key, file_name, options) VALUES (${jobId}, 'import_file', ${key}, 'openemr-8.6.0.zip', ${{ missionId: null }})`;
    const deps = {
      db: db as never,
      serverUrl: "https://firstline.test.example",
      steps: {
        exportAll: async () => {
          throw new Error("not used");
        },
        importPlan: (job: never, ctx: never) => steps.runImportPlan(db as never, job, ctx, store),
        importApply: (job: never, ctx: never) => steps.runImportApply(db as never, job, ctx, store),
      },
    } as never;
    for (let n = 0; n < 50; n++) {
      const r = await runner.stepJob(jobId, deps);
      if (r?.outcome === "failed") throw new Error(`reference import failed: ${r.job.error}`);
      if (r?.job.status === "awaiting_confirmation") await sql`UPDATE fhir_jobs SET status = 'applying' WHERE id = ${jobId}`;
      if (r?.job.status === "done") break;
    }
    const [job] = await sql`SELECT status, cursor FROM fhir_jobs WHERE id = ${jobId}`;
    const [ext] = await sql`SELECT DISTINCT system FROM external_identifiers WHERE created_by_job_id = ${jobId} AND resource_type = 'Patient' AND system NOT LIKE '%#identifier:%'`;
    out.status = job.status;
    out.system = ext?.system ?? null;
    out.snapshot = ext?.system ? await snapshot(sql, ext.system) : null;
    await undoImportJob(db as never, jobId);
    await sql`DELETE FROM external_identifiers WHERE created_by_job_id = ${jobId}`;
    await sql`DELETE FROM data_exchange_log WHERE job_id = ${jobId}`;
    await sql`DELETE FROM fhir_jobs WHERE id = ${jobId}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await sql.close();
  }
  console.log(`REF_RESULT ${JSON.stringify(out)}`);
  process.exit(0);
}

function runReference(): { status: string; system: string | null; snapshot: Snapshot | null } {
  const res = spawnSync(process.execPath, [new URL(import.meta.url).pathname, "--ref-child"], {
    env: { ...process.env, DATABASE_URL: need("REF_DATABASE_URL") },
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const line = (res.stdout ?? "").split("\n").find((l) => l.startsWith("REF_RESULT "));
  if (!line) {
    // Error names only; the child prints no patient content.
    throw new Error(`reference import didn't finish (exit ${res.status}): ${(res.stderr ?? "").split("\n").filter((l) => /error/i.test(l)).slice(0, 3).join(" | ")}`);
  }
  return JSON.parse(line.slice("REF_RESULT ".length));
}

// ── The pull ──

async function main(): Promise<void> {
  need("FHIR_CONNECTION_KEY");
  need("REF_DATABASE_URL");
  for (const n of ["OBJECT_STORAGE_ENDPOINT", "OBJECT_STORAGE_BUCKET"]) need(n);
  const clients = readState<Clients>("clients");
  if (!clients?.backend) throw new Error("No .state/clients.json: run bun scripts/openemr-test/register-clients.ts first");

  const sql = new SQL(need("DATABASE_URL"));
  const { db } = await import("../../apps/web/db");
  const { encryptSecret } = await import("../../apps/web/lib/fhir/secrets");
  const runner = await import("../../apps/web/lib/fhir/jobs/runner");
  const { defaultSteps } = await import("../../apps/web/lib/fhir/jobs/stepModules");
  const { undoImportJob } = await import("../../apps/web/lib/fhir/import/undo");
  const { storageService } = await import("../../apps/web/lib/storage");
  const pull = await import("../../apps/web/lib/fhir/pull");
  const { connectionSystem } = await import("../../apps/web/lib/fhir/send/step");

  // A connection left by an earlier run of this script (same pull client) is cleaned up first.
  const jobIds: string[] = [];
  const prefixes: string[] = [];
  async function cleanUp(connectionId: string | null) {
    const ids: Array<{ id: string; file_key: string | null }> = connectionId
      ? await sql`SELECT id, file_key FROM fhir_jobs WHERE kind = 'pull' AND connection_id = ${connectionId}`
      : [];
    for (const j of ids) {
      await undoImportJob(db as never, j.id).catch(() => undefined);
      prefixes.push(pull.pullPrefix(j.id));
    }
    const all = [...new Set([...jobIds, ...ids.map((j) => j.id)])];
    if (all.length) {
      await sql`DELETE FROM external_identifiers WHERE created_by_job_id IN ${sql(all)}`;
      await sql`DELETE FROM data_exchange_log WHERE job_id IN ${sql(all)}`;
      await sql`DELETE FROM fhir_jobs WHERE id IN ${sql(all)}`;
    }
    for (const p of new Set(prefixes)) await storageService.deleteByPrefix(p).catch(() => 0);
    if (connectionId) await sql`DELETE FROM fhir_connections WHERE id = ${connectionId}`;
  }
  const [existing] = await sql`SELECT id, pull_client_id FROM fhir_connections LIMIT 1`;
  if (existing) {
    if (existing.pull_client_id !== clients.backend.client_id) {
      throw new Error("This database has a connection this script didn't make; use a scratch database");
    }
    await cleanUp(existing.id);
    console.log("removed what an earlier run left");
  }

  const [admin] = await sql`SELECT id, first_name, last_name FROM users WHERE email = 'amira@demo.firstline.local'`;
  if (!admin) throw new Error("No demo admin: run bun scripts/seed-demo.ts on the scratch database");
  const actor = { userId: admin.id as string, name: `${admin.first_name} ${admin.last_name}`.trim() };
  const [conn] = await sql`
    INSERT INTO fhir_connections (base_url, pull_client_id, pull_key_id, pull_private_key_enc, created_by_id)
    VALUES (${FHIR}, ${clients.backend.client_id}, ${clients.backend.kid}, ${encryptSecret(JSON.stringify(clients.backend.private_jwk))}, ${admin.id})
    RETURNING id, base_url`;
  const system = connectionSystem({ baseUrl: conn.base_url });

  const deps = {
    db: db as never,
    steps: { ...defaultSteps, pull: pull.pullStep },
    serverUrl: "https://firstline.test.example",
    onTransition: async (job: never, t: { to: string }) => {
      if (t.to === "done") await pull.recordPullDone(job);
    },
  };
  async function stepUntil(jobId: string, statuses: string[], what: string) {
    const started = Date.now();
    for (let n = 0; n < 500; n++) {
      const r = await runner.stepJob(jobId, deps as never);
      if (!r) throw new Error(`${what}: job vanished`);
      if (r.outcome === "failed") throw new Error(`${what}: job failed: ${r.job.error}`);
      if (statuses.includes(r.job.status)) {
        console.log(`     ${what}: ${r.job.status} after ${r.job.steps} steps, ${Math.round((Date.now() - started) / 1000)} s`);
        return r.job;
      }
    }
    throw new Error(`${what}: didn't finish in 500 steps`);
  }
  async function confirmAndApply(jobId: string, what: string) {
    // What POST /jobs/{id}/confirm does for a file import (confirmImport accepts import_file only today).
    await sql`UPDATE fhir_jobs SET status = 'applying', options = options || '{"decisions": []}'::jsonb
              WHERE id = ${jobId} AND status = 'awaiting_confirmation'`;
    return stepUntil(jobId, ["done"], `${what} apply`);
  }

  let ok = false;
  try {
    // 1. First pull: everything.
    const first = await pull.createPullJob(actor);
    jobIds.push(first.id);
    prefixes.push(pull.pullPrefix(first.id));
    const [log] = await sql`SELECT action, outcome FROM data_exchange_log WHERE job_id = ${first.id}`;
    check("pull started is logged", log?.action === "pull" && log?.outcome === "started");
    const parked = await stepUntil(first.id, ["awaiting_confirmation", "done"], "first pull");
    check("first pull parks at awaiting_confirmation", parked.status === "awaiting_confirmation");
    const report = parked.report as { byType: Record<string, { new: number; matched: number; possibleDuplicate: number }>; pull?: { files: number; medicineSearches: number } };
    const newBy = Object.fromEntries(Object.entries(report.byType).map(([k, v]) => [k, v.new]));
    console.log(`     preview new: ${JSON.stringify(newBy)}; files ${report.pull?.files}, medicine searches ${report.pull?.medicineSearches}`);
    const waiting = await storageService.listFiles(pull.pullPrefix(first.id));
    check(
      "while waiting, only the import's staged plan is stored",
      waiting.length === 1 && waiting[0].key.endsWith(".plan.ndjson"),
      `${waiting.length} object(s)`,
    );
    await confirmAndApply(first.id, "first pull");
    const [c1] = await sql`SELECT last_pull_at FROM fhir_connections WHERE id = ${conn.id}`;
    const [opts1] = await sql`SELECT options->>'transactionTime' AS tt FROM fhir_jobs WHERE id = ${first.id}`;
    check(
      "last_pull_at = the export's transactionTime",
      !!c1.last_pull_at && new Date(c1.last_pull_at).toISOString() === new Date(opts1.tt).toISOString(),
    );
    const pulled = await snapshot(sql, system);

    // 2. Reference: the fixture file imported on the second scratch database.
    const ref = runReference();
    check("reference import finished", ref.status === "done" && !!ref.snapshot);
    const refSnap = ref.snapshot!;
    console.log(`     seed patients: pulled ${pulled.seedPatients}, fixture ${refSnap.seedPatients}`);
    console.log(`     seed items: pulled ${JSON.stringify(pulled.seedItems)}, fixture ${JSON.stringify(refSnap.seedItems)}`);
    console.log(`     extras (not in the seed, e.g. "Zz" patients of other workers): ${pulled.extraPatients} patients, items ${JSON.stringify(pulled.extraItems)}`);
    check("same seed patients (name, birth date, gender, public id)", diff(pulled.seedPatientRows, refSnap.seedPatientRows).onlyA === 0 && diff(pulled.seedPatientRows, refSnap.seedPatientRows).onlyB === 0 && pulled.seedPatients === 10);
    // The fixture has no medicines (8.6.0 export, V16); the pull reads them per patient.
    const withoutMeds = (rows: string[]) => rows.filter((r) => (JSON.parse(r) as unknown[])[1] !== "medication");
    const d = diff(withoutMeds(pulled.seedItemRows), withoutMeds(refSnap.seedItemRows));
    check("same seed problems, allergies and surgeries as the fixture import", d.onlyA === 0 && d.onlyB === 0, `only in pull ${d.onlyA} ${JSON.stringify(d.onlyAKinds)}, only in fixture ${d.onlyB}`);
    check("medicines read per patient (the seed gives each patient two)", pulled.seedItems.medication === 2 * pulled.seedPatients, `${pulled.seedItems.medication ?? 0}`);
    check("fixture import has no medicines (V16)", !refSnap.seedItems.medication);

    // 3. Second pull: _since = last pull; nothing new for the seed patients.
    const second = await pull.createPullJob(actor);
    jobIds.push(second.id);
    prefixes.push(pull.pullPrefix(second.id));
    const [o2] = await sql`SELECT options->>'since' AS since FROM fhir_jobs WHERE id = ${second.id}`;
    check("second pull sends _since = last pull time", !!o2.since && new Date(o2.since).toISOString() === new Date(c1.last_pull_at).toISOString());
    const p2 = await stepUntil(second.id, ["awaiting_confirmation", "done"], "second pull");
    if (p2.status === "awaiting_confirmation") {
      // Other workers changed their own patients meanwhile: apply, then check the seed is untouched.
      const r2 = p2.report as { byType: Record<string, { new: number }> };
      console.log(`     second pull found changes (other workers): new ${JSON.stringify(Object.fromEntries(Object.entries(r2.byType).map(([k, v]) => [k, v.new])))}`);
      await confirmAndApply(second.id, "second pull");
    } else {
      const notes = (p2.report as { notes?: string[] }).notes ?? [];
      check("second pull: nothing changed in OpenEMR", notes.includes(pull.PULL_MESSAGES.nothingNew));
    }
    const again = await snapshot(sql, system);
    check(
      "second pull adds nothing for the seed patients",
      again.seedPatients === pulled.seedPatients && diff(again.seedItemRows, pulled.seedItemRows).onlyA === 0 && diff(again.seedItemRows, pulled.seedItemRows).onlyB === 0,
    );
    const [patientsAll] = await sql`SELECT count(*)::int AS n FROM external_identifiers WHERE system = ${system} AND resource_type = 'Patient'`;
    console.log(`     after the second pull: ${patientsAll.n} linked patients (${again.extraPatients} extras)`);

    // 4. Stored files: nothing left under the jobs' prefixes once applied.
    let left = 0;
    for (const p of prefixes) left += (await storageService.listFiles(p)).length;
    check("no pulled files left in object storage", left === 0, `${left}`);
    ok = true;
  } finally {
    if (!keep) {
      await cleanUp(conn.id);
      console.log(ok ? "cleaned up" : "cleaned up after a failure");
    } else {
      console.log("--keep: rows, jobs and the connection stay in the scratch database");
    }
    await sql.close();
  }
}

if (process.argv.includes("--ref-child")) {
  await referenceChild();
} else {
  try {
    await main();
  } catch (e) {
    failures++;
    console.log(`FAIL ${(e as Error).message}`);
  }
  console.log(failures ? `${failures} check(s) failed` : "all checks passed");
  process.exit(failures ? 1 : 0);
}
