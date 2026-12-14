// Import undo deletes a visit: the prescriptions that stay lose the link to it and are marked as
// changed, so "changed since" readers (automatic sending, `_since` exports) see the change. Runs
// only when DELETIONS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`, `bun scripts/load-codes.ts --startup` and
// `bun scripts/seed-demo.ts`. It adds a made-up patient and removes it.
//
//   DELETIONS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/import/undoVisits.db
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { FhirJob } from "@/db/schema/dataExchange";

const url = process.env.DELETIONS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const SERVER = "https://emr.example.org";
const LONG_AGO = new Date("2026-01-02T03:04:05Z");

describe.skipIf(!url)("import undo: removing a visit marks its notes and prescriptions as changed", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let steps: typeof import("./steps");
  let undo: typeof import("./undo");
  let importStore: typeof import("./store");
  let storeDir: string;
  let adminId: string;
  const patientIds: string[] = [];
  const jobIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema });
    steps = await import("./steps");
    undo = await import("./undo");
    importStore = await import("./store");
    storeDir = mkdtempSync(join(tmpdir(), "undo-visits-store-"));
    importStore.setImportStore(importStore.folderImportStore(join(storeDir, "bucket")));
    const [admin] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, "amira@demo.firstline.local"))
      .limit(1);
    adminId = admin.id;
  });

  afterAll(async () => {
    importStore.setImportStore(null);
    if (jobIds.length) {
      await db.delete(schema.externalIdentifiers).where(inArray(schema.externalIdentifiers.createdByJobId, jobIds));
      await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    }
    if (patientIds.length) {
      await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
      await db.delete(schema.fhirDeletedResources).where(inArray(schema.fhirDeletedResources.patientId, patientIds));
    }
    rmSync(storeDir, { recursive: true, force: true });
    await pool.end();
  });

  test("a prescription tied to an imported visit: link cleared, updated_at moved, patient kept", async () => {
    const pid = randomUUID();
    const encId = randomUUID();
    const bundle = {
      resourceType: "Bundle",
      type: "collection",
      entry: [
        { resourceType: "Organization", id: randomUUID(), name: "Made-up clinic" },
        { resourceType: "Patient", id: pid, name: [{ use: "official", family: "Zzundo", given: ["Vera"] }], gender: "female", birthDate: "1980-05-06" },
        {
          resourceType: "Encounter",
          id: encId,
          status: "finished",
          class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
          subject: { reference: `Patient/${pid}` },
          period: { start: "2026-11-21T09:00:00Z", end: "2026-11-21T09:30:00Z" },
        },
      ].map((resource) => ({ resource })),
    };
    const local = join(storeDir, "bundle.json");
    writeFileSync(local, JSON.stringify(bundle));
    const key = `fhir-import-test/${randomUUID()}/bundle.json`;
    await importStore.getImportStore().upload(key, local, "application/json");
    let [job] = await db
      .insert(schema.fhirJobs)
      .values({ kind: "import_file", status: "running", fileKey: key, options: {} })
      .returning();
    jobIds.push(job.id);
    const ctx = { budgetMs: 60_000, now: () => new Date(), serverUrl: SERVER };
    const save = async (j: FhirJob, r: Awaited<ReturnType<typeof steps.importPlanStep>>) => {
      const [row] = await db
        .update(schema.fhirJobs)
        .set({
          cursor: r.cursor as Record<string, unknown> | null,
          counts: r.counts,
          report: (r.report ?? j.report) as Record<string, unknown> | null,
          status: r.nextStatus ?? j.status,
        })
        .where(eq(schema.fhirJobs.id, j.id))
        .returning();
      return row;
    };
    job = await save(job, await steps.importPlanStep(job, ctx));
    expect(job.status).toBe("awaiting_confirmation");
    [job] = await db.update(schema.fhirJobs).set({ status: "applying" }).where(eq(schema.fhirJobs.id, job.id)).returning();
    for (let i = 0; i < 50 && job.status !== "done"; i++) job = await save(job, await steps.importApplyStep(job, ctx));
    expect(job.status).toBe("done");

    const [patient] = await db.select({ id: schema.patients.id }).from(schema.patients).where(eq(schema.patients.lastName, "Zzundo"));
    patientIds.push(patient.id);
    const [visit] = await db
      .select({ id: schema.patientEncounters.id })
      .from(schema.patientEncounters)
      .where(eq(schema.patientEncounters.patientId, patient.id));

    // Written in Firstline after the import, tied to the imported visit, last changed long ago.
    const [order] = await db
      .insert(schema.rxOrders)
      .values({
        patientId: patient.id,
        rxOrderId: `RX-ZZUNDO-${randomUUID().slice(0, 6)}`,
        prescribingDr: "Made-up Doctor",
        drEmail: "made-up@example.invalid",
        drId: adminId,
        prescribedDate: new Date(),
        validTill: new Date(),
        city: "Made-up City",
        prescriptions: [{ medication: "Made-up tablet 5 mg", dosage: "1", frequency: "daily" }] as never,
        encounterId: visit.id,
        updatedAt: LONG_AGO,
      })
      .returning({ id: schema.rxOrders.id });

    const before = Date.now();
    await undo.undoImportJob(db as never, job.id);

    expect(await db.select().from(schema.patientEncounters).where(eq(schema.patientEncounters.id, visit.id))).toHaveLength(0);
    // The prescription keeps the patient alive (it wasn't imported).
    expect(await db.select().from(schema.patients).where(eq(schema.patients.id, patient.id))).toHaveLength(1);
    const [after] = await db
      .select({ encounterId: schema.rxOrders.encounterId, updatedAt: schema.rxOrders.updatedAt })
      .from(schema.rxOrders)
      .where(eq(schema.rxOrders.id, order.id));
    expect(after.encounterId).toBeNull();
    expect(after.updatedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  test("detachFromVisits: notes and prescriptions of the given visits only", async () => {
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Ivo", lastName: "Zzundo Testperson", gender: "Male" })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    const visits = await db
      .insert(schema.patientEncounters)
      .values([
        { patientId: p.id, class: "AMB", status: "finished", startAt: new Date("2026-12-01T09:00:00Z") },
        { patientId: p.id, class: "AMB", status: "finished", startAt: new Date("2026-12-02T09:00:00Z") },
      ])
      .returning({ id: schema.patientEncounters.id });
    const [gone, stays] = visits.map((v) => v.id);
    const noteRows = await db
      .insert(schema.notes)
      .values([
        { patientId: p.id, email: "made-up@example.invalid", noteType: "blank", date: new Date(), draft: false, encounterId: gone, updatedAt: LONG_AGO },
        { patientId: p.id, email: "made-up@example.invalid", noteType: "blank", date: new Date(), draft: false, encounterId: stays, updatedAt: LONG_AGO },
      ])
      .returning({ id: schema.notes.id });
    const now = new Date();
    await db.transaction((tx) => undo.detachFromVisits(tx as never, [gone], now));
    const rows = await db
      .select({ id: schema.notes.id, encounterId: schema.notes.encounterId, updatedAt: schema.notes.updatedAt })
      .from(schema.notes)
      .where(inArray(schema.notes.id, noteRows.map((n) => n.id)));
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(noteRows[0].id)).toEqual({ id: noteRows[0].id, encounterId: null, updatedAt: now });
    expect(byId.get(noteRows[1].id)).toEqual({ id: noteRows[1].id, encounterId: stays, updatedAt: LONG_AGO });
  });
});
