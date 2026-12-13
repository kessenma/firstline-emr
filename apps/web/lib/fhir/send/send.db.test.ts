// The send job against a real Postgres and the in-memory OpenEMR (fakeOpenEmr.ts). Runs only when
// SEND_TEST_DATABASE_URL points at a scratch database built with `bun scripts/check-migrations.ts
// --apply` and `bun scripts/seed-demo.ts`. It adds a made-up connection and made-up patients and
// removes them again, so never point it at a shared or deployed database (it refuses to run when
// a connection already exists).
//
//   SEND_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/send
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { FhirJob } from "@/db/schema/dataExchange";
import { RemoteError } from "../remote/types";
import type { JobReport } from "../jobs/types";
import type { JobsDb, RunnerDeps } from "../jobs/runner";
import type { StepRegistry } from "../jobs/registry";
import { FakeOpenEmr } from "./fakeOpenEmr";
import { ITEM_REASONS, STOP_MESSAGES } from "./execute";
import { PLAN_REASONS } from "./plan";
import { READINESS_REASONS } from "./readiness";
import { PAUSE_NOTE } from "./step";
import { notesNotYetSent, surgeryNotYetSent } from "./stubs";
import { summaryLocalId } from "./summary";
import type { SendCursor } from "./types";

const url = process.env.SEND_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const BASE = "https://openemr.test.example/apis/default/fhir";

describe.skipIf(!url)("send job on a scratch database", () => {
  let pool: Pool;
  let db: JobsDb;
  let runner: typeof import("../jobs/runner");
  let job: typeof import("./job");
  let stepMod: typeof import("./step");
  let adminId: string;
  let connectionId: string;
  const patientIds: string[] = [];
  const jobIds: string[] = [];
  let emr: FakeOpenEmr;
  // Ahead of the database clock, which stamps the rows these tests insert.
  let clock = Date.now() + 60_000;
  const now = () => new Date(clock);

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 4 });
    db = drizzle(pool, { schema }) as unknown as JobsDb;
    runner = await import("../jobs/runner");
    job = await import("./job");
    stepMod = await import("./step");
    const existing = await db.select().from(schema.fhirConnections).limit(1);
    if (existing.length) throw new Error("A connection exists in this database; use a scratch database");
    const [admin] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, "amira@demo.firstline.local")).limit(1);
    adminId = admin.id;
    const [c] = await db
      .insert(schema.fhirConnections)
      .values({ baseUrl: `${BASE}/`, refreshTokenEnc: "test-placeholder", createdById: adminId })
      .returning();
    connectionId = c.id;
    emr = new FakeOpenEmr({ clock: now });
  });

  afterAll(async () => {
    if (jobIds.length) {
      await db.delete(schema.dataExchangeLog).where(inArray(schema.dataExchangeLog.jobId, jobIds));
      await db.delete(schema.externalIdentifiers).where(inArray(schema.externalIdentifiers.createdByJobId, jobIds));
      await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    }
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    if (connectionId) await db.delete(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  async function newPatient(over: Partial<typeof schema.patients.$inferInsert> = {}) {
    const [p] = await db
      .insert(schema.patients)
      .values({
        firstName: "Made",
        lastName: "Upperson",
        gender: "Female",
        dob: new Date("1985-03-04T00:00:00.000Z"),
        phone: { countryCode: "+1", phoneNumber: "5550101" },
        diagnosis: "Made-up diagnosis",
        ...over,
      })
      .returning();
    patientIds.push(p.id);
    const items = await db
      .insert(schema.patientListItems)
      .values([
        { patientId: p.id, kind: "problem", text: "Made-up problem" },
        { patientId: p.id, kind: "allergy", text: "Made-up allergen", reaction: "Rash", startDate: "2011-02-03" },
        { patientId: p.id, kind: "medication", text: "Made-up medicine", doseText: "1 tab" },
        { patientId: p.id, kind: "family_history", text: "Made-up relative item" },
      ])
      .returning();
    return { patient: p, items };
  }

  function deps(): RunnerDeps {
    const none = async () => {
      throw new Error("unexpected step");
    };
    const steps: StepRegistry = {
      exportAll: none,
      importPlan: none,
      importApply: none,
      send: stepMod.makeSendStep({
        db,
        clients: async () => ({ fhir: emr, api: emr }),
        sendNotes: notesNotYetSent,
        sendSurgery: surgeryNotYetSent,
        sleep: async () => undefined,
      }) as never,
    };
    return { db, steps, serverUrl: "https://firstline.example.org", budgetMs: 60_000, now };
  }

  async function send(ids: string[], overwrite = false): Promise<FhirJob> {
    const view = await job.createSendJob({ userId: adminId, name: "Admin" }, { selection: { patientIds: ids }, overwrite }, db);
    jobIds.push(view.id);
    return runAll(view.id);
  }

  async function runAll(id: string): Promise<FhirJob> {
    for (let i = 0; i < 50; i++) {
      const r = await runner.stepJob(id, deps());
      if (!r) throw new Error("no job");
      if (r.job.status !== "running" && r.job.status !== "queued") return r.job;
      if ((r.job.cursor as SendCursor | null)?.pausedUntil) return r.job;
    }
    throw new Error("send never finished");
  }

  const reportOf = (j: FhirJob) => j.report as unknown as JobReport;
  const links = (localIds: string[]) =>
    db.select().from(schema.externalIdentifiers).where(and(eq(schema.externalIdentifiers.system, BASE), inArray(schema.externalIdentifiers.localId, localIds)));

  test("two patients: created, linked with pid and version, logged per patient; again: no duplicates", async () => {
    const a = await newPatient();
    const b = await newPatient({ firstName: "Other", lastName: "Madeup" });
    const done = await send([a.patient.id, b.patient.id]);
    expect(done.status).toBe("done");
    const report = reportOf(done);
    expect(report.send).toHaveLength(2);
    expect(report.send![0].items.map((i) => `${i.kind}:${i.outcome}`)).toEqual([
      "patient:created",
      "diagnosis:created",
      "problem:created",
      "allergy:created",
      "medication:created",
      "summary:created",
    ]);
    expect(report.notes?.[0]).toContain("4 problems had no start date") // problem + diagnosis each;
    expect(done.counts).toMatchObject({ patients: 2, patientsDone: 2, created: 12 });
    // The family history went in the Firstline summary document (Q17): one copy, its content
    // hash stored on the link.
    const summaryId = summaryLocalId(a.patient.id);
    const [sl] = await links([summaryId]);
    expect(sl).toMatchObject({ resourceType: "DocumentReference", createdByJobId: done.id, externalAltId: expect.stringMatching(/^Firstline summary \d{4}-\d{2}-\d{2} v1\.txt$/) });
    expect(sl.externalVersion).toMatch(/^s1:[0-9a-f]{64}$/);
    const uploadsAfterFirst = emr.count("uploadDocument");
    expect(uploadsAfterFirst).toBe(2);
    const pl = await links([a.patient.id]);
    expect(pl).toHaveLength(1);
    expect(pl[0]).toMatchObject({ resourceType: "Patient", externalAltId: expect.any(String), createdByJobId: done.id });
    expect(pl[0].externalVersion).toBe(emr.get("Patient", pl[0].externalId)!.lastUpdated);
    const logs = await db.select().from(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.jobId, done.id));
    expect(logs.map((l) => `${l.action}:${l.outcome}`).sort()).toEqual(["send:started", "send:succeeded", "send:succeeded"]);
    expect(logs.every((l) => l.connectionId === connectionId)).toBe(true);
    expect(JSON.stringify(logs)).not.toContain("Made-up");
    expect(JSON.stringify(report)).not.toContain("Made-up");
    const [conn] = await db.select().from(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    expect(conn.lastSendAt).not.toBeNull();

    const before = emr.count("create") + emr.count("createMedication");
    clock += 60_000;
    const again = await send([a.patient.id, b.patient.id]);
    expect(again.status).toBe("done");
    expect(emr.count("create") + emr.count("createMedication")).toBe(before);
    expect(reportOf(again).send![0].items.every((i) => i.outcome === "unchanged")).toBe(true);
    expect(emr.all("Patient")).toHaveLength(2);
    expect(emr.count("uploadDocument")).toBe(uploadsAfterFirst);

    // The family history changes: a second dated copy, the link's hash moves.
    const fh = a.items.find((i) => i.kind === "family_history")!;
    clock += 60_000;
    await db.update(schema.patientListItems).set({ relation: "Made-up aunt", updatedAt: now() }).where(eq(schema.patientListItems.id, fh.id));
    const third = await send([a.patient.id]);
    expect(reportOf(third).send![0].items.find((i) => i.kind === "summary")).toMatchObject({ outcome: "updated" });
    const [sl2] = await links([summaryId]);
    expect(sl2.externalAltId).toMatch(/ v2\.txt$/);
    expect(sl2.externalVersion).not.toBe(sl.externalVersion);
    expect(emr.count("uploadDocument")).toBe(uploadsAfterFirst + 1);

    // Readiness: already sent.
    const ready = await job.readinessFor({ patientIds: [a.patient.id] }, db);
    expect(ready.rows[0]).toMatchObject({ ready: true, alreadySent: true, reasons: [] });
    expect(ready.serverName).toBe(`${BASE}/`);
  });

  test("version conflict, then overwrite", async () => {
    const a = await newPatient();
    await send([a.patient.id]);
    const problem = a.items[0];
    const [l] = await links([problem.id]);
    emr.editThere("Condition", l.externalId);
    clock += 60_000;
    await db.update(schema.patientListItems).set({ text: "Made-up problem, edited", updatedAt: now() }).where(eq(schema.patientListItems.id, problem.id));
    clock += 60_000;
    const r = await send([a.patient.id]);
    expect(reportOf(r).send![0].items.find((i) => i.localId === problem.id)).toMatchObject({ outcome: "changed_there", reason: ITEM_REASONS.changedThere });
    const o = await send([a.patient.id], true);
    expect(reportOf(o).send![0].items.find((i) => i.localId === problem.id)).toMatchObject({ outcome: "updated", reason: ITEM_REASONS.overwrote });
  });

  test("crash between the answer and the id write: a later send links it, no second create", async () => {
    const a = await newPatient();
    let n = 0;
    emr.afterCreate = () => {
      if (++n === 3) throw new Error("process died"); // patient, diagnosis, problem
    };
    const crashed = await send([a.patient.id]);
    emr.afterCreate = null;
    expect(crashed.status).toBe("failed");
    const [pending] = await links([a.items[0].id]);
    expect(pending.externalId).toBe(`pending:${a.items[0].id}`);
    const conditions = emr.all("Condition").length;
    clock += 60_000;
    const r = await send([a.patient.id]);
    expect(r.status).toBe("done");
    expect(reportOf(r).send![0].items.find((i) => i.localId === a.items[0].id)).toMatchObject({ outcome: "created", reason: ITEM_REASONS.recovered });
    expect(emr.all("Condition").length).toBe(conditions);
    const [linked] = await links([a.items[0].id]);
    expect(linked.externalId).not.toStartWith("pending:");
  });

  test("records that came from an import are never updated", async () => {
    const a = await newPatient();
    const [importJob] = await db.insert(schema.fhirJobs).values({ kind: "import_file", status: "done" }).returning();
    jobIds.push(importJob.id);
    await db.insert(schema.externalIdentifiers).values({
      resourceType: "Condition", localId: a.items[0].id, system: BASE, externalId: "from-openemr-1", createdByJobId: importJob.id,
    });
    const r = await send([a.patient.id]);
    expect(reportOf(r).send![0].items.find((i) => i.localId === a.items[0].id)).toMatchObject({ outcome: "unchanged", reason: PLAN_REASONS.fromOpenEmr });
  });

  test("not ready: reasons in the report and the readiness list", async () => {
    const a = await newPatient({ dob: null, lastName: "Q" });
    const ready = await job.readinessFor({ patientIds: [a.patient.id] }, db);
    expect(ready.rows[0]).toMatchObject({ ready: false, alreadySent: false, reasons: [READINESS_REASONS.shortLastName, READINESS_REASONS.noDob] });
    const r = await send([a.patient.id]);
    expect(reportOf(r).send![0]).toMatchObject({ ready: false, items: [] });
  });

  test("transient errors pause the job (still running); auth errors stop it with 'sign in again'", async () => {
    const a = await newPatient();
    emr.fail("create", () => new RemoteError("transient", "Busy", { status: 503 }), 4);
    const paused = await send([a.patient.id]);
    expect(paused.status).toBe("running");
    expect((paused.cursor as SendCursor).pausedUntil).toBeTruthy();
    expect(reportOf(paused).notes).toContain(PAUSE_NOTE);
    // After the pause it carries on.
    clock += 60 * 60_000;
    const resumed = await runAll(paused.id);
    expect(resumed.status).toBe("done");

    const b = await newPatient();
    emr.fail("createMedication", () => new RemoteError("auth", "Token revoked", { status: 401 }));
    const stopped = await send([b.patient.id]);
    expect(stopped.status).toBe("failed");
    expect(stopped.error).toBe(STOP_MESSAGES.auth);
    expect(reportOf(stopped).send![0].items.map((i) => i.outcome).slice(0, 2)).toEqual(["created", "created"]);
    const [conn] = await db.select().from(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    expect(conn.lastError).toBe(STOP_MESSAGES.auth);
    const logs = await db.select().from(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.jobId, stopped.id));
    expect(logs.some((l) => l.outcome === "failed" && l.detail?.includes("sign in again"))).toBe(true);
  });

  test("a job stops when the connection was replaced since it started", async () => {
    const a = await newPatient();
    const view = await job.createSendJob({ userId: adminId, name: "Admin" }, { selection: { patientIds: [a.patient.id] } }, db);
    jobIds.push(view.id);
    await db.update(schema.fhirJobs).set({ connectionId: "00000000-0000-4000-8000-000000000009" }).where(eq(schema.fhirJobs.id, view.id));
    const r = await runAll(view.id);
    expect(r.status).toBe("failed");
    expect(r.error).toBe(stepMod.CONNECTION_CHANGED);
  });
});
