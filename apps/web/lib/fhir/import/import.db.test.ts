// Runs against a real Postgres only when IMPORT_TEST_DATABASE_URL points at a scratch database
// built with `bun scripts/check-migrations.ts --apply` (+ load-codes, seed-demo). It creates and
// removes imported patients there, so never point it at a shared or deployed database.
//
//   IMPORT_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/import
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { FhirJob } from "@/db/schema/dataExchange";
import type { StepContext } from "../jobs/types";
import { ICD10_CM } from "../systems";
import { FILE_SOURCE_SYSTEM, importedRowId } from "./ids";
import { BROKEN_HEIC, MADE_UP_HEIC_BASE64 } from "./heicSample";
import {
  folderImportStore,
  s3ImportStore,
  setImportStore,
  type ImportObjectStore,
} from "./store";
import {
  FIXTURE_EXPECT,
  FIXTURE_FOLDERS,
  fixtureFiles,
  makeZip,
  unknownCodesBundle,
} from "./testSupport";

const url = process.env.IMPORT_TEST_DATABASE_URL;
// The exported step functions use the app's `db`, which reads DATABASE_URL on first use.
if (url) process.env.DATABASE_URL = url;

const SERVER = "https://emr.example.org";
const ctx = (budgetMs = 60_000): StepContext => ({
  budgetMs,
  now: () => new Date(),
  serverUrl: SERVER,
});

describe.skipIf(!url)("FHIR import on a scratch database", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let storeDir: string;
  let store: ImportObjectStore;
  const uploaded: string[] = [];
  let missionId: string;
  let steps: typeof import("./steps");
  let undo: typeof import("./undo");
  let listItems: typeof import("@/lib/clinical/listItems");
  const jobs: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema });
    storeDir = mkdtempSync(join(tmpdir(), "import-store-"));
    // IMPORT_TEST_S3=1 (with OBJECT_STORAGE_* set) runs the same tests against the bucket.
    store =
      process.env.IMPORT_TEST_S3 === "1"
        ? s3ImportStore()
        : folderImportStore(join(storeDir, "bucket"));
    setImportStore(store);
    steps = await import("./steps");
    undo = await import("./undo");
    listItems = await import("@/lib/clinical/listItems");
    const [mission] = await db
      .select({ id: schema.missions.id })
      .from(schema.missions)
      .limit(1);
    missionId = mission.id;
  });

  afterAll(async () => {
    setImportStore(null);
    for (const key of uploaded) await store.remove(key).catch(() => undefined);
    // A failed test may leave its import behind: undo every job, newest first.
    for (const id of [...jobs].reverse())
      await undo.undoImportJob(db as never, id).catch(() => undefined);
    if (jobs.length)
      await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobs));
    rmSync(storeDir, { recursive: true, force: true });
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  async function upload(name: string, data: Buffer | string): Promise<string> {
    const key = `fhir-import-test/${randomUUID()}/${name}`;
    const local = join(storeDir, randomUUID());
    writeFileSync(local, data);
    await store.upload(key, local, "application/octet-stream");
    uploaded.push(key);
    return key;
  }

  async function exists(key: string): Promise<boolean> {
    try {
      const s = await store.readFrom(key, 0);
      for await (const _ of s) break;
      return true;
    } catch {
      return false;
    }
  }

  async function newJob(
    fileKey: string,
    options: Record<string, unknown> = {},
  ): Promise<FhirJob> {
    const [job] = await db
      .insert(schema.fhirJobs)
      .values({
        kind: "import_file",
        status: "running",
        fileKey,
        options: { missionId, ...options },
      })
      .returning();
    jobs.push(job.id);
    return job;
  }

  /** What the runner does: store cursor, report and status after each step. */
  async function save(
    job: FhirJob,
    result: Awaited<ReturnType<typeof steps.runImportPlan>>,
  ): Promise<FhirJob> {
    const [row] = await db
      .update(schema.fhirJobs)
      .set({
        cursor: result.cursor as Record<string, unknown> | null,
        counts: result.counts,
        report: (result.report ?? job.report) as Record<string, unknown> | null,
        status: result.nextStatus ?? job.status,
      })
      .where(eq(schema.fhirJobs.id, job.id))
      .returning();
    return row;
  }

  async function plan(job: FhirJob) {
    const result = await steps.importPlanStep(job, ctx());
    expect(result.nextStatus).toBe("awaiting_confirmation");
    expect(result.done).toBe(false);
    return { job: await save(job, result as never), result };
  }

  async function applyAll(job: FhirJob, options: Record<string, unknown> = {}) {
    let [row] = await db
      .update(schema.fhirJobs)
      .set({
        status: "applying",
        options: { ...(job.options ?? {}), ...options },
      })
      .where(eq(schema.fhirJobs.id, job.id))
      .returning();
    for (let i = 0; i < 100; i++) {
      const result = await steps.importApplyStep(row, ctx());
      row = await save(row, result as never);
      if (result.done) return { job: row, result };
    }
    throw new Error("apply never finished");
  }

  async function snapshot() {
    const patients = await db
      .select({
        id: schema.patients.id,
        firstName: schema.patients.firstName,
        lastName: schema.patients.lastName,
        dob: schema.patients.dob,
        mrn: schema.patients.mrn,
        missionId: schema.patients.missionId,
        pmhx: schema.patients.pmhx,
        pshx: schema.patients.pshx,
        famhx: schema.patients.famhx,
        allergies: schema.patients.allergies,
        currentMeds: schema.patients.currentMeds,
        prevMeds: schema.patients.prevMeds,
      })
      .from(schema.patients)
      .orderBy(schema.patients.id);
    const items = await db
      .select({
        id: schema.patientListItems.id,
        patientId: schema.patientListItems.patientId,
        kind: schema.patientListItems.kind,
        text: schema.patientListItems.text,
        status: schema.patientListItems.status,
        code: schema.patientListItems.code,
        note: schema.patientListItems.note,
      })
      .from(schema.patientListItems)
      .orderBy(schema.patientListItems.id);
    const count = async (table: string) =>
      Number(
        (
          (await db.execute(sql.raw(`SELECT count(*)::int AS n FROM ${table}`)))
            .rows[0] as { n: number }
        ).n,
      );
    return {
      patients,
      items,
      links: await count("external_identifiers"),
      visits: await count("patient_encounters"),
      observations: await count("patient_observations"),
      notes: await count("notes"),
      practitioners: await count("imported_practitioners"),
      notifications: await count("notifications"),
      deliveries: await count("notification_deliveries").catch(() => 0),
    };
  }

  async function removeKept(patientIds: string[]) {
    if (!patientIds.length) return;
    await db
      .delete(schema.externalIdentifiers)
      .where(inArray(schema.externalIdentifiers.localId, patientIds));
    const itemIds = (
      await db
        .select({ id: schema.patientListItems.id })
        .from(schema.patientListItems)
        .where(inArray(schema.patientListItems.patientId, patientIds))
    ).map((r) => r.id);
    if (itemIds.length) {
      await db
        .delete(schema.externalIdentifiers)
        .where(inArray(schema.externalIdentifiers.localId, itemIds));
    }
    await db
      .delete(schema.patients)
      .where(inArray(schema.patients.id, patientIds));
  }

  for (const folder of FIXTURE_FOLDERS) {
    const expected = FIXTURE_EXPECT[folder];

    test(`${folder}: import, re-import, local edit, undo`, async () => {
      const before = await snapshot();

      // ── First run ──
      const key = await upload("export.zip", makeZip(fixtureFiles(folder)));
      const first = await newJob(key);
      const planned = await plan(first);
      expect(planned.result.report!.byType.Patient.new).toBe(expected.patients);
      const { job: done1, result: applied1 } = await applyAll(planned.job);
      const report1 = applied1.report!;
      expect(report1.byType.Patient.new).toBe(expected.patients);
      const newItems = Object.keys(expected.byType).reduce(
        (n, t) => n + report1.byType[t].new,
        0,
      );
      expect(newItems).toBe(expected.items);
      expect(report1.notTaken).toEqual(expected.notTaken);
      expect(report1.byType.DocumentReference.skipped[0]).toMatchObject({
        code: "sent_from_firstline",
        count: 2,
      });
      expect(
        Object.values(report1.byType).every((t) => t.failed.length === 0),
      ).toBe(true);

      const after1 = await snapshot();
      const created = after1.patients.filter(
        (p) => !before.patients.some((b) => b.id === p.id),
      );
      expect(created.length).toBe(expected.patients);
      expect(
        created.every((p) => p.missionId === missionId && p.mrn !== null),
      ).toBe(true);
      expect(after1.items.length - before.items.length).toBe(expected.items);
      // Phase 4: the fixture's visits and vitals (8.6.0: 2 visits, 10 vitals inside them).
      expect(after1.visits - before.visits).toBe(expected.visits);
      expect(after1.observations - before.observations).toBe(expected.observations);
      expect(report1.byType.Encounter.new).toBe(expected.visits);
      expect(report1.byType.Observation.new).toBe(expected.observations);
      const importedObs = await db
        .select({ encounterId: schema.patientObservations.encounterId, source: schema.patientObservations.source })
        .from(schema.patientObservations)
        .where(inArray(schema.patientObservations.patientId, created.map((p) => p.id)));
      expect(importedObs.every((o) => o.source === "import")).toBe(true);
      if (folder === "openemr-8.6.0") expect(importedObs.every((o) => o.encounterId !== null)).toBe(true);
      expect(after1.notifications).toBe(before.notifications);
      expect(after1.deliveries).toBe(before.deliveries);
      // Summary columns are written from the rows (D5).
      const amira = created.find((p) => p.lastName === "Haddad")!;
      expect(amira.pmhx).toContain(
        folder === "openemr-8.6.0"
          ? "Essential hypertension"
          : "Essential (primary) hypertension",
      );
      // Imported rows: source import; ICD-10 from 7.0.x stored as ICD-10-CM.
      const importedItems = await db
        .select()
        .from(schema.patientListItems)
        .where(
          inArray(
            schema.patientListItems.patientId,
            created.map((p) => p.id),
          ),
        );
      expect(importedItems.every((i) => i.source === "import")).toBe(true);
      if (folder === "openemr-7.0.x") {
        expect(
          importedItems
            .filter((i) => i.code)
            .every((i) => i.codeSystem === ICD10_CM),
        ).toBe(true);
      }
      // The uploaded file stays (the runner deletes it); the staged plan is gone.
      expect(await exists(key)).toBe(true);
      expect(await exists(`${key}.plan.ndjson`)).toBe(false);

      // ── Second run: nothing new ──
      const second = await newJob(
        await upload("export.zip", makeZip(fixtureFiles(folder))),
      );
      const planned2 = await plan(second);
      expect(planned2.result.report!.byType.Patient).toMatchObject({
        new: 0,
        matched: expected.patients,
      });
      const { result: applied2 } = await applyAll(planned2.job);
      expect(applied2.counts.new).toBe(0);
      const after2 = await snapshot();
      expect(after2.patients.length).toBe(after1.patients.length);
      expect(after2.items.length).toBe(after1.items.length);
      expect(after2.visits).toBe(after1.visits);
      expect(after2.observations).toBe(after1.observations);
      expect(after2.links).toBe(after1.links);

      // ── A local edit, then a third run keeps it ──
      const edited = importedItems.find(
        (i) => i.patientId === amira.id && i.kind === "problem",
      )!;
      await listItems.updateListItem(db as never, amira.id, edited.id, {
        note: "Edited in Firstline (made-up)",
      });
      const third = await newJob(
        await upload("export.zip", makeZip(fixtureFiles(folder))),
      );
      const planned3 = await plan(third);
      const kept = Object.values(planned3.result.report!.byType).reduce(
        (n, t) => n + t.changedHereKept,
        0,
      );
      expect(kept).toBeGreaterThanOrEqual(1);
      const { result: applied3 } = await applyAll(planned3.job);
      expect(applied3.counts.new).toBe(0);
      const [stillEdited] = await db
        .select({ note: schema.patientListItems.note })
        .from(schema.patientListItems)
        .where(eq(schema.patientListItems.id, edited.id));
      expect(stillEdited.note).toBe("Edited in Firstline (made-up)");

      // ── Undo the first run ──
      const undone = await steps.undoImport(done1.id);
      expect(undone.removed.Patient).toBe(expected.patients - 1);
      expect(
        Object.entries(undone.removed)
          .filter(([t]) => t !== "Patient")
          .reduce((n, [, v]) => n + v, 0),
      ).toBe(expected.items - 1 + expected.visits + expected.observations);
      expect(undone.removed.Encounter).toBe(expected.visits);
      expect(undone.removed.Observation).toBe(expected.observations);
      expect(undone.kept).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: "Condition:edited_here", count: 1 }),
          expect.objectContaining({
            code: "Patient:has_other_records",
            count: 1,
          }),
        ]),
      );
      expect(JSON.stringify(undone)).not.toContain("Haddad");

      const after = await snapshot();
      // As before, except the edited item and the patient that holds it.
      expect(after.patients.filter((p) => p.id !== amira.id)).toEqual(
        before.patients,
      );
      expect(after.items.filter((i) => i.id !== edited.id)).toEqual(
        before.items,
      );
      expect(after.items.find((i) => i.id === edited.id)?.note).toBe(
        "Edited in Firstline (made-up)",
      );
      expect(after.notifications).toBe(before.notifications);
      expect(after.visits).toBe(before.visits);
      expect(after.observations).toBe(before.observations);
      // The kept patient's summary now lists only the kept item.
      const keptPatient = after.patients.find((p) => p.id === amira.id)!;
      expect(keptPatient.pmhx?.split("\n").length).toBe(1);

      await removeKept([amira.id]);
      const clean = await snapshot();
      expect(clean.patients).toEqual(before.patients);
      expect(clean.items).toEqual(before.items);
      expect(clean.links).toBe(before.links);
    }, 60_000);

    test(`${folder}: a crash after a committed batch, then a rerun, gives the same result`, async () => {
      const before = await snapshot();
      const job = await newJob(
        await upload(
          "export.ndjson",
          fixtureFiles(folder)
            .filter((f) => f.name.endsWith(".ndjson"))
            .map((f) => f.data)
            .join(""),
        ),
      );
      const planned = await plan(job);
      let row = await db
        .update(schema.fhirJobs)
        .set({ status: "applying" })
        .where(eq(schema.fhirJobs.id, planned.job.id))
        .returning()
        .then((r) => r[0]);

      // Small batches and no time budget: one batch per step.
      const step1 = await steps.runImportApply(
        db as never,
        row,
        ctx(0),
        store,
        7,
      );
      row = await save(row, step1 as never);
      const step2 = await steps.runImportApply(
        db as never,
        row,
        ctx(0),
        store,
        7,
      );
      expect(step2.done).toBe(false);
      // "Crash": step 2 committed its batch but its cursor was never saved. Continue from step 1.
      let result = step2;
      for (let i = 0; i < 200; i++) {
        result = await steps.runImportApply(db as never, row, ctx(0), store, 7);
        row = await save(row, result as never);
        if (result.done) break;
      }
      expect(result.done).toBe(true);
      const report = result.report!;
      expect(report.byType.Patient.new).toBe(expected.patients);
      expect(
        Object.keys(expected.byType).reduce(
          (n, t) => n + report.byType[t].new,
          0,
        ),
      ).toBe(expected.items);

      const after = await snapshot();
      expect(after.patients.length - before.patients.length).toBe(
        expected.patients,
      );
      expect(after.items.length - before.items.length).toBe(expected.items);
      const links = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.externalIdentifiers)
        .where(eq(schema.externalIdentifiers.createdByJobId, row.id));
      // One link per patient, per record number, per item, visit and vital (the source is the
      // file's Organization, so OpenEMR's record numbers are kept).
      expect(links[0].n).toBe(
        expected.patients * 2 + expected.items + expected.visits + expected.observations,
      );
      expect(after.visits - before.visits).toBe(expected.visits);
      expect(after.observations - before.observations).toBe(expected.observations);

      const undone = await undo.undoImportJob(db as never, row.id);
      expect(undone.kept).toEqual([]);
      const clean = await snapshot();
      expect(clean.patients).toEqual(before.patients);
      expect(clean.items).toEqual(before.items);
      expect(clean.links).toBe(before.links);
      expect(clean.visits).toBe(before.visits);
      expect(clean.observations).toBe(before.observations);
    }, 60_000);
  }

  test("8.6.0 then 7.0.x: the same people are possible duplicates; merge attaches records, undo keeps patients", async () => {
    const before = await snapshot();
    const a = await newJob(
      await upload("a.zip", makeZip(fixtureFiles("openemr-8.6.0"))),
    );
    const { job: doneA } = await applyAll((await plan(a)).job);

    const b = await newJob(
      await upload("b.zip", makeZip(fixtureFiles("openemr-7.0.x"))),
    );
    const plannedB = await plan(b);
    const dups = plannedB.result.report!.possibleDuplicates!;
    expect(plannedB.result.report!.byType.Patient).toMatchObject({
      new: 0,
      possibleDuplicate: 10,
    });
    expect(dups.length).toBe(10);
    // Content-light labels: position, initials, birth year; the chart's record number.
    for (const d of dups) {
      expect(d.incomingLabel).toMatch(/^Patient \d+ in the file: \p{Lu}\. \p{Lu}\., born \d{4}$/u);
      expect(d.existingLabel).toMatch(/^record no\. \d{6}$/);
    }
    expect(plannedB.result.report!.source).toEqual({
      system: expect.stringContaining("organization:"),
      name: "Your Clinic Name Here",
    });
    const decisions = dups.map((d) => ({
      incomingKey: d.incomingKey,
      decision: "merge" as const,
    }));
    const { job: doneB, result: appliedB } = await applyAll(plannedB.job, {
      decisions,
    });
    expect(appliedB.report!.byType.Patient).toMatchObject({
      new: 0,
      matched: 10,
    });
    // Medicines are new (8.6.0 has none); problems typed the same way are already on the chart.
    expect(appliedB.report!.byType.MedicationRequest.new).toBe(20);
    const addedToCharts = Object.entries(appliedB.report!.byType)
      .filter(([type]) => type !== "Patient" && type !== "Practitioner")
      .reduce((n, [, r]) => n + r.new, 0);
    expect(appliedB.report!.merged).toEqual({ patients: 10, records: addedToCharts });
    expect(appliedB.report!.source?.name).toBe("Your Clinic Name Here");
    const afterB = await snapshot();
    expect(afterB.patients.length - before.patients.length).toBe(10);

    const undoneB = await steps.undoImport(doneB.id);
    expect(undoneB.removed.Patient).toBeUndefined();
    const afterUndoB = await snapshot();
    expect(afterUndoB.patients.length - before.patients.length).toBe(10);
    // Back to exactly what import A left.
    const linksB = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.externalIdentifiers)
      .where(eq(schema.externalIdentifiers.createdByJobId, doneB.id));
    expect(linksB[0].n).toBe(0);

    const undoneA = await steps.undoImport(doneA.id);
    expect(undoneA.removed.Patient).toBe(10);
    const clean = await snapshot();
    expect(clean.patients).toEqual(before.patients);
    expect(clean.items).toEqual(before.items);
    expect(clean.links).toBe(before.links);
    expect(clean.notifications).toBe(before.notifications);
  }, 60_000);

  test("two incoming patients merged into the same existing one: the second fails with a reason", async () => {
    const before = await snapshot();
    const [gul] = await db
      .select({
        id: schema.patients.id,
        items: schema.patients.pmhx,
        // The seed gives this patient an age, so the date of birth moves with the year. It is
        // read here the way the import's own check reads it (facts.ts), not written as a year.
        born: sql<string>`to_char(date_trunc('day', (${schema.patients.dob} AT TIME ZONE 'UTC') + interval '12 hours'), 'YYYY-MM-DD')`,
      })
      .from(schema.patients)
      .where(
        and(
          eq(schema.patients.firstName, "Gul"),
          eq(schema.patients.lastName, "Rahimi"),
        ),
      );
    const person = (id: string) => ({
      resourceType: "Patient",
      id,
      name: [{ use: "official", family: "Rahimi", given: ["Gul"] }],
      birthDate: gul.born,
    });
    const bundle = {
      resourceType: "Bundle",
      type: "collection",
      entry: [
        { resource: person("twin-a") },
        { resource: person("twin-b") },
        {
          resource: {
            resourceType: "Condition",
            id: "twin-b-c",
            subject: { reference: "Patient/twin-b" },
            code: { text: "Made-up problem" },
          },
        },
      ],
    };
    const job = await newJob(
      await upload("twins.json", JSON.stringify(bundle)),
    );
    const planned = await plan(job);
    expect(
      planned.result.report!.possibleDuplicates!.map(
        (d) => d.existingPatientId,
      ),
    ).toEqual([gul.id, gul.id]);
    const decisions = ["twin-a", "twin-b"].map((incomingKey) => ({
      incomingKey,
      decision: "merge",
    }));
    const { job: done, result } = await applyAll(planned.job, { decisions });
    expect(result.report!.byType.Patient).toMatchObject({
      matched: 1,
      failed: [
        { code: "link_conflict", message: "Couldn't be saved", count: 1 },
      ],
    });
    expect(result.report!.byType.Condition.skipped).toEqual([
      {
        code: "patient_not_imported",
        message: "Its patient isn't part of this import",
        count: 1,
      },
    ]);
    await steps.undoImport(done.id);
    const clean = await snapshot();
    expect(clean.patients).toEqual(before.patients);
    expect(clean.items).toEqual(before.items);
    expect(clean.links).toBe(before.links);
  }, 60_000);

  test("1-patient Bundle with unknown code systems keeps the codes; author named; staff listed, not users", async () => {
    const before = await snapshot();
    const users = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.users);
    const patientExternalId = randomUUID();
    const job = await newJob(
      await upload(
        "bundle.json",
        JSON.stringify(unknownCodesBundle(patientExternalId), null, 2),
      ),
    );
    const planned = await plan(job);
    expect(planned.result.report!.notTaken).toEqual({ Immunization: 1 });
    const { job: done } = await applyAll(planned.job);

    // The patient is found through the link the job wrote.
    const [link] = await db
      .select({ localId: schema.externalIdentifiers.localId })
      .from(schema.externalIdentifiers)
      .where(
        and(
          eq(schema.externalIdentifiers.createdByJobId, done.id),
          eq(schema.externalIdentifiers.resourceType, "Patient"),
        ),
      );
    const pid = link.localId;
    expect(pid).toBe(importedRowId(done.id, "Patient", patientExternalId));
    const [row] = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, pid));
    expect(row).toMatchObject({
      firstName: "Una",
      lastName: "Testperson",
      dob: null,
      gender: null,
      missionId,
    });
    const items = await db
      .select()
      .from(schema.patientListItems)
      .where(eq(schema.patientListItems.patientId, pid));
    const codes = items.map((i) => [i.kind, i.codeSystem, i.code]).sort();
    expect(codes).toEqual(
      [
        ["allergy", "urn:oid:1.2.3.4.5", "X1"],
        ["family_history", "http://example.org/fh", "F1"],
        ["medication", "http://example.org/drugs", "D-9"],
        [
          "problem",
          "http://example.org/fhir/CodeSystem/local-problems",
          "LP-77",
        ],
        ["problem", "http://snomed.info/sct", "38341003"],
      ].sort(),
    );
    expect(items.find((i) => i.code === "LP-77")?.recordedByName).toBe(
      "Dr. Made Up",
    );
    expect(items.find((i) => i.code === "X1")).toMatchObject({
      reaction: "Rash",
      severity: "mild",
    });
    const [practitioner] = await db
      .select()
      .from(schema.importedPractitioners)
      .where(eq(schema.importedPractitioners.createdByJobId, done.id));
    expect(practitioner).toMatchObject({
      name: "Dr. Made Up",
      recordCount: 1,
      linkedUserId: null,
    });
    const usersAfter = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.users);
    expect(usersAfter[0].n).toBe(users[0].n);

    const undone = await steps.undoImport(done.id);
    expect(undone.removed).toMatchObject({ Patient: 1, Practitioner: 1 });
    const clean = await snapshot();
    expect(clean.patients).toEqual(before.patients);
    expect(clean.items).toEqual(before.items);
    expect(clean.practitioners).toBe(before.practitioners);
    expect(clean.notifications).toBe(before.notifications);
  }, 60_000);

  test("a visit with a vital and a clinical note: imported inside the visit; undo keeps a visit used since", async () => {
    const before = await snapshot();
    const pid = randomUUID();
    const encId = randomUUID();
    const bundle = {
      resourceType: "Bundle",
      type: "collection",
      entry: [
        { resourceType: "Organization", id: randomUUID(), name: "Made-up clinic" },
        {
          resourceType: "Patient",
          id: pid,
          name: [{ use: "official", family: "Zzvisit", given: ["Una"] }],
          gender: "female",
          birthDate: "1971-02-03",
        },
        {
          resourceType: "Encounter",
          id: encId,
          status: "finished",
          class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
          subject: { reference: `Patient/${pid}` },
          participant: [{ individual: { display: "Dr. Made Up" } }],
          period: { start: "2026-11-20T09:00:00Z", end: "2026-11-20T09:30:00Z" },
          reasonCode: [{ text: "Check-up (made-up)" }],
        },
        {
          resourceType: "Observation",
          id: randomUUID(),
          status: "final",
          category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "vital-signs" }] }],
          code: { coding: [{ system: "http://loinc.org", code: "8867-4", display: "Heart rate" }] },
          subject: { reference: `Patient/${pid}` },
          encounter: { reference: `Encounter/${encId}` },
          effectiveDateTime: "2026-11-20T09:05:00Z",
          valueQuantity: { value: 71, unit: "/min", system: "http://unitsofmeasure.org", code: "/min" },
        },
        {
          resourceType: "Observation",
          id: randomUUID(),
          status: "final",
          category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "laboratory" }] }],
          code: { text: "Ferritin" },
          subject: { reference: `Patient/${pid}` },
          effectiveDateTime: "2026-11-19T08:00:00Z",
          valueQuantity: { value: 40, unit: "ng/mL", system: "http://unitsofmeasure.org", code: "ng/mL" },
        },
        {
          resourceType: "DocumentReference",
          id: randomUUID(),
          status: "current",
          type: { text: "Progress note" },
          subject: { reference: `Patient/${pid}` },
          date: "2026-11-20T09:20:00Z",
          author: [{ display: "Dr. Made Up" }],
          context: { encounter: [{ reference: `Encounter/${encId}` }] },
          content: [{ attachment: { contentType: "text/plain", data: Buffer.from("Doing well (made-up).").toString("base64") } }],
        },
      ].map((resource) => ({ resource })),
    };
    const job = await newJob(await upload("visit.json", JSON.stringify(bundle)));
    const planned = await plan(job);
    expect(planned.result.report!.byType.Encounter.new).toBe(1);
    expect(planned.result.report!.byType.Observation.new).toBe(2);
    expect(planned.result.report!.byType.DocumentReference.new).toBe(1);
    const { job: done } = await applyAll(planned.job);
    const patientId = importedRowId(done.id, "Patient", pid);
    const visitId = importedRowId(done.id, "Encounter", encId);
    const [visit] = await db.select().from(schema.patientEncounters).where(eq(schema.patientEncounters.id, visitId));
    expect(visit).toMatchObject({
      patientId,
      class: "AMB",
      status: "finished",
      source: "import",
      reasonText: "Check-up (made-up)",
      recordedByName: "Dr. Made Up",
    });
    const obs = await db.select().from(schema.patientObservations).where(eq(schema.patientObservations.patientId, patientId));
    expect(obs.find((o) => o.code === "8867-4")).toMatchObject({ encounterId: visitId, valueNum: 71, unit: "/min" });
    // A lab without a visit in the file is kept without one.
    expect(obs.find((o) => o.text === "Ferritin")).toMatchObject({ category: "laboratory", encounterId: null });
    const [note] = await db.select().from(schema.notes).where(eq(schema.notes.patientId, patientId));
    expect(note).toMatchObject({
      noteType: "blank",
      draft: false,
      encounterId: visitId,
      authorName: "Dr. Made Up",
      content: { noteField: "Progress note\n\nDoing well (made-up)." },
    });

    // A re-import matches everything.
    const again = await newJob(await upload("visit.json", JSON.stringify(bundle)));
    const { result: applied2 } = await applyAll((await plan(again)).job);
    expect(applied2.counts.new).toBe(0);
    expect(applied2.report!.byType.Encounter.matched).toBe(1);
    expect(applied2.report!.byType.DocumentReference.matched).toBe(1);

    // A vital added in Firstline to the imported visit: undo keeps the visit and the patient.
    const added = randomUUID();
    await db.insert(schema.patientObservations).values({
      id: added,
      patientId,
      encounterId: visitId,
      category: "vital_signs",
      codeSystem: "http://loinc.org",
      code: "8310-5",
      text: "Temperature",
      valueNum: 37.1,
      unit: "Cel",
      effectiveAt: new Date("2026-11-20T09:10:00Z"),
    });
    const undone = await steps.undoImport(done.id);
    expect(undone.removed).toMatchObject({ Observation: 2, DocumentReference: 1 });
    expect(undone.removed.Encounter).toBeUndefined();
    expect(undone.kept).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "Encounter:has_other_records", count: 1 }),
        expect.objectContaining({ code: "Patient:has_other_records", count: 1 }),
      ]),
    );
    const left = await db.select({ id: schema.patientObservations.id }).from(schema.patientObservations).where(eq(schema.patientObservations.patientId, patientId));
    expect(left.map((r) => r.id)).toEqual([added]);
    expect(await db.select().from(schema.notes).where(eq(schema.notes.patientId, patientId))).toEqual([]);

    // Remove what the test kept, then everything is as before.
    await db.delete(schema.externalIdentifiers).where(eq(schema.externalIdentifiers.createdByJobId, done.id));
    await db.delete(schema.patients).where(eq(schema.patients.id, patientId));
    const clean = await snapshot();
    expect(clean.patients).toEqual(before.patients);
    expect(clean.visits).toBe(before.visits);
    expect(clean.observations).toBe(before.observations);
    expect(clean.notes).toBe(before.notes);
    expect(clean.links).toBe(before.links);
  }, 60_000);

  test("PDFs and images inline: patient files with their objects; a re-import adds none; undo removes both", async () => {
    const before = await snapshot();
    const mediaBefore = Number(
      ((await db.execute(sql`SELECT count(*)::int AS n FROM patient_media`)).rows[0] as { n: number }).n,
    );
    const pid = randomUUID();
    const pdf = Buffer.from("%PDF-1.4\n% made-up test file\n");
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
    // An iPhone photo (Q104): converted to JPEG on the way in; a broken one is left out with why.
    const heic = Buffer.from(MADE_UP_HEIC_BASE64, "base64");
    const doc = (id: string, bytes: Buffer, contentType: string) => ({
      resourceType: "DocumentReference",
      id,
      status: "current",
      subject: { reference: `Patient/${pid}` },
      date: "2026-11-21T08:00:00Z",
      content: [{ attachment: { contentType, data: bytes.toString("base64"), title: "made-up" } }],
    });
    const [pdfId, jpgId, fakeId, heicId, brokenId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const bundle = {
      resourceType: "Bundle",
      type: "collection",
      entry: [
        { resourceType: "Organization", id: randomUUID(), name: "Made-up clinic" },
        { resourceType: "Patient", id: pid, name: [{ use: "official", family: "Zzfiles", given: ["Ida"] }], gender: "female", birthDate: "1980-04-05" },
        doc(pdfId, pdf, "application/pdf"),
        doc(jpgId, jpeg, "application/octet-stream"),
        doc(fakeId, Buffer.from("<html>not a pdf</html>"), "application/pdf"),
        doc(heicId, heic, "image/heic"),
        doc(brokenId, BROKEN_HEIC, "image/heic"),
      ].map((resource) => ({ resource })),
    };
    const job = await newJob(await upload("files.json", JSON.stringify(bundle)));
    const planned = await plan(job);
    expect(planned.result.report!.byType.PatientFile).toMatchObject({ new: 3, matched: 0 });
    expect(planned.result.report!.byType.PatientFile.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "file_type", count: 1 }),
        expect.objectContaining({ code: "file_heic_not_converted", count: 1 }),
      ]),
    );
    expect(planned.result.report!.byType.PatientFile.skipped).toHaveLength(2);
    expect(planned.result.report!.notes).toContain("Some iPhone photos (HEIC) were converted to JPEG. (1)");
    // The staged plan holds keys, not bytes.
    const stagedText = await (async () => {
      const chunks: Buffer[] = [];
      for await (const c of await store.readFrom(`${job.fileKey}.plan.ndjson`, 0)) chunks.push(Buffer.from(c));
      return Buffer.concat(chunks).toString("utf8");
    })();
    expect(stagedText).not.toContain(pdf.toString("base64"));
    expect(stagedText).toContain(".files/");

    const { job: done, result } = await applyAll(planned.job);
    expect(result.report!.byType.PatientFile.new).toBe(3);
    expect(result.report!.notes).toContain("Some iPhone photos (HEIC) were converted to JPEG. (1)");
    const patientId = importedRowId(done.id, "Patient", pid);
    const media = await db.select().from(schema.patientMedia).where(eq(schema.patientMedia.patientId, patientId));
    expect(media).toHaveLength(3);
    const byId = new Map(media.map((m) => [m.id, m]));
    const pdfRow = byId.get(importedRowId(done.id, "DocumentReference", pdfId))!;
    const jpgRow = byId.get(importedRowId(done.id, "DocumentReference", jpgId))!;
    const heicRow = byId.get(importedRowId(done.id, "DocumentReference", heicId))!;
    expect(pdfRow).toMatchObject({ contentType: "application/pdf", source: "import" });
    expect(jpgRow).toMatchObject({ contentType: "image/jpeg", source: "import" });
    expect(heicRow).toMatchObject({ contentType: "image/jpeg", source: "import" });
    expect(pdfRow.url).toMatch(new RegExp(`/patient-media/${patientId}/openemr-${pdfRow.id}\\.pdf$`));
    expect(jpgRow.url.endsWith(".jpg")).toBe(true);
    expect(heicRow.url).toMatch(new RegExp(`/patient-media/${patientId}/openemr-${heicRow.id}\\.jpg$`));
    for (const m of media) expect(await exists(m.url)).toBe(true);
    const read = async (key: string) => {
      const out: Buffer[] = [];
      for await (const c of await store.readFrom(key, 0)) out.push(Buffer.from(c));
      return Buffer.concat(out);
    };
    expect((await read(pdfRow.url)).equals(pdf)).toBe(true);
    // The stored photo is the JPEG, not the HEIC.
    const storedPhoto = await read(heicRow.url);
    expect([...storedPhoto.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    const links = await db
      .select()
      .from(schema.externalIdentifiers)
      .where(and(eq(schema.externalIdentifiers.createdByJobId, done.id), eq(schema.externalIdentifiers.resourceType, "DocumentReference")));
    expect(links.map((l) => l.externalId).sort()).toEqual([pdfId, jpgId, heicId].sort());

    // A re-import adds nothing: the same document ids are already here.
    const again = await newJob(await upload("files.json", JSON.stringify(bundle)));
    const { job: done2, result: applied2 } = await applyAll((await plan(again)).job);
    expect(applied2.counts.new).toBe(0);
    expect(applied2.report!.byType.PatientFile.matched).toBe(3);
    expect(applied2.report!.notes ?? []).not.toContain("Some iPhone photos (HEIC) were converted to JPEG. (1)");
    expect(await db.select().from(schema.patientMedia).where(eq(schema.patientMedia.patientId, patientId))).toHaveLength(3);
    await steps.undoImport(done2.id);

    // Undo removes the files, their objects and the patient.
    const undone = await steps.undoImport(done.id);
    expect(undone.removed).toMatchObject({ PatientFile: 3, Patient: 1 });
    expect(undone.kept).toEqual([]);
    for (const m of media) expect(await exists(m.url)).toBe(false);
    const after = await snapshot();
    expect(after.patients).toEqual(before.patients);
    expect(after.links).toBe(before.links);
    const mediaAfter = Number(
      ((await db.execute(sql`SELECT count(*)::int AS n FROM patient_media`)).rows[0] as { n: number }).n,
    );
    expect(mediaAfter).toBe(mediaBefore);
  }, 60_000);

  test("a pull after a send: OpenEMR's valued SpO2 twin is the reading Firstline sent (V27)", async () => {
    const before = await snapshot();
    const orgId = randomUUID();
    const system = `${FILE_SOURCE_SYSTEM}:organization:${orgId}`;
    const [sendJob] = await db.insert(schema.fhirJobs).values({ kind: "send", status: "done" }).returning();
    const patientId = randomUUID();
    const visitId = randomUUID();
    const spo2Id = randomUUID();
    const pulseId = randomUUID();
    await db.insert(schema.patients).values({ id: patientId, firstName: "Ida", lastName: "Zzspotwin" });
    await db.insert(schema.patientEncounters).values({
      id: visitId,
      patientId,
      class: "AMB",
      status: "finished",
      startAt: new Date("2026-11-21T10:00:00Z"),
    });
    const vital = { patientId, encounterId: visitId, category: "vital_signs" as const, codeSystem: "http://loinc.org" };
    // Firstline keeps milliseconds; OpenEMR answers whole seconds.
    const takenAt = new Date("2026-11-21T10:05:30.640Z");
    await db.insert(schema.patientObservations).values([
      { ...vital, id: spo2Id, code: "59408-5", text: "SpO2", valueNum: 97, unit: "%", effectiveAt: takenAt },
      { ...vital, id: pulseId, code: "8867-4", text: "Pulse", valueNum: 72, unit: "/min", effectiveAt: takenAt },
    ]);
    const ext = { patient: randomUUID(), visit: randomUUID(), bare: randomUUID(), valued: randomUUID(), pulse: randomUUID() };
    const link = (resourceType: string, externalId: string, localId: string) => ({
      system,
      resourceType,
      externalId,
      localId,
      createdByJobId: sendJob.id,
      lastSyncedAt: new Date(Date.now() + 60_000),
    });
    // What the send links: the patient, the visit, the pulse and the SpO2 id OpenEMR answered
    // the create with (the 59408-5 one, which reads back without a value).
    await db.insert(schema.externalIdentifiers).values([
      link("Patient", ext.patient, patientId),
      link("Encounter", ext.visit, visitId),
      link("Observation", ext.bare, spo2Id),
      link("Observation", ext.pulse, pulseId),
    ]);

    const vitals = [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "vital-signs" }] }];
    const spo2Code = {
      text: "oxygen_saturation",
      coding: [
        { system: "http://loinc.org", code: "2708-6" },
        { system: "http://loinc.org", code: "59408-5" },
      ],
    };
    const common = {
      resourceType: "Observation",
      status: "final",
      category: vitals,
      subject: { reference: `Patient/${ext.patient}` },
      encounter: { reference: `Encounter/${ext.visit}` },
      effectiveDateTime: "2026-11-21T10:05:30+00:00",
    };
    const absent = { coding: [{ code: "unknown" }] };
    const bundle = {
      resourceType: "Bundle",
      type: "collection",
      entry: [
        { resourceType: "Organization", id: orgId, name: "Made-up OpenEMR clinic" },
        {
          resourceType: "Patient",
          id: ext.patient,
          name: [{ use: "official", family: "Zzspotwin", given: ["Ida"] }],
          gender: "female",
          birthDate: "1980-04-05",
        },
        {
          resourceType: "Encounter",
          id: ext.visit,
          status: "finished",
          class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
          subject: { reference: `Patient/${ext.patient}` },
          period: { start: "2026-11-21T10:00:00Z" },
        },
        // The 2708-6 twin: carries the value, has no link.
        { ...common, id: ext.valued, code: spo2Code, valueQuantity: { value: 97, unit: "%", system: "http://unitsofmeasure.org", code: "%" } },
        // The linked 59408-5 twin: no value.
        { ...common, id: ext.bare, code: spo2Code, component: [{ code: { coding: [{ system: "http://loinc.org", code: "3151-8" }] }, dataAbsentReason: absent }] },
        { ...common, id: ext.pulse, code: { coding: [{ system: "http://loinc.org", code: "8867-4" }] }, valueQuantity: { value: 72, unit: "/min" } },
        // A reading taken in OpenEMR a minute later: really new.
        { ...common, id: randomUUID(), code: spo2Code, effectiveDateTime: "2026-11-21T10:06:30+00:00", valueQuantity: { value: 95, unit: "%" } },
      ].map((resource) => ({ resource })),
    };

    try {
      const job = await newJob(await upload("pull.json", JSON.stringify(bundle)));
      const planned = await plan(job);
      const obsReport = planned.result.report!.byType.Observation;
      expect(obsReport).toMatchObject({ new: 1, matched: 2 });
      expect(obsReport.skipped).toEqual([expect.objectContaining({ code: "no_value", count: 1 })]);
      expect(planned.result.report!.byType.Patient).toMatchObject({ new: 0, matched: 1 });
      const { job: done } = await applyAll(planned.job);
      const rows = await db
        .select({
          code: schema.patientObservations.code,
          valueNum: schema.patientObservations.valueNum,
          source: schema.patientObservations.source,
        })
        .from(schema.patientObservations)
        .where(eq(schema.patientObservations.patientId, patientId));
      // The sent 97 stays one row; only OpenEMR's own later 95 is added.
      expect(rows.filter((r) => r.code === "59408-5" && Number(r.valueNum) === 97)).toHaveLength(1);
      expect(rows.filter((r) => r.source === "import").map((r) => Number(r.valueNum))).toEqual([95]);
      expect(rows).toHaveLength(3);
      await steps.undoImport(done.id);
      const left = await db
        .select({ id: schema.patientObservations.id })
        .from(schema.patientObservations)
        .where(eq(schema.patientObservations.patientId, patientId));
      expect(left.map((r) => r.id).sort()).toEqual([spo2Id, pulseId].sort());
    } finally {
      await db.delete(schema.externalIdentifiers).where(eq(schema.externalIdentifiers.createdByJobId, sendJob.id));
      await db.delete(schema.patients).where(eq(schema.patients.id, patientId));
      await db.delete(schema.fhirJobs).where(eq(schema.fhirJobs.id, sendJob.id));
    }
    const clean = await snapshot();
    expect(clean.patients).toEqual(before.patients);
    expect(clean.visits).toBe(before.visits);
    expect(clean.observations).toBe(before.observations);
    expect(clean.links).toBe(before.links);
  }, 60_000);
});
