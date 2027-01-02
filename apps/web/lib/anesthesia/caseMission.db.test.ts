// lib/anesthesia/caseMission.db.test.ts
// The mission a client names for a new case, with the real route handler against a real
// Postgres (POST /api/anesthesia/cases; the rule is in ./caseMission.ts and in
// @firstline/shared/anesthesia caseMission.ts):
//
//   * a case started from a chart is stored on the mission the patient is planned on, and on a
//     mission the person who starts it is on;
//   * a mission the patient has no case on and the caller is not on is left out: the case is
//     kept, with no mission. So is a mission of another person's, and one the caller has left;
//   * the plan the phone read may have been cancelled or started, and its mission completed,
//     by the time the case arrives: the case still goes on it;
//   * a body with no mission is stored with none, as before, whatever the patient is planned
//     on; a case sent again is answered unchanged; a planned case from the list keeps its
//     mission; a short case with no mission named still takes its patient's own.
//
// Runs only when ANESTHESIA_CASE_MISSION_TEST_DATABASE_URL points at a scratch database built
// with `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It makes its
// own missions, people and patients (made-up, addresses at example.test), replaces the session
// module for its whole process and ends the app's connection pool: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { CLINICIAN } from "@firstline/shared/user";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.ANESTHESIA_CASE_MISSION_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

type Handler = (request: NextRequest) => Promise<Response>;

describe.skipIf(!url)("the mission of a new anesthesia case, on a scratch database", () => {
  let pool: Pool;
  let current: UserSession | null = null;
  const stand = dalStandIn(() => current);
  const q = async <T = Record<string, any>>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, any>>(text: string, values: unknown[] = []) => (await q<T>(text, values))[0]!;

  let casesRoute: typeof import("@/app/api/anesthesia/cases/route");
  let membership: typeof import("@/lib/missions/membership");
  let assign: typeof import("@/lib/specialties/assign");
  let beta: typeof import("@/lib/betaFeatures");
  let appDb: (typeof import("@/db"))["db"];

  const tag = randomUUID().slice(0, 8);
  const A = { id: "", name: `Made-up mission A ${tag}` };
  const B = { id: "", name: `Made-up mission B ${tag}` };
  const DONE = { id: "", name: `Made-up mission done ${tag}` };
  const SPINE = "Spine";
  const people: Record<string, UserSession> = {};
  const patientIds: string[] = [];
  const saved = { demo: process.env.DEMO_MODE };

  async function person(name: string): Promise<UserSession> {
    const email = `zz-casemission-${name}-${tag}@example.test`;
    const row = await one<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized) values ($1, 'Made-up', $2, $3, true) returning id`,
      [email, name, CLINICIAN],
    );
    expect((await assign.assignPersonSpecialties(appDb, row.id, [SPINE])).ok).toBe(true);
    const session: UserSession = {
      isAuth: true,
      userId: row.id,
      email,
      accountType: CLINICIAN,
      isAdmin: false,
      doctorSpecialty: [SPINE],
      firstName: "Made-up",
      lastName: name,
      demoSpace: null,
    };
    people[name] = session;
    return session;
  }

  async function mission(m: { id: string; name: string }, status: "active" | "completed" = "active") {
    m.id = (await one<{ id: string }>(`insert into missions (name, country, status) values ($1, 'Made-up land', $2) returning id`, [m.name, status])).id;
  }
  const join = (who: UserSession, m: { id: string }) => membership.addMember(appDb, { userId: who.userId, missionId: m.id, how: "admin" });
  const leave = (who: UserSession, m: { id: string }) => membership.removeMember(appDb, { userId: who.userId, missionId: m.id });

  /** A patient with no mission of their own, unless one is given. */
  async function patient(own: { id: string } | null = null): Promise<string> {
    const row = await one<{ id: string }>(
      `insert into patients (first_name, last_name, gender, mission_id) values ('Zed', 'Madeup', 'Female', $1) returning id`,
      [own?.id ?? null],
    );
    expect((await assign.assignPatientSpecialties(appDb, row.id, [SPINE])).ok).toBe(true);
    patientIds.push(row.id);
    return row.id;
  }

  /** A case on a mission's list, written as the case list writes one. */
  async function listed(patientId: string, m: { id: string }, over: { status?: string; cancelled?: boolean } = {}): Promise<string> {
    const id = randomUUID();
    await q(
      `insert into surgical_cases (id, patient_id, mission_id, operation, status, created_at, created_by_name, device_id, planned_on, cancelled_at)
       values ($1, $2, $3, 'Made-up planned operation', $4, now(), 'Made-up planner', 'web', current_date, $5)`,
      [id, patientId, m.id, over.status ?? "planned", over.cancelled ? new Date() : null],
    );
    return id;
  }

  async function postCase(as: UserSession, body: Record<string, unknown>): Promise<{ status: number; body: any }> {
    current = as;
    const request = new NextRequest("http://localhost/api/anesthesia/cases", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });
    const response = await (casesRoute.POST as Handler)(request);
    return { status: response.status, body: await response.json().catch(() => null) };
  }

  const MONITORS = Object.fromEntries(["pulse_oximeter", "bp_cuff", "ecg", "capnography", "temperature"].map((k) => [k, { inUse: k === "pulse_oximeter" }]));
  /** The body a phone sends for a case started from a chart: its local row, column names and all. */
  const fromChart = (patientId: string, missionId: string | null | undefined, over: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    patient_id: patientId,
    ...(missionId === undefined ? {} : { mission_id: missionId }),
    operation: "Made-up operation",
    staffing_mode: "provider",
    monitors: JSON.stringify(MONITORS),
    created_at: new Date(Date.now() - 60_000).toISOString(),
    device_id: "device-a",
    ...over,
  });
  const storedMission = async (caseId: string) => (await one<{ mission_id: string | null }>(`select mission_id from surgical_cases where id = $1`, [caseId])).mission_id;

  /** Starts a case and answers the mission the server stored for it. */
  async function started(as: UserSession, patientId: string, missionId: string | null | undefined): Promise<string | null> {
    const body = fromChart(patientId, missionId);
    const made = await postCase(as, body);
    expect({ status: made.status, errors: made.body?.errors }).toEqual({ status: 201, errors: undefined });
    const stored = await storedMission(body.id);
    // The answer says what was stored.
    expect(made.body.case.missionId).toBe(stored);
    return stored;
  }

  beforeAll(async () => {
    process.env.DEMO_MODE = "";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    mock.module("@/lib/dal", () => stand.module);

    pool = new Pool({ connectionString: url, max: 3 });
    appDb = (await import("@/db")).db;
    membership = await import("@/lib/missions/membership");
    assign = await import("@/lib/specialties/assign");
    beta = await import("@/lib/betaFeatures");
    casesRoute = await import("@/app/api/anesthesia/cases/route");

    await mission(A);
    await mission(B);
    await mission(DONE, "completed");
    await person("onA");
    await person("onNone");
    await person("leftA");
    await join(people.onA, A);
    await join(people.leftA, A);
    await leave(people.leftA, A);
    await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, true, people.onA.userId);
  });

  afterAll(async () => {
    current = null;
    if (saved.demo === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = saved.demo;
    const userIds = Object.values(people).map((p) => p.userId);
    await q(`delete from chart_access_log where patient_id = any($1::uuid[])`, [patientIds]).catch(() => undefined);
    await q(`delete from patients where id = any($1::uuid[])`, [patientIds]);
    await q(`delete from team_members where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from missions where id = any($1::uuid[])`, [[A.id, B.id, DONE.id]]);
    await q(`delete from org_feature_flags where key = $1`, [ANESTHESIA_RECORD_FEATURE]);
    await q(`delete from users where id = any($1::uuid[])`, [userIds]);
    await pool.end();
    stand.handOver();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("planned on a mission: a case from the chart is stored on it, whoever with the chart starts it", async () => {
    const p = await patient();
    await listed(p, B);
    // Not on B, and not on any mission: the patient's plan is what counts.
    expect(await started(people.onA, p, B.id)).toBe(B.id);
    expect(await started(people.onNone, p, B.id)).toBe(B.id);
  });

  test("planned on none: a mission the person is on is stored", async () => {
    const p = await patient();
    expect(await started(people.onA, p, A.id)).toBe(A.id);
  });

  test("a mission the patient has no case on and the caller is not on is left out; the case is kept", async () => {
    const p = await patient();
    // Another mission that exists; the caller is on A only.
    expect(await started(people.onA, p, B.id)).toBeNull();
    // On no mission at all.
    expect(await started(people.onNone, p, A.id)).toBeNull();
    // A member once, not now.
    expect(await started(people.leftA, p, A.id)).toBeNull();
    // Another patient's plan gives this patient nothing.
    const other = await patient();
    await listed(other, B);
    expect(await started(people.onA, p, B.id)).toBeNull();
    // Each of those cases is on the server, running, with everything else as sent.
    const kept = await q(`select status, operation, mission_id from surgical_cases where patient_id = $1 order by created_at`, [p]);
    expect(kept).toHaveLength(4);
    for (const c of kept) expect(c).toEqual({ status: "running", operation: "Made-up operation", mission_id: null });
  });

  test("a mission the server does not have is left out, as it always was", async () => {
    const p = await patient();
    expect(await started(people.onA, p, randomUUID())).toBeNull();
  });

  test("the plan was cancelled, or started, or its mission completed, before the case arrived: it still goes on it", async () => {
    const cancelled = await patient();
    await listed(cancelled, B, { cancelled: true });
    expect(await started(people.onNone, cancelled, B.id)).toBe(B.id);

    const running = await patient();
    await listed(running, B, { status: "running" });
    expect(await started(people.onNone, running, B.id)).toBe(B.id);

    const done = await patient();
    await listed(done, DONE);
    expect(await started(people.onNone, done, DONE.id)).toBe(DONE.id);
  });

  test("a body with no mission is stored with none, whatever the patient is planned on", async () => {
    const p = await patient(A);
    await listed(p, A);
    expect(await started(people.onA, p, undefined)).toBeNull();
    expect(await started(people.onA, p, null)).toBeNull();
  });

  test("a case sent again is answered unchanged, also after its person left the mission", async () => {
    const p = await patient();
    const who = await person("leavesLater");
    await join(who, A);
    const body = fromChart(p, A.id);
    expect((await postCase(who, body)).status).toBe(201);
    await leave(who, A);
    const again = await postCase(who, body);
    expect(again.status).toBe(200);
    expect(again.body.case.missionId).toBe(A.id);
    expect(await storedMission(body.id)).toBe(A.id);
    expect((await q(`select id from surgical_cases where patient_id = $1`, [p])).length).toBe(1);
  });

  test("a case that exists is not touched: the planned case keeps its mission, row for row", async () => {
    const p = await patient();
    const plannedId = await listed(p, B);
    const before = await one(`select * from surgical_cases where id = $1`, [plannedId]);
    expect(await started(people.onA, p, B.id)).toBe(B.id);
    expect(await started(people.onA, p, A.id)).toBe(A.id);
    expect(await one(`select * from surgical_cases where id = $1`, [plannedId])).toEqual(before);
  });

  test("a short case that names no mission still takes its patient's own, and a named one passes the same rule", async () => {
    const short = (patientId: string, missionId?: string) => ({
      id: randomUUID(),
      patientId,
      kind: "short",
      shortKind: "line",
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      deviceId: "device-a",
      ...(missionId ? { missionId } : {}),
    });
    const p = await patient(B);
    const plain = short(p);
    expect((await postCase(people.onNone, plain)).status).toBe(201);
    expect(await storedMission(plain.id)).toBe(B.id);
    // Named and allowed (the caller is on A): stored.
    const named = short(p, A.id);
    expect((await postCase(people.onA, named)).status).toBe(201);
    expect(await storedMission(named.id)).toBe(A.id);
    // Named and not allowed: left out, and the short case falls back to its patient's own mission.
    const p2 = await patient(B);
    const refused = short(p2, A.id);
    expect((await postCase(people.onNone, refused)).status).toBe(201);
    expect(await storedMission(refused.id)).toBe(B.id);
  });
});
