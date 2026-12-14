// The admin side of automatic sending (admin.ts) against a real Postgres: status, turning on
// with the confirm rule, the Q112 counts and both answers, pause/resume (incl. restore), retry,
// the queue lists and off dropping waiting rows. Runs only when AUTOSEND_ADMIN_TEST_DATABASE_URL
// points at a scratch database built with `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`
// (the seed's admin is the actor). It adds a made-up connection, mission and patients and removes them again.
//
//   AUTOSEND_ADMIN_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/fhir/autosend/admin.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { JobsDb } from "../jobs/runner";
import type { SendJobOptions } from "../send/types";

const url = process.env.AUTOSEND_ADMIN_TEST_DATABASE_URL;
const SERVER = "https://emr.example.test/apis/default/fhir";

describe.skipIf(!url)("automatic sending, admin side, on a scratch database", () => {
  let pool: Pool;
  let db: JobsDb;
  let admin: typeof import("./admin");
  let connectionId: string;
  let missionA: string;
  let missionB: string;
  const actor = { userId: "", name: "" as string | null };
  const ids: Record<string, string> = {};
  const jobIds: string[] = [];
  let clock = new Date("2026-12-14T10:00:00Z");
  const ctx = () => ({ db, now: () => clock });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 3 });
    db = drizzle(pool, { schema }) as unknown as JobsDb;
    admin = await import("./admin");
    const existing = await db.select({ id: schema.fhirConnections.id }).from(schema.fhirConnections).limit(1);
    if (existing.length) throw new Error("the scratch database already has a connection");
    const [u] = await db
      .select({ id: schema.users.id, firstName: schema.users.firstName, lastName: schema.users.lastName })
      .from(schema.users)
      .where(eq(schema.users.email, "amira@demo.firstline.local"))
      .limit(1);
    actor.userId = u.id;
    actor.name = `${u.firstName} ${u.lastName}`;
    const [c] = await db
      .insert(schema.fhirConnections)
      .values({
        baseUrl: SERVER,
        serverSoftware: "OpenEMR",
        serverVersion: "8.6.0",
        capabilities: { Patient: ["create"], Condition: ["create"], AllergyIntolerance: ["create"] },
        refreshTokenEnc: "made-up",
      })
      .returning({ id: schema.fhirConnections.id });
    connectionId = c.id;
    const [ma] = await db.insert(schema.missions).values({ name: "Zz P6C mission A", country: "Nowhere" }).returning({ id: schema.missions.id });
    const [mb] = await db.insert(schema.missions).values({ name: "Zz P6C mission B", country: "Nowhere" }).returning({ id: schema.missions.id });
    missionA = ma.id;
    missionB = mb.id;
    const dob = new Date("1990-05-05T00:00:00Z");
    const mk = async (key: string, values: Record<string, unknown>) => {
      const [p] = await db
        .insert(schema.patients)
        .values({ firstName: "Zz", lastName: `P6c${key}`, gender: "Female", dob, missionId: missionA, ...values } as never)
        .returning({ id: schema.patients.id });
      ids[key] = p.id;
    };
    await mk("Ready", {});
    await mk("NoGender", { gender: null });
    await mk("File", {});
    await mk("Sent", {});
    await mk("Pulled", {});
    await mk("Other", { missionId: missionB });
    const job = async (kind: "send" | "pull" | "import_file") => {
      const [j] = await db
        .insert(schema.fhirJobs)
        .values({ kind, status: "done", createdById: actor.userId })
        .returning({ id: schema.fhirJobs.id });
      jobIds.push(j.id);
      return j.id;
    };
    const link = async (key: string, system: string, jobId: string, ext: string) =>
      db.insert(schema.externalIdentifiers).values({ resourceType: "Patient", localId: ids[key], system, externalId: ext, createdByJobId: jobId });
    await link("File", "urn:example:file-system", await job("import_file"), "f-1");
    await link("Sent", SERVER, await job("send"), "s-1");
    await link("Pulled", SERVER, await job("pull"), "p-1");
  });

  afterAll(async () => {
    const pids = Object.values(ids);
    if (pids.length) await db.delete(schema.externalIdentifiers).where(inArray(schema.externalIdentifiers.localId, pids));
    if (connectionId) {
      const started = await db.select({ id: schema.fhirJobs.id }).from(schema.fhirJobs).where(eq(schema.fhirJobs.connectionId, connectionId));
      jobIds.push(...started.map((j) => j.id));
      await db.delete(schema.dataExchangeLog).where(eq(schema.dataExchangeLog.connectionId, connectionId));
      await db.delete(schema.fhirConnections).where(eq(schema.fhirConnections.id, connectionId));
    }
    if (jobIds.length) await db.delete(schema.fhirJobs).where(inArray(schema.fhirJobs.id, jobIds));
    if (pids.length) await db.delete(schema.patients).where(inArray(schema.patients.id, pids));
    await db.delete(schema.missions).where(inArray(schema.missions.id, [missionA, missionB].filter(Boolean)));
    await pool.end();
  });

  async function logDetails(): Promise<string[]> {
    const rows = await db
      .select({ detail: schema.dataExchangeLog.detail, action: schema.dataExchangeLog.action, createdAt: schema.dataExchangeLog.createdAt })
      .from(schema.dataExchangeLog)
      .where(and(eq(schema.dataExchangeLog.connectionId, connectionId), eq(schema.dataExchangeLog.action, "auto_send")));
    return rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map((r) => r.detail ?? "");
  }

  async function expectStatus(p: Promise<unknown>, status: number): Promise<string> {
    try {
      await p;
    } catch (err) {
      expect((err as { status?: number }).status).toBe(status);
      return (err as Error).message;
    }
    throw new Error(`expected ${status}`);
  }

  test("no settings row: off, nothing counted, no question", async () => {
    const s = await admin.getAutoSendStatus(ctx());
    expect(s.connected).toBe(true);
    expect(s.signedIn).toBe(true);
    expect(s.serverName).toBe(SERVER);
    expect(s.mode).toBe("off");
    expect(s.state).toBe("off");
    expect(s.startPrompt).toBeNull();
    expect(Object.values(s.counts).every((n) => n === 0)).toBe(true);
    expect(s.quietMinutes).toBe(15);
    expect(s.maxWaitMinutes).toBe(60);
  });

  test("turning on needs the address typed back, a sign-in and OpenEMR 8.5+", async () => {
    const on = { mode: "missions" as const, missionIds: [missionA] };
    expect(await expectStatus(admin.updateAutoSendSettings(actor, on, ctx()), 400)).toContain("Confirm");
    await expectStatus(admin.updateAutoSendSettings(actor, { ...on, confirmServer: "https://other.example.test" }, ctx()), 400);
    await db.update(schema.fhirConnections).set({ refreshTokenEnc: null }).where(eq(schema.fhirConnections.id, connectionId));
    await expectStatus(admin.updateAutoSendSettings(actor, { ...on, confirmServer: SERVER }, ctx()), 409);
    await db
      .update(schema.fhirConnections)
      .set({ refreshTokenEnc: "made-up", serverVersion: "8.4.0" })
      .where(eq(schema.fhirConnections.id, connectionId));
    await expectStatus(admin.updateAutoSendSettings(actor, { ...on, confirmServer: SERVER }, ctx()), 409);
    await db.update(schema.fhirConnections).set({ serverVersion: "8.6.0" }).where(eq(schema.fhirConnections.id, connectionId));
    await expectStatus(
      admin.updateAutoSendSettings(actor, { mode: "missions", missionIds: ["00000000-0000-4000-8000-0000000000ff"], confirmServer: SERVER }, ctx()),
      400,
    );
    expect(await logDetails()).toEqual([]);
  });

  test("on for one mission: on since now, the Q112 counts (Q126)", async () => {
    const s = await admin.updateAutoSendSettings(actor, { mode: "missions", missionIds: [missionA], confirmServer: `${SERVER}/` }, ctx());
    expect(s.mode).toBe("missions");
    expect(s.missionIds).toEqual([missionA]);
    expect(s.state).toBe("on");
    expect(s.startChoice).toBeNull();
    // Ready never-sent: 1; no gender: 1; from a file: 1. Sent and pulled patients aren't asked about.
    expect(s.startPrompt).toEqual({ neverSent: 1, notReady: 1, fromFile: 1 });
    expect(s.changedByName).toBe(actor.name);
    const [row] = await db.select().from(schema.fhirAutoSend).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    expect(row.onSince?.toISOString()).toBe(clock.toISOString());
    expect(await logDetails()).toEqual(["on missions"]);
    // Saving the same scope again changes nothing and logs nothing.
    await admin.updateAutoSendSettings(actor, { mode: "missions", missionIds: [missionA] }, ctx());
    expect(await logDetails()).toEqual(["on missions"]);
  });

  test("send the existing patients now: a normal send job with the ready never-sent ones, overwrite off", async () => {
    const r = await admin.chooseStart(actor, { choice: "send_existing" }, ctx());
    expect(r.jobId).toBeTruthy();
    const [job] = await db.select().from(schema.fhirJobs).where(eq(schema.fhirJobs.id, r.jobId!));
    expect(job.kind).toBe("send");
    expect(job.status).toBe("queued");
    const options = job.options as unknown as SendJobOptions;
    expect(options.patientIds).toEqual([ids.Ready]);
    expect(options.overwrite).toBe(false);
    expect(options.selection).toEqual({ autoSendStart: { mode: "missions", missionIds: [missionA] } });
    expect(r.status.startChoice).toBe("send_existing");
    expect(r.status.startPrompt).toBeNull();
    expect(r.status.startJobId).toBe(r.jobId);
    // The card's bar for this run: nobody sent yet, one to go.
    expect(r.status.startRun).toEqual({
      jobId: r.jobId!,
      status: "queued",
      done: 0,
      total: 1,
      startedAt: job.createdAt.toISOString(),
      finishedAt: null,
      error: null,
    });
    // Nothing due in the queue yet: no catch-up bar.
    expect(r.status.catchUp).toBeNull();
    // The same answer twice: the same run; the other answer: refused.
    expect((await admin.chooseStart(actor, { choice: "send_existing" }, ctx())).jobId).toBe(r.jobId);
    await expectStatus(admin.chooseStart(actor, { choice: "changes_only" }, ctx()), 409);
    const sendLog = await db
      .select()
      .from(schema.dataExchangeLog)
      .where(and(eq(schema.dataExchangeLog.jobId, r.jobId!), eq(schema.dataExchangeLog.action, "send")));
    expect(sendLog.map((l) => l.outcome)).toEqual(["started"]);
    expect((await logDetails()).slice(-1)).toEqual(["start send_existing"]);
  });

  test("a wider scope needs the confirm again and asks Q112 again; the earlier run stays linked", async () => {
    const before = await admin.getAutoSendStatus(ctx());
    await expectStatus(admin.updateAutoSendSettings(actor, { mode: "missions", missionIds: [missionA, missionB] }, ctx()), 400);
    const s = await admin.updateAutoSendSettings(actor, { mode: "missions", missionIds: [missionA, missionB], confirmServer: SERVER }, ctx());
    expect(s.startChoice).toBeNull();
    expect(s.startPrompt).toEqual({ neverSent: 2, notReady: 1, fromFile: 1 });
    expect(s.startJobId).toBe(before.startJobId);
    const r = await admin.chooseStart(actor, { choice: "changes_only" }, ctx());
    expect(r.jobId).toBeNull();
    expect(r.status.startChoice).toBe("changes_only");
    expect(r.status.startJobId).toBe(before.startJobId);
    // Narrowing needs no confirm and no question.
    const narrow = await admin.updateAutoSendSettings(actor, { mode: "missions", missionIds: [missionA] }, ctx());
    expect(narrow.startChoice).toBe("changes_only");
    expect((await logDetails()).slice(-3)).toEqual(["scope missions", "start changes_only", "scope missions"]);
  });

  test("pause and resume; Resume can't lift a pause that clears itself; after a restore Q112 opens again", async () => {
    let s = await admin.pauseAutoSend(actor, ctx());
    expect(s.state).toBe("paused");
    expect(s.pausedReason).toBe("admin");
    s = await admin.pauseAutoSend(actor, ctx());
    expect(s.pausedReason).toBe("admin");
    s = await admin.resumeAutoSend(actor, ctx());
    expect(s.state).toBe("on");

    await db.update(schema.fhirAutoSend).set({ pausedReason: "sign_in", pausedAt: clock }).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    expect(await expectStatus(admin.resumeAutoSend(actor, ctx()), 409)).toContain("Sign in");
    // Pause keeps the more telling reason.
    expect((await admin.pauseAutoSend(actor, ctx())).pausedReason).toBe("sign_in");

    await db
      .update(schema.fhirAutoSend)
      .set({ pausedReason: "restore", pausedAt: clock, stuckSince: clock })
      .where(eq(schema.fhirAutoSend.connectionId, connectionId));
    s = await admin.getAutoSendStatus(ctx());
    expect(s.state).toBe("paused");
    expect(s.startPrompt).toBeNull();
    // The card's "for 2 h" reads the stuck episode's start.
    expect(s.stuckSince).toBe(clock.toISOString());
    s = await admin.resumeAutoSend(actor, ctx());
    expect(s.state).toBe("on");
    expect(s.stuckSince).toBeNull();
    expect(s.startChoice).toBeNull();
    expect(s.startPrompt).toEqual({ neverSent: 1, notReady: 1, fromFile: 1 });
    const [row] = await db.select().from(schema.fhirAutoSend).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    expect(row.stuckSince).toBeNull();
    await admin.chooseStart(actor, { choice: "changes_only" }, ctx());
    expect((await logDetails()).filter((d) => d.startsWith("pause") || d.startsWith("resume"))).toEqual([
      "pause",
      "resume",
      "resume restore",
    ]);
  });

  test("counts, lists with names and reasons, retry", async () => {
    const t = (min: number) => new Date(clock.getTime() + min * 60_000);
    const base = { connectionId, firstChangedAt: t(-30), changedAt: t(-20), dueAt: t(-5) };
    await db.insert(schema.fhirOutbox).values([
      { ...base, patientId: ids.Ready, state: "waiting", firstChangedAt: t(-40) },
      { ...base, patientId: ids.Other, state: "waiting", dueAt: t(10) },
      { ...base, patientId: ids.NoGender, state: "not_ready", updatedAt: t(-3) },
      { ...base, patientId: ids.File, state: "from_file", updatedAt: t(-10) },
      {
        ...base,
        patientId: ids.Sent,
        state: "needs_attention",
        updatedAt: t(-1),
        lastSentAt: t(-1),
        lastSource: "auto",
        lastResult: {
          patientId: ids.Sent,
          ready: true,
          reasons: [],
          externalId: "s-1",
          items: [{ kind: "allergy", localId: ids.Sent, outcome: "changed_there", reason: "Changed in OpenEMR since Firstline sent it" }],
        },
      },
      { ...base, patientId: ids.Pulled, state: "failed", attempts: 4, lastError: "TypeError", updatedAt: t(-20) },
    ]);
    const s = await admin.getAutoSendStatus(ctx());
    expect(s.counts).toEqual({ waiting: 2, sent: 0, needs_attention: 1, not_ready: 1, from_file: 1, failed: 1 });
    expect(s.sentLast24h).toBe(1);
    expect(s.sentLastHour).toBe(1);
    expect(s.oldestWaitingSince).toBe(t(-40).toISOString());
    expect(s.nextDueAt).toBe(t(-5).toISOString());
    expect(s.serverTime).toBe(clock.toISOString());
    // Bounded work: one patient due (since t-5); two finished after that, two before it.
    expect(s.catchUp).toEqual({ due: 1, done: 2, since: t(-5).toISOString() });

    const waiting = await admin.listQueue({ state: "waiting", offset: 0 }, ctx());
    expect(waiting.rows.map((r) => r.name)).toEqual(["Zz P6cReady", "Zz P6cOther"]);
    expect(waiting.nextCursor).toBeNull();
    const attention = await admin.listQueue({ state: "needs_attention", offset: 0 }, ctx());
    expect(attention.rows).toHaveLength(1);
    expect(attention.rows[0].reasons).toEqual(["Changed in OpenEMR since Firstline sent it"]);
    expect(attention.rows[0].lastSource).toBe("auto");
    expect(attention.rows[0].recordNumber).toMatch(/^\d+$/);
    expect((await admin.listQueue({ state: "not_ready", offset: 0 }, ctx())).rows[0].reasons).toEqual(["No gender"]);
    expect((await admin.listQueue({ state: "from_file", offset: 0 }, ctx())).rows[0].reasons).toEqual([admin.FROM_FILE_REASON]);
    expect((await admin.listQueue({ state: "failed", offset: 0 }, ctx())).rows[0].reasons).toEqual(["TypeError"]);

    // One row: waiting, due now. A waiting row or an unknown patient: refused.
    clock = t(1);
    let r = await admin.retryAutoSend(actor, { patientId: ids.Sent }, ctx());
    expect(r.counts.needs_attention).toBe(0);
    expect(r.counts.waiting).toBe(3);
    const [sentRow] = await db.select().from(schema.fhirOutbox).where(eq(schema.fhirOutbox.patientId, ids.Sent));
    expect(sentRow.dueAt.toISOString()).toBe(clock.toISOString());
    await expectStatus(admin.retryAutoSend(actor, { patientId: ids.Ready }, ctx()), 409);
    await expectStatus(admin.retryAutoSend(actor, { patientId: "00000000-0000-4000-8000-0000000000fe" }, ctx()), 404);
    // Every failed and needs-attention row.
    r = await admin.retryAutoSend(actor, {}, ctx());
    expect(r.counts.failed).toBe(0);
    expect(r.counts.waiting).toBe(4);
    const [failedRow] = await db.select().from(schema.fhirOutbox).where(eq(schema.fhirOutbox.patientId, ids.Pulled));
    expect(failedRow.attempts).toBe(0);
    expect(failedRow.lastError).toBeNull();
  });

  test("off drops the waiting rows and keeps the rest; on again starts from now and asks again", async () => {
    let s = await admin.updateAutoSendSettings(actor, { mode: "off" }, ctx());
    expect(s.state).toBe("off");
    expect(s.counts.waiting).toBe(0);
    expect(s.counts.not_ready + s.counts.from_file).toBe(2);
    expect(s.startPrompt).toBeNull();
    await expectStatus(admin.pauseAutoSend(actor, ctx()), 409);
    await expectStatus(admin.retryAutoSend(actor, {}, ctx()), 409);
    await expectStatus(admin.chooseStart(actor, { choice: "changes_only" }, ctx()), 409);
    clock = new Date(clock.getTime() + 60 * 60_000);
    s = await admin.updateAutoSendSettings(actor, { mode: "all", confirmServer: SERVER }, ctx());
    expect(s.state).toBe("on");
    expect(s.startChoice).toBeNull();
    expect(s.startPrompt).not.toBeNull();
    const [row] = await db.select().from(schema.fhirAutoSend).where(eq(schema.fhirAutoSend.connectionId, connectionId));
    expect(row.onSince?.toISOString()).toBe(clock.toISOString());
    expect((await logDetails()).slice(-2)).toEqual(["off", "on all"]);
  });
});
