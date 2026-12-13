// P3-C smoke check: send two Firstline demo patients to the connected test OpenEMR, then send
// them again and check nothing was created twice (phase 3 → P3-C "Done when"). Made-up data only;
// scratch Firstline database and the test OpenEMR only. Prints counts, never patient content.
//
//   cd apps/web && DATABASE_URL=postgres://…/<scratch> \
//     bun ../../scripts/openemr-test/p3c-send-smoke.ts --factory <module> [--patients id1,id2]
//
// --factory: a module exporting `createSendClients: SendClientFactory` (P3-A's signed-in FHIR
// client + OpenEMR API for a connection; the connection row must exist, made through the admin
// screen or P3-E's script). For the local test server: ../../scripts/openemr-test/p3-connection.ts
// (the real factory; run p3g-notes-smoke.ts once first so the row exists). On the shared test
// server pass --patients with made-up patients named "Zzp3c …" (p3g-notes-smoke.ts --p3c-patients).
// Notes and surgeries go through P3-G's senders. --fake runs the same steps against the in-memory OpenEMR and a
// temporary connection row, to check the script itself. Other code can import runSendSmoke and
// pass a factory directly. Exits 1 when a check fails.

import { SQL } from "bun";
import { db as appDb } from "../../apps/web/db";
import { stepJob, type JobsDb } from "../../apps/web/lib/fhir/jobs/runner";
import type { StepRegistry } from "../../apps/web/lib/fhir/jobs/registry";
import type { JobReport } from "../../apps/web/lib/fhir/jobs/types";
import { createSendJob } from "../../apps/web/lib/fhir/send/job";
import { makeSendStep, connectionSystem } from "../../apps/web/lib/fhir/send/step";
import { sendNotes as realSendNotes } from "../../apps/web/lib/fhir/send/notes";
import { sendSurgery as realSendSurgery } from "../../apps/web/lib/fhir/send/surgeries";
import { FakeOpenEmr } from "../../apps/web/lib/fhir/send/fakeOpenEmr";
import type { SendClientFactory, SendClients, SendNotes, SendSurgery } from "../../apps/web/lib/fhir/send/types";
import type { FhirConnection } from "../../apps/web/db/schema/dataExchange";
import { patientReadiness } from "../../apps/web/lib/fhir/send/readiness";

export interface SmokeOptions {
  db?: JobsDb;
  patientIds?: string[];
  adminEmail?: string;
  serverUrl?: string;
  sendNotes?: SendNotes;
  sendSurgery?: SendSurgery;
  log?: (line: string) => void;
}

interface Counts {
  patients: number;
  conditions: number;
  allergies: number;
  medicines: number;
}

// Plain SQL through Bun (this file sits outside apps/web, so drizzle-orm doesn't resolve here).
let sqlClient: SQL | null = null;
function sql(): SQL {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required (the scratch database)");
  return (sqlClient ??= new SQL(process.env.DATABASE_URL));
}

async function pickPatients(wanted?: string[]): Promise<string[]> {
  if (wanted?.length) return wanted;
  const rows: Array<{ id: string; first_name: string | null; last_name: string | null; gender: string | null; dob: Date | null }> =
    await sql()`SELECT p.id, p.first_name, p.last_name, p.gender, p.dob FROM patients p
      WHERE EXISTS (SELECT 1 FROM patient_list_items i WHERE i.patient_id = p.id AND i.kind IN ('problem', 'allergy'))
      ORDER BY p.mrn LIMIT 200`;
  return rows
    .filter((r) => patientReadiness({ firstName: r.first_name, lastName: r.last_name, gender: r.gender, dob: r.dob }).ready)
    .slice(0, 2)
    .map((r) => r.id);
}

/** What OpenEMR holds for these patients, read through the client (counts only). */
async function countThere(clients: SendClients, system: string, patientIds: string[]): Promise<Counts> {
  const counts: Counts = { patients: 0, conditions: 0, allergies: 0, medicines: 0 };
  for (const id of patientIds) {
    const [p]: Array<{ first_name: string | null; last_name: string | null }> =
      await sql()`SELECT first_name, last_name FROM patients WHERE id = ${id}`;
    // Copies of the patient in OpenEMR, by name (a duplicate shows as 2).
    if (clients.fhir.search && p?.last_name) {
      const b = await clients.fhir.search("Patient", { family: p.last_name, ...(p.first_name ? { given: p.first_name } : {}) });
      counts.patients += (b.entry ?? []).length;
    }
    const [ext]: Array<{ external_id: string }> = await sql()`SELECT external_id FROM external_identifiers
      WHERE local_id = ${id} AND system = ${system} AND resource_type = 'Patient' AND external_id NOT LIKE 'pending:%'`;
    if (!ext) continue;
    for (const [type, key] of [["Condition", "conditions"], ["AllergyIntolerance", "allergies"], ["MedicationRequest", "medicines"]] as const) {
      const b = await clients.fhir.searchByPatient(type, ext.external_id);
      counts[key] += (b.entry ?? []).length;
    }
  }
  return counts;
}

/** The connection row as the app types it (through the web app's own drizzle). */
async function loadConnection(db: JobsDb, id: string): Promise<FhirConnection> {
  const rows = await db.query.fhirConnections.findMany({ limit: 1 });
  const c = rows.find((r) => r.id === id);
  if (!c) throw new Error("connection vanished");
  return c;
}

export async function runSendSmoke(factory: SendClientFactory, opts: SmokeOptions = {}): Promise<boolean> {
  const db = opts.db ?? (appDb as unknown as JobsDb);
  const log = opts.log ?? ((l: string) => console.log(l));
  const [row]: Array<{ id: string }> = await sql()`SELECT id FROM fhir_connections LIMIT 1`;
  if (!row) throw new Error("No OpenEMR connection in this database; connect first");
  const connection = await loadConnection(db, row.id);
  const [admin]: Array<{ id: string }> = await sql()`SELECT id FROM users WHERE email = ${opts.adminEmail ?? "amira@demo.firstline.local"}`;
  if (!admin) throw new Error("Demo admin not found; run seed-demo.ts first");
  const patientIds = await pickPatients(opts.patientIds);
  if (patientIds.length < 2) throw new Error("Need two ready demo patients with problems or allergies");
  const clients = await factory(connection);
  const system = connectionSystem(connection);

  const steps: StepRegistry = {
    exportAll: async () => {
      throw new Error("unexpected");
    },
    importPlan: async () => {
      throw new Error("unexpected");
    },
    importApply: async () => {
      throw new Error("unexpected");
    },
    send: makeSendStep({
      db,
      clients: async () => clients,
      sendNotes: opts.sendNotes ?? realSendNotes,
      sendSurgery: opts.sendSurgery ?? realSendSurgery,
    }) as never,
  };

  let ok = true;
  const check = (cond: boolean, what: string) => {
    log(`${cond ? "PASS" : "FAIL"} ${what}`);
    if (!cond) ok = false;
  };

  async function sendOnce(label: string): Promise<JobReport> {
    const view = await createSendJob({ userId: admin.id, name: null }, { selection: { patientIds } }, db);
    let job = null;
    for (let i = 0; i < 200; i++) {
      const r = await stepJob(view.id, { db, steps, serverUrl: opts.serverUrl ?? "https://firstline.example.org" });
      job = r?.job ?? null;
      if (!job || (job.status !== "running" && job.status !== "queued")) break;
      const paused = (job.cursor as { pausedUntil?: string } | null)?.pausedUntil;
      if (paused) await new Promise((res) => setTimeout(res, Math.max(0, Date.parse(paused) - Date.now())));
    }
    check(job?.status === "done", `${label}: job finished (status ${job?.status}${job?.error ? `, ${job.error}` : ""})`);
    const report = (job?.report ?? { byType: {} }) as unknown as JobReport;
    log(`  ${label} counts ${JSON.stringify(job?.counts ?? {})}`);
    return report;
  }

  const before = await countThere(clients, system, patientIds);
  log(`OpenEMR before: ${JSON.stringify(before)}`);
  const first = await sendOnce("first send");
  const afterFirst = await countThere(clients, system, patientIds);
  log(`OpenEMR after first send: ${JSON.stringify(afterFirst)}`);
  const sentPatients = first.send ?? [];
  check(sentPatients.length === 2 && sentPatients.every((p) => p.ready && p.externalId), "both patients are in OpenEMR");
  const outcomes = sentPatients.flatMap((p) => p.items);
  check(outcomes.some((i) => (i.kind === "problem" || i.kind === "diagnosis") && i.outcome !== "refused" && i.outcome !== "failed"), "problems went");
  check(outcomes.some((i) => i.kind === "allergy" && i.outcome !== "refused" && i.outcome !== "failed"), "allergies went");
  for (const i of outcomes.filter((x) => x.outcome === "refused" || x.outcome === "failed")) log(`  ${i.kind} ${i.outcome}: ${i.reason}`);
  check(afterFirst.conditions > 0 && afterFirst.allergies > 0, "OpenEMR shows conditions and allergies for them");

  const second = await sendOnce("second send");
  const afterSecond = await countThere(clients, system, patientIds);
  log(`OpenEMR after second send: ${JSON.stringify(afterSecond)}`);
  check(JSON.stringify(afterSecond) === JSON.stringify(afterFirst), "sending again added nothing in OpenEMR");
  check(!(second.send ?? []).some((p) => p.items.some((i) => i.outcome === "created")), "the second send created nothing");
  if (clients.fhir.search) {
    const createdPatients = outcomes.filter((i) => i.kind === "patient" && i.outcome === "created").length;
    check(afterFirst.patients === before.patients + createdPatients, "one OpenEMR patient per Firstline patient");
  }
  return ok;
}

// ── CLI ──

async function main() {
  const args = process.argv.slice(2);
  const arg = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const patientIds = arg("--patients")?.split(",").filter(Boolean);
  const db = appDb as unknown as JobsDb;
  let factory: SendClientFactory;
  let tempConnection: string | null = null;

  if (args.includes("--fake")) {
    const [existing]: Array<{ id: string }> = await sql()`SELECT id FROM fhir_connections LIMIT 1`;
    if (!existing) {
      const [c]: Array<{ id: string }> = await sql()`INSERT INTO fhir_connections (base_url, refresh_token_enc)
        VALUES ('https://openemr.smoke.example/apis/default/fhir', 'smoke-placeholder') RETURNING id`;
      tempConnection = c.id;
    }
    const emr = new FakeOpenEmr();
    factory = async () => ({ fhir: emr, api: emr });
  } else {
    const mod = arg("--factory");
    if (!mod) {
      console.error("Pass --factory <module exporting createSendClients> or --fake");
      process.exit(2);
    }
    const loaded = (await import(mod.startsWith(".") ? `${process.cwd()}/${mod}` : mod)) as { createSendClients?: SendClientFactory };
    if (!loaded.createSendClients) throw new Error("The factory module must export createSendClients");
    factory = loaded.createSendClients;
  }

  let ok = false;
  try {
    ok = await runSendSmoke(factory, { db, patientIds });
  } finally {
    if (tempConnection) {
      // Remove what the dry run made: its jobs, links, log rows and the temporary connection.
      const s = sql();
      await s`DELETE FROM data_exchange_log WHERE job_id IN (SELECT id FROM fhir_jobs WHERE connection_id = ${tempConnection})`;
      await s`DELETE FROM external_identifiers WHERE created_by_job_id IN (SELECT id FROM fhir_jobs WHERE connection_id = ${tempConnection})`;
      await s`DELETE FROM fhir_jobs WHERE connection_id = ${tempConnection}`;
      await s`DELETE FROM fhir_connections WHERE id = ${tempConnection}`;
    }
    await sqlClient?.close();
    const { getPool } = await import("../../apps/web/db/connection");
    await getPool().end();
  }
  console.log(ok ? "ALL PASSED" : "SOME CHECKS FAILED");
  process.exit(ok ? 0 : 1);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(`p3c-send-smoke failed: ${(err as Error)?.message ?? "error"}`);
    process.exit(1);
  });
}
