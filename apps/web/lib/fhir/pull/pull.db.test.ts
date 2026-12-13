// The pull job on a real Postgres: an in-memory OpenEMR export of the 8.6.0 fixture (plus made-up
// medicines per patient), the real import plan and apply through the job runner, a second pull
// that adds nothing, and undo. Runs only when PULL_TEST_DATABASE_URL points at a scratch database
// built with `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It adds a
// made-up connection and imported patients and removes them again; it refuses to run when a
// connection already exists, so never point it at a shared or deployed database.
//
//   PULL_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/pull
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { FhirJob } from "@/db/schema/dataExchange";
import type { JobReport } from "../jobs/types";
import type { JobsDb, RunnerDeps } from "../jobs/runner";
import type { StepRegistry } from "../jobs/registry";
import { folderImportStore } from "../import/store";
import { FIXTURE_EXPECT, FIXTURE_ROOT } from "../import/testSupport";
import { FAKE_BASE, FakeExportServer, fixtureNdjson, madeUpMedicines } from "./testSupport";
import { PULL_MESSAGES } from "./step";
import type { PullJobOptions } from "./types";

const url = process.env.PULL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const FIXTURE = fixtureNdjson(join(FIXTURE_ROOT, "openemr-8.6.0"));
const PATIENT_IDS = FIXTURE.Patient.map((l) => (JSON.parse(l) as { id: string }).id);
const EXPECT = FIXTURE_EXPECT["openemr-8.6.0"];

describe.skipIf(!url)("pull job on a scratch database", () => {
  let pool: Pool;
  let db: JobsDb;
  let storeDir: string;
  let runner: typeof import("../jobs/runner");
  let pull: typeof import("./index");
  let importSteps: typeof import("../import/steps");
  let undo: typeof import("../import/undo");
  let adminId: string;
  let connectionId: string;
  let emr: FakeExportServer;
  let deps: RunnerDeps;
  const jobIds: string[] = [];
  const savedEnv: Record<string, string | undefined> = {};
  const ENV = {
    FHIR_CONNECTION_KEY: "pull-db-test-key-0123456789-abcdefghijklmnop",
    OBJECT_STORAGE_ENDPOINT: process.env.OBJECT_STORAGE_ENDPOINT ?? "http://127.0.0.1:1",
    OBJECT_STORAGE_KEY: process.env.OBJECT_STORAGE_KEY ?? "unused",
    OBJECT_STORAGE_SECRET: process.env.OBJECT_STORAGE_SECRET ?? "unused",
    OBJECT_STORAGE_BUCKET: process.env.OBJECT_STORAGE_BUCKET ?? "unused",
  };

  beforeAll(async () => {
    for (const [k, v] of Object.entries(ENV)) {
      savedEnv[k] = process.env[k];
      process.env[k] = v;
    }
    pool = new Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema }) as unknown as JobsDb;
    storeDir = mkdtempSync(join(tmpdir(), "pull-db-store-"));
    runner = await import("../jobs/runner");
    pull = await import("./index");
    importSteps = await import("../import/steps");
    undo = await import("../import/undo");
    const existing = await db.select().from(schema.fhirConnections).limit(1);
    if (existing.length) throw new Error("A connection exists in this database; use a scratch database");
    const [admin] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, "amira@demo.firstline.local"))
      .limit(1);
    adminId = admin.id;
    const [c] = await db
      .insert(schema.fhirConnections)
      .values({
        baseUrl: `${FAKE_BASE}/`,
        pullClientId: "fake-pull-client",
        pullKeyId: "fake-key",
        pullPrivateKeyEnc: "not-a-real-key",
        createdById: adminId,
      })
      .returning();
    connectionId = c.id;
    emr = new FakeExportServer({
      clock: () => new Date(),
      files: FIXTURE,
      medicines: Object.fromEntries(PATIENT_IDS.map((id) => [id, madeUpMedicines(id, "2026-01-01T00:00:00Z")])),
    });
    emr.pollsUntilDone = 1;
    emr.retryAfter = 1;
    const store = folderImportStore(storeDir);
    const steps: StepRegistry = {
      exportAll: async () => {
        throw new Error("not used");
      },
      importPlan: (job, ctx) => importSteps.runImportPlan(db, job, ctx, store),
      importApply: (job, ctx) => importSteps.runImportApply(db, job, ctx, store),
      pull: pull.makePullStep({
        store: pull.dbPullStore(db),
        client: () => emr,
        objects: store,
        plan: (job, ctx) => importSteps.runImportPlan(db, job, ctx, store),
      }) as never,
    };
    deps = {
      db,
      steps,
      serverUrl: "https://firstline.test.example",
      budgetMs: 8_000,
      onTransition: async (job, t) => {
        if (t.to === "done") await pull.recordPullDone(job, db);
      },
    };
  });

  afterAll(async () => {
    if (jobIds.length) {
      for (const id of jobIds) await undo.undoImportJob(db, id).catch(() => undefined);
      await db.delete(schema.dataExchangeLog).where(inArray(schema.dataExchangeLog.jobId, jobIds));
      await db.delete(schema.externalIdentifiers).where(inArray(schema.externalIdentifiers.createdByJobId, jobIds));
      await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    }
    if (connectionId) await db.delete(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    await pool.end();
    // The app's own pool (`@/db`) stays open: later test files in the same run use it.
    rmSync(storeDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  async function stepUntil(jobId: string, statuses: string[]): Promise<FhirJob> {
    for (let n = 0; n < 100; n++) {
      const r = await runner.stepJob(jobId, deps);
      if (!r) throw new Error("job vanished");
      if (r.outcome === "failed") throw new Error(`job failed: ${r.job.error}`);
      if (statuses.includes(r.job.status)) return r.job;
    }
    throw new Error("job didn't park");
  }

  /** What confirmImport does for a file import (it accepts import_file only today). */
  async function confirm(jobId: string) {
    await db
      .update(schema.fhirJobs)
      .set({ status: "applying", options: sql`${schema.fhirJobs.options} || '{"decisions": []}'::jsonb` })
      .where(and(eq(schema.fhirJobs.id, jobId), eq(schema.fhirJobs.status, "awaiting_confirmation")));
  }

  async function rowsBy(jobId: string) {
    const patients = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.externalIdentifiers)
      .where(
        and(
          eq(schema.externalIdentifiers.createdByJobId, jobId),
          eq(schema.externalIdentifiers.resourceType, "Patient"),
          eq(schema.externalIdentifiers.system, FAKE_BASE),
        ),
      );
    // List items the job created: linked by its external ids and still present.
    const items = await db
      .select({ kind: schema.patientListItems.kind, n: sql<number>`count(*)::int` })
      .from(schema.patientListItems)
      .innerJoin(
        schema.externalIdentifiers,
        and(
          eq(sql`${schema.externalIdentifiers.localId}::text`, sql`${schema.patientListItems.id}::text`),
          eq(schema.externalIdentifiers.createdByJobId, jobId),
          eq(schema.externalIdentifiers.system, FAKE_BASE),
        ),
      )
      .groupBy(schema.patientListItems.kind);
    return { patients: patients[0]?.n ?? 0, items: Object.fromEntries(items.map((r) => [r.kind, r.n])) as Record<string, number> };
  }

  test("pull → preview → apply gives the fixture's rows plus the medicines; a second pull adds nothing; undo", async () => {
    const actor = { userId: adminId, name: "Amira Test" };
    const view = await pull.createPullJob(actor, { db });
    jobIds.push(view.id);
    expect(view.kind).toBe("pull");
    expect((view.report ?? null)).toBeNull();
    await expect(pull.createPullJob(actor, { db })).rejects.toThrow("A pull is already in progress");
    const [log] = await db.select().from(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.jobId, view.id));
    expect(log.action).toBe("pull");
    expect(log.outcome).toBe("started");
    expect(log.connectionId).toBe(connectionId);

    const parked = await stepUntil(view.id, ["awaiting_confirmation", "done"]);
    expect(parked.status).toBe("awaiting_confirmation");
    const preview = parked.report as unknown as JobReport;
    expect(preview.byType.Patient.new).toBe(EXPECT.patients);
    for (const [type, n] of Object.entries(EXPECT.byType)) expect(preview.byType[type].new).toBe(n);
    expect(preview.byType.MedicationRequest.new).toBe(PATIENT_IDS.length * 2);
    expect(preview.pull?.medicineSearches).toBe(PATIENT_IDS.length);
    const options = parked.options as unknown as PullJobOptions;
    expect(options.sourceSystem).toBe(FAKE_BASE);
    expect(options.transactionTime).toBeTruthy();

    await confirm(view.id);
    const done = await stepUntil(view.id, ["done"]);
    const rows = await rowsBy(view.id);
    expect(rows.patients).toBe(EXPECT.patients);
    expect(rows.items.problem).toBe(EXPECT.byType.Condition);
    expect(rows.items.allergy).toBe(EXPECT.byType.AllergyIntolerance);
    expect(rows.items.surgery).toBe(EXPECT.byType.Procedure);
    expect(rows.items.medication).toBe(PATIENT_IDS.length * 2);
    // The status panel counts pulled medicines as medicine orders, like the preview (Q56).
    const { linkCounts } = await import("@/app/api/admin/data-exchange/connection/_lib/counts");
    expect(await linkCounts(db as never, FAKE_BASE)).toEqual({
      patients: EXPECT.patients,
      listItems: EXPECT.byType.Condition + EXPECT.byType.AllergyIntolerance + EXPECT.byType.Procedure,
      notes: 0,
      orders: PATIENT_IDS.length * 2,
    });
    // Links carry the connection's base URL as the system (matches what send writes).
    const systems = await db
      .selectDistinct({ system: schema.externalIdentifiers.system })
      .from(schema.externalIdentifiers)
      .where(and(eq(schema.externalIdentifiers.createdByJobId, view.id), eq(schema.externalIdentifiers.resourceType, "Patient")));
    expect(systems.map((s) => s.system).filter((s) => !s.includes("#identifier:"))).toEqual([FAKE_BASE]);
    // recordPullDone: last pull time = the export's server time; summary back on the report.
    const [conn] = await db.select().from(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    expect(conn.lastPullAt?.toISOString()).toBe(new Date(options.transactionTime!).toISOString());
    const [finished] = await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, done.id));
    expect((finished.report as unknown as JobReport).pull?.files).toBeGreaterThan(0);

    // Second pull: _since = the first one's server time; nothing comes back, nothing is added.
    const second = await pull.createPullJob(actor, { db });
    jobIds.push(second.id);
    const secondDone = await stepUntil(second.id, ["awaiting_confirmation", "done"]);
    expect(emr.starts.at(-1)).toEqual({ since: conn.lastPullAt!.toISOString() });
    expect(secondDone.status).toBe("done");
    expect((secondDone.report as unknown as JobReport).notes).toContain(PULL_MESSAGES.nothingNew);
    expect(emr.searches.length).toBe(PATIENT_IDS.length * 2); // known patients searched again
    const after = await rowsBy(second.id);
    expect(after.patients).toBe(0);
    expect(after.items).toEqual({});
    expect((await rowsBy(view.id)).patients).toBe(EXPECT.patients);

    // A full pull of the same data matches everything and creates nothing.
    const full = await pull.createPullJob(actor, { db, full: true });
    jobIds.push(full.id);
    const fullParked = await stepUntil(full.id, ["awaiting_confirmation", "done"]);
    const fullReport = fullParked.report as unknown as JobReport;
    expect(fullReport.byType.Patient.new).toBe(0);
    expect(fullReport.byType.Patient.matched).toBe(EXPECT.patients);
    expect(fullReport.byType.MedicationRequest.new).toBe(0);
    await db.update(schema.fhirJobs).set({ status: "cancelled" }).where(eq(schema.fhirJobs.id, full.id));

    // Undo the first pull: rows go, and the next pull takes everything again.
    await undo.undoImportJob(db, view.id);
    await db.update(schema.fhirJobs).set({ status: "undone" }).where(eq(schema.fhirJobs.id, view.id));
    const [undoneJob] = await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, view.id));
    // The second (nothing-new) pull moved last_pull_at past the first's time and can't be undone;
    // undoing the first still puts last_pull_at back to where the first started (null).
    const [connBefore] = await db.select().from(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    expect(connBefore.lastPullAt!.getTime()).toBeGreaterThanOrEqual(new Date(options.transactionTime!).getTime());
    await pull.recordPullUndone(undoneJob, db);
    const [conn2] = await db.select().from(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    expect(conn2.lastPullAt).toBeNull();
    // A pull time already earlier than the undone job's (an older pull undone first) stays as it is.
    const earlier = new Date(new Date(options.transactionTime!).getTime() - 60_000);
    await db.update(schema.fhirConnections).set({ lastPullAt: earlier }).where(eq(schema.fhirConnections.id, connectionId));
    await pull.recordPullUndone(undoneJob, db);
    const [conn3] = await db.select().from(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    expect(conn3.lastPullAt?.toISOString()).toBe(earlier.toISOString());
    expect((await rowsBy(view.id)).patients).toBe(0);
  }, 120_000);

  test("mission for the pull: the patients it creates get it, patients already here keep theirs (Q55)", async () => {
    const actor = { userId: adminId, name: "Amira Test" };
    const ms = await db.select({ id: schema.missions.id }).from(schema.missions).orderBy(schema.missions.name).limit(2);
    expect(ms).toHaveLength(2);
    await expect(pull.createPullJob(actor, { db, missionId: "not-a-mission" })).rejects.toThrow("Unknown mission");
    await expect(pull.createPullJob(actor, { db, missionId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow("Unknown mission");

    const missionsOf = async (jobId: string) =>
      db
        .select({ missionId: schema.patients.missionId })
        .from(schema.patients)
        .innerJoin(
          schema.externalIdentifiers,
          and(
            eq(sql`${schema.externalIdentifiers.localId}::text`, sql`${schema.patients.id}::text`),
            eq(schema.externalIdentifiers.createdByJobId, jobId),
            eq(schema.externalIdentifiers.resourceType, "Patient"),
            eq(schema.externalIdentifiers.system, FAKE_BASE),
          ),
        );

    const view = await pull.createPullJob(actor, { db, missionId: ms[0].id, full: true });
    jobIds.push(view.id);
    expect(view.missionId).toBe(ms[0].id);
    await stepUntil(view.id, ["awaiting_confirmation"]);
    await confirm(view.id);
    await stepUntil(view.id, ["done"]);
    const created = await missionsOf(view.id);
    expect(created).toHaveLength(EXPECT.patients);
    expect(new Set(created.map((r) => r.missionId))).toEqual(new Set([ms[0].id]));

    // A later pull with another mission matches them all and moves nobody.
    const again = await pull.createPullJob(actor, { db, missionId: ms[1].id, full: true });
    jobIds.push(again.id);
    const parked = await stepUntil(again.id, ["awaiting_confirmation", "done"]);
    expect((parked.report as unknown as JobReport).byType.Patient.new).toBe(0);
    if (parked.status === "awaiting_confirmation") {
      await confirm(again.id);
      await stepUntil(again.id, ["done"]);
    }
    const kept = await missionsOf(view.id);
    expect(new Set(kept.map((r) => r.missionId))).toEqual(new Set([ms[0].id]));

    await undo.undoImportJob(db, view.id);
    await db.update(schema.fhirJobs).set({ status: "undone" }).where(eq(schema.fhirJobs.id, view.id));
  }, 120_000);
});
