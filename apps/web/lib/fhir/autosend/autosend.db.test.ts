// Automatic sending (Phase 6, P6-A) against a real Postgres and the in-memory OpenEMR
// (send/fakeOpenEmr.ts), with an injected clock. Runs only when AUTOSEND_TEST_DATABASE_URL points
// at a scratch database built with `bun scripts/check-migrations.ts --apply` and
// `bun scripts/seed-demo.ts`. It adds a made-up connection and made-up patients and removes them
// again; it refuses to run when a connection already exists.
//
//   AUTOSEND_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/autosend
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { FhirJob } from "@/db/schema/dataExchange";
import { RemoteError } from "../remote/types";
import { PinnedCertificateError } from "../remote/pinnedCert";
import type { JobReport, SendPatientReport } from "../jobs/types";
import type { JobsDb } from "../jobs/runner";
import type { StepRegistry } from "../jobs/registry";
import { FakeOpenEmr } from "../send/fakeOpenEmr";
import { notesNotYetSent, surgeryNotYetSent } from "../send/stubs";
import type { SendCursor } from "../send/types";
import { connectionBackoffMs } from "./rules";
import { BUSY_RETRY_MS, STUCK_NOTICE_MS, TICK_EVERY_MS } from "./types";
import type { TickDeps } from "./tick";

const url = process.env.AUTOSEND_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const BASE = "https://openemr.autosend.example/apis/default/fhir";
let base = BASE;
let testNo = 0;
const SERVER = "https://firstline.example.org";
const MIN = 60_000;

describe.skipIf(!url)("automatic sending on a scratch database", () => {
  let pool: Pool;
  let db: JobsDb;
  let tickMod: typeof import("./tick");
  let store: typeof import("./store");
  let pauses: typeof import("./pauses");
  let runner: typeof import("../jobs/runner");
  let stepMod: typeof import("../send/step");
  let jobMod: typeof import("../send/job");
  let adminId: string;
  let connectionId: string;
  const patientIds: string[] = [];
  const jobIds: string[] = [];
  let emr: FakeOpenEmr;
  let notices: Array<{ title: string; message: string }>;
  // Ahead of the database clock (rows the seed and DB defaults stamp are older).
  let clock = Date.now() + 60_000;
  const now = () => new Date(clock);

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 6 });
    db = drizzle(pool, { schema }) as unknown as JobsDb;
    tickMod = await import("./tick");
    store = await import("./store");
    pauses = await import("./pauses");
    runner = await import("../jobs/runner");
    stepMod = await import("../send/step");
    jobMod = await import("../send/job");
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
      .values({ baseUrl: `${BASE}/`, sendClientId: "send-client", refreshTokenEnc: "test-placeholder", createdById: adminId })
      .returning();
    connectionId = c.id;
    jobIds.push(store.autoSendJobId(connectionId));
  });

  afterAll(async () => {
    if (connectionId) {
      await db.delete(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.connectionId, connectionId));
    }
    if (jobIds.length) {
      await db.delete(schema.dataExchangeLog).where(inArray(schema.dataExchangeLog.jobId, jobIds));
      await db.delete(schema.externalIdentifiers).where(inArray(schema.externalIdentifiers.createdByJobId, jobIds));
      await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    }
    if (patientIds.length) await db.delete(schema.patients).where(inArray(schema.patients.id, patientIds));
    if (connectionId) await db.delete(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    await pool.end();
  });

  beforeEach(async () => {
    // Each test starts a day later, with an empty queue and sending on for all patients, and its
    // own server address (a fresh fake OpenEMR hands out ids an earlier test already linked).
    clock += 24 * 60 * MIN;
    base = `https://openemr-${++testNo}.autosend.example/apis/default/fhir`;
    emr = new FakeOpenEmr({ clock: now });
    notices = [];
    await db.delete(schema.fhirOutbox).where(eq(schema.fhirOutbox.connectionId, connectionId));
    await db.delete(schema.fhirAutoSend).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    await db.insert(schema.fhirAutoSend).values({
      connectionId,
      mode: "all",
      onSince: now(),
      changedById: adminId,
      changedAt: now(),
    });
    clock += 1000;
    await db
      .update(schema.fhirConnections)
      .set({ baseUrl: `${base}/`, serverSoftware: null, serverVersion: null, lastOkAt: null })
      .where(eq(schema.fhirConnections.id, connectionId));
  });

  async function newPatient(over: Partial<typeof schema.patients.$inferInsert> = {}) {
    const at = over.updatedAt instanceof Date ? over.updatedAt : now();
    const [p] = await db
      .insert(schema.patients)
      .values({
        firstName: "Made",
        lastName: "Upperson",
        gender: "Female",
        dob: new Date("1985-03-04T00:00:00.000Z"),
        phone: { countryCode: "+1", phoneNumber: "5550101" },
        diagnosis: "Made-up diagnosis",
        createdAt: at,
        updatedAt: at,
        ...over,
      })
      .returning();
    patientIds.push(p.id);
    const items = await db
      .insert(schema.patientListItems)
      .values([
        { patientId: p.id, kind: "problem", text: "Made-up problem", createdAt: at, updatedAt: at },
        { patientId: p.id, kind: "allergy", text: "Made-up allergen", createdAt: at, updatedAt: at },
        { patientId: p.id, kind: "family_history", text: "Made-up relative item", createdAt: at, updatedAt: at },
      ])
      .returning();
    return { patient: p, items };
  }

  /** A Firstline edit of one list item, stamped with the test clock (as app code does). */
  async function edit(itemId: string, text = `Made-up edit ${clock}`) {
    await db
      .update(schema.patientListItems)
      .set({ text, updatedAt: now() })
      .where(eq(schema.patientListItems.id, itemId));
  }

  function tick(over: Partial<TickDeps> = {}) {
    return tickMod.runTick({
      from: "ticker",
      db,
      now,
      budgetMs: 60_000,
      serverUrl: SERVER,
      clients: async () => ({ fhir: emr, api: emr }),
      sendNotes: notesNotYetSent,
      sendSurgery: surgeryNotYetSent,
      notify: async (n) => void notices.push(n),
      stepStartJob: async () => {
        throw new Error("no start run in this test");
      },
      sleep: async () => undefined,
      retryDelaysMs: [0, 0, 0],
      ...over,
    });
  }

  async function row(patientId: string) {
    const [r] = await db
      .select()
      .from(schema.fhirOutbox)
      .where(and(eq(schema.fhirOutbox.connectionId, connectionId), eq(schema.fhirOutbox.patientId, patientId)));
    return r;
  }

  async function settings() {
    const [s] = await db.select().from(schema.fhirAutoSend).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    return s;
  }

  const sentPatients = () => emr.all("Patient").length;
  const links = (localIds: string[]) =>
    db
      .select()
      .from(schema.externalIdentifiers)
      .where(and(eq(schema.externalIdentifiers.system, base), inArray(schema.externalIdentifiers.localId, localIds)));

  function sendSteps(): StepRegistry {
    const none = async () => {
      throw new Error("unexpected step");
    };
    return {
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
  }

  test("quiet period: sent 15 minutes after the last change, edited twice → sent once", async () => {
    const t0 = clock;
    const a = await newPatient();
    clock += 1000;
    let r = await tick();
    expect(r).toMatchObject({ state: "on", waiting: 1, sentThisTick: 0 });
    expect(r.nextInMs).toBeLessThanOrEqual(TICK_EVERY_MS);
    let q = await row(a.patient.id);
    expect(q.state).toBe("waiting");
    expect(q.dueAt.getTime()).toBe(t0 + 15 * MIN);
    expect(sentPatients()).toBe(0);

    // A second edit five minutes later moves the due time; the first change is kept.
    clock = t0 + 5 * MIN;
    await edit(a.items[0].id);
    clock += 1000;
    await tick();
    q = await row(a.patient.id);
    expect(q.firstChangedAt.getTime()).toBe(t0);
    expect(q.dueAt.getTime()).toBe(t0 + 20 * MIN);

    clock = t0 + 15 * MIN + 1000;
    r = await tick();
    expect(r.sentThisTick).toBe(0);
    expect(sentPatients()).toBe(0);

    clock = t0 + 20 * MIN + 1000;
    r = await tick();
    expect(r).toMatchObject({ state: "on", waiting: 0, sentThisTick: 1 });
    expect(sentPatients()).toBe(1);
    // One summary document for both edits, not one per save.
    expect(emr.count("uploadDocument")).toBe(1);
    q = await row(a.patient.id);
    expect(q).toMatchObject({ state: "sent", lastSource: "auto", attempts: 0, lockedUntil: null });
    expect(q.sentThrough!.getTime()).toBe(clock);
    // Links name the automatic-sending job (a send job: owned, updated by later sends).
    const [pl] = await links([a.patient.id]);
    expect(pl.createdByJobId).toBe(store.autoSendJobId(connectionId));
    // One log row per patient sent, detail "automatic", named after the admin who turned it on.
    const logs = await db
      .select()
      .from(schema.dataExchangeLog)
      .where(eq(schema.dataExchangeLog.jobId, store.autoSendJobId(connectionId)));
    const mine = logs.filter((l) => l.detail?.includes(a.patient.id));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ action: "send", outcome: "succeeded", userId: adminId, connectionId });
    expect(mine[0].detail).toContain("automatic");
    expect(JSON.stringify(logs)).not.toContain("Made-up");

    // Nothing new: the next ticks send nothing.
    const creates = emr.count("create");
    clock += 30 * MIN;
    r = await tick();
    expect(r.sentThisTick).toBe(0);
    expect(emr.count("create")).toBe(creates);
  });

  test("edited without a break: sent one hour after the first change", async () => {
    const t0 = clock;
    const b = await newPatient();
    clock += 1000;
    await tick();
    for (let k = 1; k <= 5; k++) {
      clock = t0 + k * 10 * MIN;
      await edit(b.items[0].id);
      clock += 1000;
      const r = await tick();
      expect(r.sentThisTick).toBe(0);
    }
    expect((await row(b.patient.id)).dueAt.getTime()).toBe(t0 + 60 * MIN);
    clock = t0 + 60 * MIN + 1000;
    const r = await tick();
    expect(r.sentThisTick).toBe(1);
    expect(sentPatients()).toBe(1);
  });

  test("out of time: the patient stays due and the next tick finishes it, no second create", async () => {
    const a = await newPatient();
    clock += 16 * MIN;
    let jumped = false;
    emr.afterCreate = () => {
      if (!jumped) {
        jumped = true;
        clock += 60 * MIN; // the tick's budget is gone after the first write
      }
    };
    let r = await tick();
    expect(r.sentThisTick).toBe(0);
    expect(r.nextInMs).toBe(0);
    let q = await row(a.patient.id);
    expect(q.state).toBe("waiting");
    expect(q.lockedUntil).toBeNull();
    expect(q.dueAt.getTime()).toBeLessThanOrEqual(clock);
    expect(sentPatients()).toBe(1);
    emr.afterCreate = null;
    r = await tick();
    expect(r.sentThisTick).toBe(1);
    expect(sentPatients()).toBe(1);
    q = await row(a.patient.id);
    expect(q.state).toBe("sent");
  });

  test("changed while being sent: sent again after a new quiet period", async () => {
    const a = await newPatient();
    clock += 16 * MIN;
    let once = false;
    emr.afterCreate = () => {
      if (once) return;
      once = true;
      // A nurse saves while the patient is on its way (fire and forget, like another request).
      void db
        .update(schema.patientListItems)
        .set({ text: "Made-up problem, edited", updatedAt: new Date(clock + 500) })
        .where(eq(schema.patientListItems.id, a.items[0].id))
        .then(() => undefined);
    };
    await tick();
    emr.afterCreate = null;
    expect((await row(a.patient.id)).state).toBe("sent");
    clock += 1000;
    await tick();
    const q = await row(a.patient.id);
    expect(q.state).toBe("waiting");
    expect(q.dueAt.getTime()).toBeGreaterThan(clock + 14 * MIN);
    clock = q.dueAt.getTime() + 1000;
    const r = await tick();
    expect(r.sentThisTick).toBe(1);
    const report = (await row(a.patient.id)).lastResult as unknown as SendPatientReport;
    expect(report.items.find((i) => i.localId === a.items[0].id)?.outcome).toBe("updated");
    expect(sentPatients()).toBe(1);
  });

  test("OpenEMR down: connection backoff doubling to an hour, one stuck notice, then oldest first", async () => {
    const t0 = clock;
    const p1 = await newPatient({ lastName: "Firstwaiting" });
    clock = t0 + MIN;
    const p2 = await newPatient({ lastName: "Secondwaiting" });
    clock = t0 + 2 * MIN;
    const p3 = await newPatient({ lastName: "Thirdwaiting" });
    clock = t0 + 18 * MIN;
    emr.fail("create", () => new RemoteError("transient", "Can't reach OpenEMR", { status: 503 }), 1_000_000);

    let r = await tick();
    expect(r.state).toBe("backing_off");
    expect(r.nextInMs).toBe(connectionBackoffMs(1));
    let s = await settings();
    expect(s.failures).toBe(1);
    expect(s.stuckSince).not.toBeNull();
    expect((await row(p1.patient.id)).state).toBe("waiting");

    // Before the retry time nothing is tried.
    const calls = emr.calls.length;
    clock += 10_000;
    r = await tick();
    expect(r.state).toBe("backing_off");
    expect(emr.calls.length).toBe(calls);

    for (let n = 2; n <= 9; n++) {
      clock = (await settings()).retryAt!.getTime() + 1000;
      r = await tick();
      s = await settings();
      expect(s.failures).toBe(n);
      expect(s.retryAt!.getTime() - clock).toBe(connectionBackoffMs(n));
    }
    expect(connectionBackoffMs(9)).toBe(60 * MIN);
    expect(notices).toHaveLength(0);

    // A day stuck: one notice, not one per tick.
    clock = (await settings()).stuckSince!.getTime() + STUCK_NOTICE_MS + 1000;
    await tick();
    await tick();
    expect(notices).toHaveLength(1);
    expect(notices[0].message).toContain("hasn't reached OpenEMR");
    expect(JSON.stringify(notices)).not.toContain("Made-up");

    // OpenEMR is back: the queue drains oldest first.
    (emr as unknown as { faults: unknown[] }).faults = [];
    clock = (await settings()).retryAt!.getTime() + 1000;
    r = await tick();
    expect(r).toMatchObject({ state: "on", sentThisTick: 3, waiting: 0 });
    const order = emr.all("Patient").map((p) => (p.resource as { name?: Array<{ family?: string }> }).name?.[0]?.family);
    expect(order).toEqual(["Firstwaiting", "Secondwaiting", "Thirdwaiting"]);
    s = await settings();
    expect(s).toMatchObject({ failures: 0, retryAt: null, stuckSince: null, stuckNotifiedAt: null });
    void p2;
    void p3;
  });

  test("sign-in refused → paused; signing in clears it. Certificate refused → paused; a check clears it", async () => {
    const a = await newPatient();
    clock += 16 * MIN;
    emr.fail("create", () => new RemoteError("auth", "Token revoked", { status: 401 }), 1);
    let r = await tick();
    expect(r.state).toBe("paused");
    expect((await settings()).pausedReason).toBe("sign_in");
    expect((await row(a.patient.id)).state).toBe("waiting");
    clock += MIN;
    const calls = emr.calls.length;
    r = await tick();
    expect(emr.calls.length).toBe(calls);
    await pauses.clearAutoSendPause("signed_in", { db });
    expect((await settings()).pausedReason).toBeNull();
    r = await tick();
    expect(r.sentThisTick).toBe(1);

    const b = await newPatient();
    clock += 16 * MIN;
    emr.fail("create", () => new PinnedCertificateError("changed", "The server's certificate changed"), 1);
    r = await tick();
    expect((await settings()).pausedReason).toBe("certificate");
    // A connection check that reached OpenEMR since the pause lifts it too.
    clock += MIN;
    await db.update(schema.fhirConnections).set({ lastOkAt: now() }).where(eq(schema.fhirConnections.id, connectionId));
    clock += 1000;
    r = await tick();
    expect((await settings()).pausedReason).toBeNull();
    expect((await row(b.patient.id)).state).toBe("sent");

    // A server below 8.5 pauses ("version"); a newer version read later lifts it.
    await db.update(schema.fhirConnections).set({ serverSoftware: "OpenEMR", serverVersion: "8.4.1" }).where(eq(schema.fhirConnections.id, connectionId));
    r = await tick();
    expect((await settings()).pausedReason).toBe("version");
    await db.update(schema.fhirConnections).set({ serverVersion: "8.6.0" }).where(eq(schema.fhirConnections.id, connectionId));
    r = await tick();
    expect((await settings()).pausedReason).toBeNull();
    const log = await db.select().from(schema.dataExchangeLog).where(and(eq(schema.dataExchangeLog.connectionId, connectionId), eq(schema.dataExchangeLog.action, "auto_send")));
    expect(log.map((l) => l.detail)).toEqual(
      expect.arrayContaining(["paused: sign_in", "resumed: signed_in", "paused: certificate", "resumed: certificate_ok", "paused: version", "resumed: version_ok"]),
    );
  });

  test("changed in OpenEMR, then in Firstline: needs attention, OpenEMR's version kept", async () => {
    const a = await newPatient();
    clock += 16 * MIN;
    await tick();
    const [l] = await links([a.items[0].id]);
    emr.editThere("Condition", l.externalId);
    const theirs = emr.get("Condition", l.externalId)!.lastUpdated;
    const updates = emr.count("update", "Condition");
    clock += MIN;
    await edit(a.items[0].id);
    clock += 16 * MIN;
    const r = await tick();
    expect(r.sentThisTick).toBe(1);
    const q = await row(a.patient.id);
    expect(q.state).toBe("needs_attention");
    const report = q.lastResult as unknown as SendPatientReport;
    expect(report.items.find((i) => i.localId === a.items[0].id)?.outcome).toBe("changed_there");
    expect(emr.count("update", "Condition")).toBe(updates);
    expect(emr.get("Condition", l.externalId)!.lastUpdated).toBe(theirs);
    // Stays there until the patient changes again or an admin acts.
    clock += 30 * MIN;
    expect((await tick()).sentThisTick).toBe(0);
    expect((await row(a.patient.id)).state).toBe("needs_attention");
  });

  test("imported from a file: from_file, never created; not ready: waits for its next change", async () => {
    const [importJob] = await db.insert(schema.fhirJobs).values({ kind: "import_file", status: "done" }).returning();
    jobIds.push(importJob.id);
    const f = await newPatient({ lastName: "Fromfile" });
    await db.insert(schema.externalIdentifiers).values({
      resourceType: "Patient",
      localId: f.patient.id,
      system: "urn:made-up:file-system",
      externalId: "file-patient-1",
      createdByJobId: importJob.id,
    });
    const n = await newPatient({ dob: null, lastName: "Notready" });
    clock += 16 * MIN;
    const r = await tick();
    expect(r.sentThisTick).toBe(1); // the not-ready one is finished (nothing sent)
    expect((await row(f.patient.id)).state).toBe("from_file");
    expect((await row(n.patient.id)).state).toBe("not_ready");
    expect(sentPatients()).toBe(0);
    clock += 30 * MIN;
    expect((await tick()).sentThisTick).toBe(0);

    // Fixed: the change queues it again and it is created.
    await db.update(schema.patients).set({ dob: new Date("1990-01-02T00:00:00.000Z"), updatedAt: now() }).where(eq(schema.patients.id, n.patient.id));
    clock += 16 * MIN;
    expect((await tick()).sentThisTick).toBe(1);
    expect((await row(n.patient.id)).state).toBe("sent");
    expect(sentPatients()).toBe(1);
    expect((await row(f.patient.id)).state).toBe("from_file");
  });

  test("off: nothing found, waiting rows dropped; on again starts from then; missions scope", async () => {
    const a = await newPatient();
    clock += 1000;
    await tick();
    expect((await row(a.patient.id)).state).toBe("waiting");
    await db.update(schema.fhirAutoSend).set({ mode: "off" }).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    clock += 16 * MIN;
    let r = await tick();
    expect(r.state).toBe("off");
    expect(await row(a.patient.id)).toBeUndefined();
    expect(sentPatients()).toBe(0);

    // On again from now: the earlier change is not picked up, a new one is.
    clock += MIN;
    await db.update(schema.fhirAutoSend).set({ mode: "all", onSince: now(), scannedUntil: null }).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    clock += 1000;
    r = await tick();
    expect(r.waiting).toBe(0);
    await edit(a.items[0].id);
    clock += 1000;
    r = await tick();
    expect(r.waiting).toBe(1);

    // Chosen missions: a patient outside them isn't queued, and one that leaves is dropped.
    const ms = await db.select({ id: schema.missions.id }).from(schema.missions).limit(2);
    await db.update(schema.fhirAutoSend).set({ mode: "missions", missionIds: [ms[0].id] }).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    const inside = await newPatient({ missionId: ms[0].id });
    const outside = await newPatient({ missionId: ms[1].id });
    clock += 1000;
    await tick();
    expect((await row(inside.patient.id)).state).toBe("waiting");
    expect(await row(outside.patient.id)).toBeUndefined();
    await db.update(schema.patients).set({ missionId: ms[1].id }).where(eq(schema.patients.id, inside.patient.id));
    clock += 16 * MIN;
    await tick();
    expect(await row(inside.patient.id)).toBeUndefined();
    expect(sentPatients()).toBe(0);
  });

  test("an unexpected error retries the patient after 5 min, 15 min, 1 h, 1 h, then fails", async () => {
    const a = await newPatient();
    clock += 16 * MIN;
    const broken = {
      clients: async (): Promise<never> => {
        throw new Error("made-up crash");
      },
    };
    const waits = [5 * MIN, 15 * MIN, 60 * MIN, 60 * MIN];
    for (let n = 1; n <= 4; n++) {
      await tick(broken);
      const q = await row(a.patient.id);
      expect(q).toMatchObject({ state: "waiting", attempts: n });
      expect(q.dueAt.getTime() - clock).toBe(waits[n - 1]);
      expect(q.lastError).toBe("Error");
      clock = q.dueAt.getTime() + 1000;
    }
    await tick(broken);
    const q = await row(a.patient.id);
    expect(q).toMatchObject({ state: "failed", attempts: 5 });
    // The connection doesn't back off for one patient's problem.
    expect((await settings()).failures).toBe(0);
    clock += 2 * 60 * MIN;
    expect((await tick()).sentThisTick).toBe(0);
    // The next change starts a new round.
    await edit(a.items[0].id);
    clock += 16 * MIN;
    expect((await tick()).sentThisTick).toBe(1);
    expect((await row(a.patient.id)).state).toBe("sent");
  });

  test("two ticks at once: one runs, the other answers busy; nothing sent twice", async () => {
    await newPatient();
    clock += 16 * MIN;
    const [x, y] = await Promise.all([tick(), tick()]);
    expect([x.nextInMs, y.nextInMs]).toContain(BUSY_RETRY_MS);
    expect(x.sentThisTick + y.sentThisTick).toBe(1);
    expect(sentPatients()).toBe(1);
    expect((await settings()).leaseUntil).toBeNull();
  });

  test("manual send and automatic sending on the same patient: one waits, no duplicate", async () => {
    const a = await newPatient();
    clock += 16 * MIN;
    await tick({ budgetMs: 0 }); // scan only: the row is due
    // Automatic sending holds the patient.
    const claim = await store.claimNextDue(db, connectionId, now());
    expect(claim?.row.patientId).toBe(a.patient.id);
    const view = await jobMod.createSendJob({ userId: adminId, name: "Admin" }, { selection: { patientIds: [a.patient.id] } }, db);
    jobIds.push(view.id);
    const deps = { db, steps: sendSteps(), serverUrl: SERVER, budgetMs: 60_000, now };
    let step = await runner.stepJob(view.id, deps);
    expect(step!.job.status).toBe("running");
    expect((step!.job.cursor as SendCursor).next).toBe(0);
    expect((step!.job.report as unknown as JobReport).notes).toContain(stepMod.PATIENT_BUSY);
    expect(sentPatients()).toBe(0);
    // A tick meanwhile doesn't take it either.
    expect((await tick()).sentThisTick).toBe(0);
    await store.releasePatient(db, connectionId, a.patient.id, claim!.token);
    let job: FhirJob = step!.job;
    for (let i = 0; i < 5 && (job.status === "running" || job.status === "queued"); i++) {
      step = await runner.stepJob(view.id, deps);
      job = step!.job;
    }
    expect(job.status).toBe("done");
    expect(sentPatients()).toBe(1);
    const q = await row(a.patient.id);
    expect(q).toMatchObject({ state: "sent", lastSource: "manual", lockedUntil: null });
    const creates = emr.count("create");
    clock += 16 * MIN;
    expect((await tick()).sentThisTick).toBe(0);
    expect(emr.count("create")).toBe(creates);
  });

  test("the 'send existing patients' run is stepped by the tick when time is left (Q127)", async () => {
    const a = await newPatient({ updatedAt: new Date(clock - 2 * 24 * 60 * MIN) });
    const b = await newPatient({ updatedAt: new Date(clock - 2 * 24 * 60 * MIN) });
    const view = await jobMod.createSendJob({ userId: adminId, name: "Admin" }, { selection: { patientIds: [a.patient.id, b.patient.id] } }, db);
    jobIds.push(view.id);
    await db.update(schema.fhirAutoSend).set({ startChoice: "send_existing", startJobId: view.id }).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    const stepStartJob: TickDeps["stepStartJob"] = async (id, ctx) => {
      await runner.stepJob(id, { db: ctx.db, steps: sendSteps(), serverUrl: ctx.serverUrl, budgetMs: ctx.budgetMs, now: ctx.now });
    };
    clock += 1000;
    let r = await tick({ stepStartJob });
    expect(r.nextInMs).toBe(0);
    for (let i = 0; i < 5; i++) r = await tick({ stepStartJob });
    const [job] = await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, view.id));
    expect(job.status).toBe("done");
    expect(sentPatients()).toBe(2);
    expect(r.nextInMs).toBeGreaterThan(0);
  });

  test("a backup restore pauses automatic sending until an admin resumes it (Q117)", async () => {
    await newPatient();
    const { executeRestore } = await import("@/lib/backup/restoreService");
    await executeRestore({ backupData: { version: 1, tables: {} }, selectedTables: [], conflictStrategy: "skip" });
    const s = await settings();
    expect(s.pausedReason).toBe("restore");
    clock += 16 * MIN;
    let r = await tick();
    expect(r.state).toBe("paused");
    expect(sentPatients()).toBe(0);
    // A sign-in doesn't lift it; only an admin's Resume does.
    await pauses.clearAutoSendPause("signed_in", { db });
    expect((await settings()).pausedReason).toBe("restore");
    await pauses.clearAutoSendPause("admin_resume", { db });
    r = await tick();
    expect(r.sentThisTick).toBe(1);
  });

  test("token refresh under the connection row lock: two clients at once both stay signed in", async () => {
    const { keyForTesting, encryptSecret, decryptSecret } = await import("../secrets");
    const { startStub } = await import("../remote/stubServer");
    const { lockedClientFromConnection, clearProcessSendTokens } = await import("../remote/connection");
    const key = keyForTesting("k".repeat(40));
    const state = { refresh: "rt-0", rotations: 0, refused: 0 };
    const stub = await startStub(async (req, s) => {
      if (req.path.endsWith("/.well-known/smart-configuration")) {
        return { json: { authorization_endpoint: `${s.origin}/oauth2/default/authorize`, token_endpoint: `${s.origin}/oauth2/default/token` } };
      }
      if (req.path === "/oauth2/default/token") {
        const form = new URLSearchParams(req.body);
        if (form.get("refresh_token") !== state.refresh) {
          state.refused++;
          return { status: 400, json: { error: "invalid_grant" } };
        }
        state.rotations++;
        state.refresh = `rt-${state.rotations}`;
        return { delayMs: 50, json: { access_token: `at-${state.rotations}`, refresh_token: state.refresh, expires_in: 3600 } };
      }
      return { json: { resourceType: "Patient", id: "p1" } };
    });
    try {
      clearProcessSendTokens();
      const [saved] = await db
        .update(schema.fhirConnections)
        .set({ refreshTokenEnc: encryptSecret("rt-0", key) })
        .where(eq(schema.fhirConnections.id, connectionId))
        .returning();
      // Two processes' worth of clients from the same row read; no shared cache between them.
      const row = { ...saved, baseUrl: stub.baseUrl };
      const opts = { key, db: db as never, http: { nodeEnv: "test" as const, timeoutMs: 2000, idleTimeoutMs: 2000 } };
      const a = lockedClientFromConnection(row, opts);
      clearProcessSendTokens();
      const b = lockedClientFromConnection({ ...row, refreshTokenEnc: `${row.refreshTokenEnc}` }, opts);
      await Promise.all([a.read("Patient", "p1"), b.read("Patient", "p1")]);
      expect(state.refused).toBe(0);
      const [after] = await db.select().from(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
      expect(decryptSecret(after.refreshTokenEnc!, key)).toBe(state.refresh);
    } finally {
      clearProcessSendTokens();
      await stub.close();
      await db.update(schema.fhirConnections).set({ refreshTokenEnc: "test-placeholder" }).where(eq(schema.fhirConnections.id, connectionId));
    }
  });
});
