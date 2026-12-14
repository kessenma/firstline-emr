// Deletion records (Phase 7, RD18) on every hard-delete path, against a real Postgres. Runs only
// when DELETIONS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`, `bun scripts/load-codes.ts --startup` and
// `bun scripts/seed-demo.ts`. It adds made-up patients and a made-up mission and removes them.
//
//   DELETIONS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/api/deletions.db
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
import { bmiObservationId } from "../mappers/observation";
import { patientFieldId, PATIENT_FIELD, rxLineId } from "../ids";

const url = process.env.DELETIONS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const SERVER = "https://emr.example.org";

describe.skipIf(!url)("deletion records on every hard-delete path", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let del: typeof import("./deletions");
  let listItems: typeof import("@/lib/clinical/listItems");
  let rx: typeof import("@/lib/rx/items");
  let steps: typeof import("../import/steps");
  let undo: typeof import("../import/undo");
  let importStore: typeof import("../import/store");
  let storeDir: string;
  let missionId: string;
  let adminId: string;
  const patientIds: string[] = [];
  const missionIds: string[] = [];
  const jobIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema });
    del = await import("./deletions");
    listItems = await import("@/lib/clinical/listItems");
    rx = await import("@/lib/rx/items");
    steps = await import("../import/steps");
    undo = await import("../import/undo");
    importStore = await import("../import/store");
    storeDir = mkdtempSync(join(tmpdir(), "deletions-store-"));
    importStore.setImportStore(importStore.folderImportStore(join(storeDir, "bucket")));
    const [m] = await db
      .insert(schema.missions)
      .values({ name: "Zzdel made-up mission", country: "Made-up Land" })
      .returning({ id: schema.missions.id });
    missionId = m.id;
    missionIds.push(m.id);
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
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    if (missionIds.length) await db.delete(schema.missions).where(inArray(schema.missions.id, missionIds));
    await db.delete(schema.fhirDeletedResources).where(
      inArray(schema.fhirDeletedResources.patientId, patientIds.length ? patientIds : [randomUUID()]),
    );
    await db.delete(schema.fhirDeletedResources).where(inArray(schema.fhirDeletedResources.missionId, missionIds));
    rmSync(storeDir, { recursive: true, force: true });
    await pool.end();
  });

  async function recordsOf(patientId: string) {
    return db
      .select()
      .from(schema.fhirDeletedResources)
      .where(eq(schema.fhirDeletedResources.patientId, patientId));
  }
  const keys = (rows: Array<{ resourceType: string; resourceId: string }>) =>
    rows.map((r) => `${r.resourceType}/${r.resourceId}`).sort();

  /** A made-up patient in the test mission with a problem, a visit with height and weight, notes. */
  async function madeUpPatient() {
    const [p] = await db
      .insert(schema.patients)
      .values({
        firstName: "Una",
        lastName: "Zzdel Testperson",
        gender: "Female",
        diagnosis: "Made-up diagnosis",
        missionId,
      })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    const [item] = await db
      .insert(schema.patientListItems)
      .values({ patientId: p.id, kind: "problem", text: "Made-up problem" })
      .returning({ id: schema.patientListItems.id });
    const [visit] = await db
      .insert(schema.patientEncounters)
      .values({ patientId: p.id, class: "AMB", status: "finished", startAt: new Date("2026-12-01T09:00:00Z") })
      .returning({ id: schema.patientEncounters.id });
    const vitals = await db
      .insert(schema.patientObservations)
      .values([
        { patientId: p.id, encounterId: visit.id, category: "vital_signs", codeSystem: "http://loinc.org", code: "8302-2", text: "Height", valueNum: 170, unit: "cm", effectiveAt: new Date("2026-12-01T09:05:00Z") },
        { patientId: p.id, encounterId: visit.id, category: "vital_signs", codeSystem: "http://loinc.org", code: "29463-7", text: "Weight", valueNum: 70, unit: "kg", effectiveAt: new Date("2026-12-01T09:05:00Z") },
      ])
      .returning({ id: schema.patientObservations.id });
    const [note] = await db
      .insert(schema.notes)
      .values({ patientId: p.id, email: "made-up@example.invalid", noteType: "blank", date: new Date(), draft: false })
      .returning({ id: schema.notes.id });
    const [draft] = await db
      .insert(schema.notes)
      .values({ patientId: p.id, email: "made-up@example.invalid", noteType: "blank", date: new Date(), draft: true })
      .returning({ id: schema.notes.id });
    return { id: p.id, itemId: item.id, visitId: visit.id, vitalIds: vitals.map((v) => v.id), noteId: note.id, draftId: draft.id };
  }

  test("patient delete (Clear Test Data and both patient delete routes): every served resource, with the mission", async () => {
    const p = await madeUpPatient();
    await del.deletePatientRecorded(p.id);
    expect(await db.select().from(schema.patients).where(eq(schema.patients.id, p.id))).toHaveLength(0);
    const rows = await recordsOf(p.id);
    const k = keys(rows);
    expect(k).toContain(`Patient/${p.id}`);
    expect(k).toContain(`Condition/${patientFieldId(p.id, PATIENT_FIELD.primaryDiagnosis)}`);
    expect(k).toContain(`Condition/${p.itemId}`);
    expect(k).toContain(`Encounter/${p.visitId}`);
    for (const id of p.vitalIds) expect(k).toContain(`Observation/${id}`);
    expect(k).toContain(`Observation/${bmiObservationId(p.visitId)}`);
    expect(k).toContain(`DocumentReference/${p.noteId}`);
    expect(k.some((x) => x.endsWith(p.draftId))).toBe(false);
    expect(k.some((x) => x.startsWith("Location/"))).toBe(false);
    expect(new Set(k).size).toBe(k.length);
    expect(rows.every((r) => r.missionId === missionId && r.deletedAt instanceof Date)).toBe(true);
  });

  test("note delete (both note routes): one record; a draft leaves none", async () => {
    const p = await madeUpPatient();
    expect(await del.deleteNoteRecorded(p.id, p.noteId)).toBe(true);
    expect(await del.deleteNoteRecorded(p.id, p.draftId)).toBe(true);
    expect(await del.deleteNoteRecorded(p.id, randomUUID())).toBe(false);
    expect(keys(await recordsOf(p.id))).toEqual([`DocumentReference/${p.noteId}`]);
  });

  test("a note of another patient is neither deleted nor recorded", async () => {
    const a = await madeUpPatient();
    const b = await madeUpPatient();
    expect(await del.deleteNoteRecorded(b.id, a.noteId)).toBe(false);
    expect(await recordsOf(a.id)).toHaveLength(0);
    expect(await db.select().from(schema.notes).where(eq(schema.notes.id, a.noteId))).toHaveLength(1);
  });

  test("mission delete: its Location; its patients stay, with no mission", async () => {
    const [m] = await db
      .insert(schema.missions)
      .values({ name: "Zzdel second mission", country: "Made-up Land" })
      .returning({ id: schema.missions.id });
    missionIds.push(m.id);
    const [p] = await db
      .insert(schema.patients)
      .values({ firstName: "Ola", lastName: "Zzdel Testperson", gender: "Male", missionId: m.id })
      .returning({ id: schema.patients.id });
    patientIds.push(p.id);
    await del.deleteMissionRecorded(m.id);
    const rows = await db.select().from(schema.fhirDeletedResources).where(eq(schema.fhirDeletedResources.missionId, m.id));
    expect(rows.map((r) => [r.resourceType, r.resourceId, r.patientId])).toEqual([["Location", m.id, null]]);
    const [still] = await db.select({ missionId: schema.patients.missionId }).from(schema.patients).where(eq(schema.patients.id, p.id));
    expect(still.missionId).toBeNull();
  });

  test("deleteImportedListItems: only the imported rows it really deletes", async () => {
    const p = await madeUpPatient();
    const [imported] = await db
      .insert(schema.patientListItems)
      .values({ patientId: p.id, kind: "allergy", text: "Made-up allergen", source: "import" })
      .returning({ id: schema.patientListItems.id });
    const n = await listItems.deleteImportedListItems(db, p.id, [imported.id, p.itemId]);
    expect(n).toBe(1);
    expect(keys(await recordsOf(p.id))).toEqual([`AllergyIntolerance/${imported.id}`]);
  });

  test("writeRxItems: a line removed from a prescription is recorded; unchanged lines are not", async () => {
    const p = await madeUpPatient();
    const lines = [
      { medication: "Made-up tablet 10 mg", dosage: "1", frequency: "daily" },
      { medication: "Made-up syrup", dosage: "5 ml", frequency: "twice daily" },
    ];
    const [order] = await db
      .insert(schema.rxOrders)
      .values({
        patientId: p.id,
        rxOrderId: `RX-ZZDEL-${randomUUID().slice(0, 6)}`,
        prescribingDr: "Made-up Doctor",
        drEmail: "made-up@example.invalid",
        drId: adminId,
        prescribedDate: new Date(),
        validTill: new Date(),
        city: "Made-up City",
        prescriptions: lines as never,
      })
      .returning();
    await db.transaction((tx) => rx.writeRxItems(tx, { id: order.id, patientId: p.id, prescriptions: lines }));
    expect(await recordsOf(p.id)).toHaveLength(0);
    await db.transaction((tx) => rx.writeRxItems(tx, { id: order.id, patientId: p.id, prescriptions: lines.slice(0, 1) }));
    expect(keys(await recordsOf(p.id))).toEqual([`MedicationRequest/${rxLineId(order.id, 1)}`]);
  });

  test("import undo: the imported patient and every record it had", async () => {
    const pid = randomUUID();
    const encId = randomUUID();
    const obsId = randomUUID();
    const noteId = randomUUID();
    const condId = randomUUID();
    const bundle = {
      resourceType: "Bundle",
      type: "collection",
      entry: [
        { resourceType: "Organization", id: randomUUID(), name: "Made-up clinic" },
        { resourceType: "Patient", id: pid, name: [{ use: "official", family: "Zzdel", given: ["Ida"] }], gender: "female", birthDate: "1972-03-04" },
        {
          resourceType: "Condition",
          id: condId,
          subject: { reference: `Patient/${pid}` },
          clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: "active" }] },
          code: { text: "Made-up condition" },
          recordedDate: "2026-11-01",
        },
        {
          resourceType: "Encounter",
          id: encId,
          status: "finished",
          class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
          subject: { reference: `Patient/${pid}` },
          period: { start: "2026-11-20T09:00:00Z", end: "2026-11-20T09:30:00Z" },
        },
        {
          resourceType: "Observation",
          id: obsId,
          status: "final",
          category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "vital-signs" }] }],
          code: { coding: [{ system: "http://loinc.org", code: "8867-4", display: "Heart rate" }] },
          subject: { reference: `Patient/${pid}` },
          encounter: { reference: `Encounter/${encId}` },
          effectiveDateTime: "2026-11-20T09:05:00Z",
          valueQuantity: { value: 71, unit: "/min", system: "http://unitsofmeasure.org", code: "/min" },
        },
        {
          resourceType: "DocumentReference",
          id: noteId,
          status: "current",
          type: { text: "Progress note" },
          subject: { reference: `Patient/${pid}` },
          date: "2026-11-20T09:20:00Z",
          context: { encounter: [{ reference: `Encounter/${encId}` }] },
          content: [{ attachment: { contentType: "text/plain", data: Buffer.from("Made-up note.").toString("base64") } }],
        },
      ].map((resource) => ({ resource })),
    };
    const local = join(storeDir, "bundle.json");
    writeFileSync(local, JSON.stringify(bundle));
    const key = `fhir-import-test/${randomUUID()}/bundle.json`;
    await importStore.getImportStore().upload(key, local, "application/json");
    let [job] = await db
      .insert(schema.fhirJobs)
      .values({ kind: "import_file", status: "running", fileKey: key, options: { missionId } })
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
    const [patient] = await db
      .select({ id: schema.patients.id })
      .from(schema.patients)
      .where(eq(schema.patients.lastName, "Zzdel"));
    patientIds.push(patient.id);
    const [encounter] = await db.select({ id: schema.patientEncounters.id }).from(schema.patientEncounters).where(eq(schema.patientEncounters.patientId, patient.id));
    const [reading] = await db.select({ id: schema.patientObservations.id }).from(schema.patientObservations).where(eq(schema.patientObservations.patientId, patient.id));
    const [note] = await db.select({ id: schema.notes.id }).from(schema.notes).where(eq(schema.notes.patientId, patient.id));
    const [problem] = await db.select({ id: schema.patientListItems.id }).from(schema.patientListItems).where(eq(schema.patientListItems.patientId, patient.id));

    await undo.undoImportJob(db as never, job.id);
    expect(await db.select().from(schema.patients).where(eq(schema.patients.id, patient.id))).toHaveLength(0);
    const k = keys(await recordsOf(patient.id));
    expect(k).toEqual(
      expect.arrayContaining([
        `Patient/${patient.id}`,
        `Condition/${problem.id}`,
        `Encounter/${encounter.id}`,
        `Observation/${reading.id}`,
        `DocumentReference/${note.id}`,
      ]),
    );
    expect(new Set(k).size).toBe(k.length);
  });
});
