// My cases round 2 against a real Postgres (docs/features/my-cases/contract.md, Round 2):
// membership rows and their copy in users.missions, room teams and the fill, durations, date of
// birth and weight for planners only, a late call answer, and "In Surgery" making today's case.
// Runs only when MY_CASES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts --my-cases`. Every row
// it writes is removed again.
//
//   MY_CASES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/my-cases
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import type { UserSession } from "@/lib/dal";

const url = process.env.MY_CASES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("my cases round 2 on a scratch database", () => {
  let pool: Pool;
  let membership: typeof import("@/lib/missions/membership");
  let teams: typeof import("./roomTeams");
  let durations: typeof import("./durations");
  let cases: typeof import("./cases");
  let calls: typeof import("./calls");
  let start: typeof import("./patientStart");
  let appDb: typeof import("@/db").db;
  let amman: string;
  let admin: UserSession;
  let james: UserSession;
  let sara: UserSession;
  const madeCases: string[] = [];
  const patientStatus = new Map<string, string | null>();

  const q = async <T,>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[];
  const one = async <T,>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
  const sessionOf = async (email: string): Promise<UserSession> => {
    const u = await one<{ id: string; email: string; account_type: string; first_name: string; last_name: string; admin: boolean }>(
      `select u.id, u.email, u.account_type, u.first_name, u.last_name,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.email = $1`,
      [email],
    );
    return { isAuth: true, userId: u.id, email: u.email, accountType: u.account_type, isAdmin: u.admin, firstName: u.first_name, lastName: u.last_name, demoSpace: null };
  };
  const day = (n: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const patient = async (first: string) => {
    const p = await one<{ id: string; status: string | null }>("select id, status from patients where first_name = $1 and demo_space is null", [first]);
    if (!patientStatus.has(p.id)) patientStatus.set(p.id, p.status);
    return p.id;
  };

  beforeAll(async () => {
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    pool = new Pool({ connectionString: url, max: 3 });
    membership = await import("@/lib/missions/membership");
    teams = await import("./roomTeams");
    durations = await import("./durations");
    cases = await import("./cases");
    calls = await import("./calls");
    start = await import("./patientStart");
    appDb = (await import("@/db")).db;
    amman = (await one<{ id: string }>("select id from missions where name = 'Amman Orthopedic Mission'")).id;
    admin = await sessionOf("amira@demo.firstline.local");
    james = await sessionOf("james@demo.firstline.local");
    sara = await sessionOf("sara@demo.firstline.local");
  });

  afterAll(async () => {
    if (madeCases.length) {
      for (const t of ["case_calls", "case_assignments", "case_staff"]) {
        await pool.query(`delete from ${t} where case_id = any($1::uuid[])`, [madeCases]);
      }
      await pool.query("delete from surgical_cases where id = any($1::uuid[])", [madeCases]);
    }
    await pool.query("delete from case_room_teams where scope_key = 'org' or (scope_key = $1 and day > $2)", [amman, day(1)]);
    await pool.query("delete from case_list_drafts where scope_key = $1 and day > $2", [amman, day(1)]);
    for (const [id, status] of patientStatus) await pool.query("update patients set status = $2 where id = $1", [id, status]);
    await pool.query("delete from team_members where how = 'admin' and user_id = $1", [admin.userId]);
    await pool.end();
  });

  test("membership: rows through the module, users.missions follows, leaving keeps the row", async () => {
    const before = await one<{ missions: string[] | null }>("select missions from users where id = $1", [admin.userId]);
    expect(await membership.isMissionMember(appDb, admin.userId, amman)).toBe(false);
    const added = await membership.addMember(appDb, { userId: admin.userId, missionId: amman, how: "admin", byId: admin.userId });
    expect(added.changed).toBe(true);
    expect((await one<{ missions: string[] }>("select missions from users where id = $1", [admin.userId])).missions).toContain(amman);
    expect((await membership.addMember(appDb, { userId: admin.userId, missionId: amman, how: "admin" })).changed).toBe(false);
    expect(await membership.memberIdsOf(appDb, amman)).toContain(admin.userId);
    const removed = await membership.removeMember(appDb, { userId: admin.userId, missionId: amman, byId: admin.userId });
    expect(removed.changed).toBe(true);
    expect((await one<{ missions: string[] | null }>("select missions from users where id = $1", [admin.userId])).missions ?? []).toEqual(before.missions ?? []);
    const kept = await one<{ n: number }>("select count(*)::int as n from team_members where user_id = $1 and left_at is not null", [admin.userId]);
    expect(kept.n).toBeGreaterThan(0);
    // The backfill only fills accounts without rows: run again, it makes nothing.
    expect((await one<{ n: number }>("select team_members_backfill() as n")).n).toBe(0);
  });

  test("durations: the seeded finished cases give a median per operation and surgeon", async () => {
    const d = await durations.getDurations(amman, admin);
    const knee = d.operationSurgeon.find((s) => s.operationKey === "knee arthroscopy, right" && s.surgeonId === james.userId);
    expect(knee).toEqual({ operationKey: "knee arthroscopy, right", surgeonId: james.userId, minutes: 60, count: 3 });
    expect(d.operation.find((s) => s.operationKey === "achilles tendon repair, right")?.count).toBe(1);
    expect(d.minCases).toBe(3);
  });

  test("date of birth and weight: the mission's planner sees them, another clinician doesn't", async () => {
    const asPlanner = await cases.listCases({ missionId: amman, mine: false }, sara);
    // James: a clinician, not an admin, not a planner (Omar is an admin in the seed).
    const asOther = await cases.listCases({ missionId: amman, mine: false }, james);
    const item = asPlanner.cases.find((c) => c.status === "planned")!;
    expect(item.patient).toHaveProperty("dob");
    expect(asOther.cases.find((c) => c.id === item.id)!.patient).not.toHaveProperty("dob");
    expect(asOther.cases.find((c) => c.id === item.id)!.patient).not.toHaveProperty("weightKg");
    expect(item.expected?.source).toBeDefined();
    for (const w of asPlanner.waiting) expect(w).toHaveProperty("plannedOperation");
  });

  test("room teams live (the organization, Pick your own): set a team, the room's case takes it", async () => {
    const pid = await patient("Mariam");
    const planned = await cases.planCase({ patientId: pid, missionId: null, operation: "Made-up review", plannedOn: day(5), room: "Room R2" }, admin);
    madeCases.push(planned.case.id);
    const out = await teams.putRoomTeam({ missionId: null, day: day(5), room: "Room R2", surgeon: { userId: james.userId }, assistant: { name: "Made-up Helper" } }, admin);
    expect(out.team.surgeon?.userId).toBe(james.userId);
    expect(out.filled).toBe(2);
    const people = await q<{ role: string; name: string }>("select role, name from case_assignments where case_id = $1 and removed_at is null order by role", [planned.case.id]);
    expect(people.map((p) => p.role)).toEqual(["assistant", "surgeon"]);
    // Same team as yesterday, one day on: copied live.
    const copy = await teams.copyPreviousTeams({ missionId: null, day: day(6) }, admin);
    expect(copy.via).toBe("live");
    expect(copy.copiedFrom).toBe(day(5));
    expect(copy.teams[0]?.surgeon?.userId).toBe(james.userId);
  });

  test("room teams in draft mode: a planner gets use_draft, and copy writes the draft", async () => {
    await expect(teams.putRoomTeam({ missionId: amman, day: day(3), room: "OR 1", surgeon: { userId: james.userId } }, sara)).rejects.toMatchObject({ code: "use_draft" });
    const copy = await teams.copyPreviousTeams({ missionId: amman, day: day(3) }, sara);
    expect(copy.via).toBe("draft");
    expect(copy.copiedFrom).toBe(day(1));
    expect(Object.keys(copy.draft!.data.roomTeams ?? {}).sort()).toEqual(["OR 1", "OR 2"]);
  });

  test("a late call answer after the place was filled: taken, not an error", async () => {
    // Ahmad's specialty has holders (Fatima's has none in the seed).
    const pid = await patient("Ahmad");
    const planned = await cases.planCase({ patientId: pid, missionId: null, operation: "Made-up biopsy", plannedOn: day(7) }, admin);
    madeCases.push(planned.case.id);
    const sent = await calls.sendCall(planned.case.id, "surgeon", admin);
    expect(sent.recipients).toBeGreaterThan(0);
    const answerer = (await q<{ user_id: string }>(
      `select un.user_id from user_notifications un join notifications n on n.id = un.notification_id
        where n.category = 'case_list' and n.message like 'Can you take this?%' and n.patient_id = $1 and un.user_id <> $2`,
      [pid, james.userId],
    ))[0]!.user_id;
    await cases.assign(planned.case.id, { role: "surgeon", userId: james.userId }, admin);
    const who = await sessionOf((await one<{ email: string }>("select email from users where id = $1", [answerer])).email);
    const late = await calls.answerCall(sent.call.id, who, new Date().toISOString());
    expect(late.outcome).toBe("taken");
    const told = await one<{ n: number }>(
      `select count(*)::int as n from user_notifications un join notifications n on n.id = un.notification_id
        where un.user_id = $1 and n.message like 'Someone else took the surgeon place%'`,
      [answerer],
    );
    expect(told.n).toBe(1);
    await expect(calls.answerCall(sent.call.id, who)).rejects.toMatchObject({ code: "taken" });
  });

  test("In Surgery with no case today makes one and starts it; again: unchanged", async () => {
    const pid = await patient("Omid");
    const first = await start.startToday(pid, { missionId: null }, james);
    madeCases.push(first.body.case.id);
    expect(first.status).toBe(201);
    expect(first.body.made).toBe(true);
    expect(first.body.case.status).toBe("running");
    expect(first.body.case.startedAt).toBeTruthy();
    const again = await start.startToday(pid, { missionId: null }, james);
    expect(again.status).toBe(200);
    expect(again.body.made).toBe(false);
    expect(again.body.case.id).toBe(first.body.case.id);
  });

  // ── S2b: who reads a mission's list (Q24) ──
  test("read routes: a non-member gets the unknown-mission 404 on every one; members, planners and admins read", async () => {
    const irbid = (await one<{ id: string }>("select id from missions where name = 'Irbid Follow-up Clinic'")).id;
    // Youssef: a clinician, member of Amman only, no role at Irbid. Karim: triage, member of nothing.
    const youssef = await sessionOf("youssef@demo.firstline.local");
    const karim = await sessionOf("karim@demo.firstline.local");
    const huda = await sessionOf("huda@demo.firstline.local"); // Irbid's planner, not a member row
    const drafts = await import("./drafts");
    const scope = await import("./scope");
    const cli = await import("./cliCases");
    const from = day(-1);
    const to = day(40);
    const notFound = { code: "not_found", message: "Mission Not Found" };
    for (const who of [youssef, karim]) {
      await expect(cases.listCases({ missionId: irbid, mine: false }, who)).rejects.toMatchObject(notFound);
      await expect(drafts.getDrafts(irbid, from, to, who)).rejects.toMatchObject(notFound);
      await expect(teams.getRoomTeams(irbid, from, to, who)).rejects.toMatchObject(notFound);
      await expect(durations.getDurations(irbid, who)).rejects.toMatchObject(notFound);
      // The day list route reads its scope with loadReadableScope.
      await expect(scope.loadReadableScope(appDb, irbid, who)).rejects.toMatchObject(notFound);
      // The CLI export runs as the key's admin; with anyone else the same rule holds.
      await expect(cli.cliCaseList({ missionId: irbid, draft: false }, who, "http://x")).rejects.toMatchObject(notFound);
    }
    // The same answer as a mission that doesn't exist.
    await expect(cases.listCases({ missionId: "00000000-0000-4000-8000-000000000000", mine: false }, karim)).rejects.toMatchObject(notFound);
    // Allowed: a member (James), the planner (Huda, through mission_roles), an admin.
    for (const who of [james, huda, admin]) {
      expect((await cases.listCases({ missionId: irbid, mine: false, from, to }, who)).cases.length).toBeGreaterThan(0);
      expect((await teams.getRoomTeams(irbid, from, to, who)).missionId).toBe(irbid);
      expect((await durations.getDurations(irbid, who)).missionId).toBe(irbid);
    }
    expect((await drafts.getDrafts(irbid, from, to, huda)).drafts).toBeDefined();
    // The organization's own list stays open to every approved account.
    expect((await cases.listCases({ missionId: null, mine: false }, karim)).missionId).toBeNull();
    // A member of Amman reads Amman.
    expect((await cases.listCases({ missionId: amman, mine: false }, youssef)).cases.length).toBeGreaterThan(0);
  });

  test("My cases (mine=1) still lists a non-member's own cases on that mission", async () => {
    const irbid = (await one<{ id: string }>("select id from missions where name = 'Irbid Follow-up Clinic'")).id;
    const youssef = await sessionOf("youssef@demo.firstline.local");
    const c = await one<{ id: string; patient_id: string; planned_on: string }>(
      "select id, patient_id, planned_on::text from surgical_cases where mission_id = $1 and status = 'planned' order by planned_on limit 1",
      [irbid],
    );
    const row = await one<{ id: string }>(
      `insert into case_assignments (case_id, patient_id, mission_id, scope_key, user_id, name, role, state, via, published_at)
       values ($1, $2, $3::uuid, $5, $4, 'Youssef', 'assistant', 'on', 'planner', now()) returning id`,
      [c.id, c.patient_id, irbid, youssef.userId, irbid],
    );
    try {
      const mine = await cases.listCases({ missionId: irbid, mine: true, from: c.planned_on, to: c.planned_on }, youssef);
      expect(mine.cases.map((x) => x.id)).toEqual([c.id]);
      expect(mine.waiting).toEqual([]);
      const all = await cases.listCases({ mine: true, missionId: null, from: c.planned_on, to: c.planned_on }, youssef);
      expect(all.cases.map((x) => x.id)).toContain(c.id);
    } finally {
      await pool.query("delete from case_assignments where id = $1", [row.id]);
    }
  });

  // ── S2c: who changes a mission's list (Q24) ──
  const insertCase = async (missionId: string, patientId: string, d: string) => {
    const r = await one<{ id: string }>(
      `insert into surgical_cases (id, patient_id, mission_id, operation, status, created_at, created_by_name, device_id, planned_on, room)
       values (gen_random_uuid(), $1, $2, 'Made-up S2c case', 'planned', now(), 'Made-up test', 'test', $3, 'Clinic room') returning id`,
      [patientId, missionId, d],
    );
    madeCases.push(r.id);
    return r.id;
  };

  test("write routes: a non-member gets the unknown-mission 404 on every one", async () => {
    const irbid = (await one<{ id: string }>("select id from missions where name = 'Irbid Follow-up Clinic'")).id;
    const youssef = await sessionOf("youssef@demo.firstline.local"); // member of Amman only
    const drafts = await import("./drafts");
    const settings = await import("./settings");
    const chat = await import("./chat");
    const imports = await import("./importList");
    const pid = await patient("Mariam");
    const caseId = await insertCase(irbid, pid, day(9));
    const nf = { code: "not_found", message: "Mission Not Found" };
    const d = day(9);
    const writes: Array<[string, () => Promise<unknown>]> = [
      ["plan", () => cases.planCase({ patientId: pid, missionId: irbid, operation: "Made-up", plannedOn: d }, youssef)],
      ["put me on", () => cases.assign(caseId, { role: "assistant" }, youssef)],
      ["move", () => cases.patchCase(caseId, { room: "Room 9" }, youssef)],
      ["confirm", () => cases.confirmCase(caseId, youssef)],
      ["cancel", () => cases.cancelCase(caseId, "Made-up reason", youssef)],
      ["start", () => cases.startCase(caseId, {}, youssef)],
      ["call", () => calls.sendCall(caseId, "assistant", youssef)],
      ["room team", () => teams.putRoomTeam({ missionId: irbid, day: d, room: "Clinic room", surgeon: { userId: youssef.userId } }, youssef)],
      ["same team", () => teams.copyPreviousTeams({ missionId: irbid, day: d }, youssef)],
      ["save draft", () => drafts.saveDraft({ missionId: irbid, day: d, data: { version: 1, baseAt: new Date().toISOString(), cases: {}, assignments: {} }, editedOn: "web" }, youssef)],
      ["discard draft", () => drafts.discardDraft(irbid, d, youssef)],
      ["publish", () => drafts.publish({ missionId: irbid, days: [d] }, youssef)],
      ["local staff", () => settings.saveLocalStaff({ missionId: irbid, name: "Made-up Nurse" }, youssef)],
      ["role", () => settings.setRole({ missionId: irbid, userId: youssef.userId, role: "planner", on: true }, youssef)],
      ["settings", () => settings.putSettings({ missionId: irbid, reminderPush: false }, youssef)],
      ["chat post", () => chat.chatPost(irbid, d, youssef)],
      ["import", () => imports.importList({ missionId: irbid, rows: [], dryRun: true }, youssef)],
    ];
    for (const [label, write] of writes) {
      let error: unknown = null;
      try {
        await write();
      } catch (e) {
        error = e;
      }
      expect({ label, error: error && { code: (error as any).code, message: (error as any).message } }).toEqual({ label, error: nf });
    }
    // Nothing was written by any of them.
    expect((await one<{ n: number }>("select count(*)::int as n from case_assignments where case_id = $1", [caseId])).n).toBe(0);
    expect((await one<{ status: string; room: string; cancelled: boolean }>("select status, room, cancelled_at is not null as cancelled from surgical_cases where id = $1", [caseId]))).toEqual({ status: "planned", room: "Clinic room", cancelled: false });
    // A member (James) gets past the gate on the same case (the planning rule decides after it).
    const asMember = await cases.assign(caseId, { role: "assistant" }, james).catch((e) => e);
    expect(asMember?.code).not.toBe("not_found");
  });

  test("a non-member on the case still starts it and takes themselves off", async () => {
    const irbid = (await one<{ id: string }>("select id from missions where name = 'Irbid Follow-up Clinic'")).id;
    const youssef = await sessionOf("youssef@demo.firstline.local");
    const pid = await patient("Hassan");
    const caseA = await insertCase(irbid, pid, day(0));
    const caseB = await insertCase(irbid, pid, day(10));
    for (const c of [caseA, caseB]) {
      await pool.query(
        `insert into case_assignments (case_id, patient_id, mission_id, scope_key, user_id, name, role, state, via, published_at)
         values ($1, $2, $3::uuid, $4, $5, 'Youssef', 'surgeon', 'on', 'planner', now())`,
        [c, pid, irbid, irbid, youssef.userId],
      );
    }
    const started = await cases.startCase(caseA, {}, youssef);
    expect(started.case.status).toBe("running");
    const mine = await one<{ id: string }>("select id from case_assignments where case_id = $1 and user_id = $2", [caseB, youssef.userId]);
    const off = await cases.removeAssignment(mine.id, youssef).catch((e) => e);
    expect(off?.code).not.toBe("not_found");
  });

  test("a call reaches a non-member (no members: by specialty); answering makes them a member", async () => {
    const irbid = (await one<{ id: string }>("select id from missions where name = 'Irbid Follow-up Clinic'")).id;
    const pid = await patient("Ahmad");
    const caseId = await insertCase(irbid, pid, day(11));
    const left = await q<{ id: string }>("update team_members set left_at = now() where mission_id = $1 and left_at is null returning id", [irbid]);
    try {
      const sent = await calls.sendCall(caseId, "surgeon", admin);
      expect(sent.recipients).toBeGreaterThan(0);
      const reached = await q<{ user_id: string }>(
        `select un.user_id from user_notifications un join notifications n on n.id = un.notification_id where n.source_id = $1`,
        [sent.call.id],
      );
      expect(reached.length).toBe(sent.recipients);
      const who = await sessionOf((await one<{ email: string }>("select email from users where id = $1", [reached[0]!.user_id])).email);
      // Not reached: triage, no member, no notice.
      const karim = await sessionOf("karim@demo.firstline.local");
      await expect(calls.answerCall(sent.call.id, karim)).rejects.toMatchObject({ code: "not_found", message: "Mission Not Found" });
      const answer = await calls.answerCall(sent.call.id, who);
      expect(["on", "offered"]).toContain(answer.outcome);
      const row = await one<{ how: string; added_by_id: string; left_at: string | null }>(
        "select how, added_by_id, left_at from team_members where user_id = $1 and mission_id = $2 and left_at is null",
        [who.userId, irbid],
      );
      expect(row).toMatchObject({ how: "call", added_by_id: admin.userId, left_at: null });
      // Now a member: the mission's list reads for them.
      expect((await cases.listCases({ missionId: irbid, mine: false }, who)).missionId).toBe(irbid);
    } finally {
      await pool.query("delete from team_members where mission_id = $1 and how = 'call'", [irbid]);
      await pool.query("update team_members set left_at = null, left_by_id = null where id = any($1::uuid[])", [left.map((r) => r.id)]);
    }
  });
});
