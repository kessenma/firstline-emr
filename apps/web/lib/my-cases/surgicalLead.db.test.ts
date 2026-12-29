// The surgical lead marker against a real Postgres (docs/features/anesthesia, round 2: leads
// are visible on a mission): the stored column takes the value, only an admin marks, only a
// member of the mission can be marked and the server refuses anyone else, planners and
// anesthesia leads keep their rule, and a marked account is answered like the same account
// without the marker: as a member, after leaving the mission, and by the sync rules' parameter
// queries once they ask which marker a row is.
// Runs only when SURGICAL_LEAD_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (without --my-cases
// it adds the case lists by one demo reset first, as the CI job's template needs). Every row it
// writes is removed again.
//
//   SURGICAL_LEAD_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/my-cases/surgicalLead.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { MISSION_ROLES, PLANNING_MISSION_ROLES, membersOnlyRefusal, type MissionRole } from "@firstline/shared/my-cases";
import type { UserSession } from "@/lib/dal";

const url = process.env.SURGICAL_LEAD_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const MARKER: MissionRole = "surgical_lead";

// ── The sync rules' parameter queries, read as text ──────────────────────────────────────
const SYNC_RULES = readFileSync(join(import.meta.dir, "..", "..", "..", "..", "apps", "powersync-server", "config", "sync-rules.yaml"), "utf8");

/** Each bucket's parameter queries, one string per query. */
function parameterQueries(rules: string): Array<{ bucket: string; sql: string }> {
  const out: Array<{ bucket: string; sql: string }> = [];
  let bucket = "";
  let inParameters = false;
  let query: string[] | null = null;
  const flush = () => {
    if (bucket && query && query.length > 0) out.push({ bucket, sql: query.join(" ") });
    query = null;
  };
  for (const line of rules.split("\n")) {
    if (line.trim().startsWith("#")) continue;
    const named = /^  ([a-z_]+):\s*$/.exec(line);
    if (named) {
      flush();
      bucket = named[1];
      inParameters = false;
      continue;
    }
    const parameters = /^    parameters:(.*)$/.exec(line);
    if (parameters) {
      flush();
      inParameters = true;
      if (parameters[1].trim()) query = [parameters[1].trim()];
      continue;
    }
    if (/^    [a-z_]+:/.test(line)) {
      flush();
      inParameters = false;
      continue;
    }
    if (!inParameters) continue;
    const item = /^      - (.*)$/.exec(line);
    if (item) {
      flush();
      query = [item[1].trim()];
    } else if (line.trim() && query) (query as string[]).push(line.trim());
  }
  flush();
  return out;
}

/** The parameter queries that pick a bucket from the caller's own marker rows. */
const overOwnMarkers = (rules: string) =>
  parameterQueries(rules).filter((p) => /\bFROM mission_roles\b/i.test(p.sql) && p.sql.includes("request.user_id()"));

/** True when every such query asks which marker the row is. */
const asksWhichMarker = (rules: string) => overOwnMarkers(rules).length > 0 && overOwnMarkers(rules).every((p) => /\brole\b/.test(p.sql));

/** The rules with those queries asking for a marker that plans (plain SQL; the list is the shared one). */
const askingWhichMarker = (rules: string) =>
  rules.replace(
    /FROM mission_roles(\s+)WHERE user_id = request\.user_id\(\)/g,
    (found) => `${found} AND role IN (${PLANNING_MISSION_ROLES.map((role) => `'${role}'`).join(", ")})`,
  );

describe.skipIf(!url)("the surgical lead marker on a scratch database", () => {
  let pool: Pool;
  let membership: typeof import("@/lib/missions/membership");
  let settings: typeof import("./settings");
  let scopes: typeof import("./scope");
  let cases: typeof import("./cases");
  let charts: typeof import("@/lib/patient/chartAccessDb");
  let appDb: typeof import("@/db").db;
  let amman: string;
  let admin: UserSession;
  let james: UserSession; // a clinician on the Amman mission, no marker, no admin rights
  let sara: UserSession; // Amman's planner
  let karim: UserSession; // an approved account on no mission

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
  const rowsOf = async (userId: string, role: MissionRole = MARKER, scopeKey: string = amman) =>
    (await one<{ n: number }>("select count(*)::int as n from mission_roles where user_id = $1 and role = $2 and scope_key = $3 and demo_space is null", [userId, role, scopeKey])).n;
  const refusal = async (run: () => Promise<unknown>) => {
    try {
      await run();
      return null;
    } catch (e) {
      const err = e as { code?: string; message?: string };
      return { code: err.code, message: err.message };
    }
  };

  beforeAll(async () => {
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    pool = new Pool({ connectionString: url, max: 3 });
    // Mission members and case lists come with `seed-demo.ts --my-cases`. A database seeded
    // without them (as the CI job's template is) gets them the way a demo server does.
    const lists = await one<{ n: number }>("select count(*)::int as n from case_assignments");
    if (lists.n === 0) {
      const demoBefore = process.env.DEMO_MODE;
      const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;
      process.env.DEMO_MODE = "true";
      process.env.DEMO_REVIEWER_PASSWORD = `lead-test-${Date.now()}`;
      try {
        await pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
        const reset = await import("@/lib/demo/reset");
        expect((await reset.resetDemo()).outcome).toBe("reset");
      } finally {
        if (demoBefore === undefined) delete process.env.DEMO_MODE;
        else process.env.DEMO_MODE = demoBefore;
        if (reviewerBefore === undefined) delete process.env.DEMO_REVIEWER_PASSWORD;
        else process.env.DEMO_REVIEWER_PASSWORD = reviewerBefore;
      }
    }
    membership = await import("@/lib/missions/membership");
    settings = await import("./settings");
    scopes = await import("./scope");
    cases = await import("./cases");
    charts = await import("@/lib/patient/chartAccessDb");
    appDb = (await import("@/db")).db;
    amman = (await one<{ id: string }>("select id from missions where name = 'Amman Orthopedic Mission'")).id;
    admin = await sessionOf("amira@demo.firstline.local");
    james = await sessionOf("james@demo.firstline.local");
    sara = await sessionOf("sara@demo.firstline.local");
    karim = await sessionOf("karim@demo.firstline.local");
  });

  afterAll(async () => {
    await pool.query("delete from mission_roles where demo_space is null and user_id = any($1::uuid[])", [[james.userId, karim.userId]]);
    await pool.query("delete from mission_roles where demo_space is null and scope_key = 'org' and role = $1", [MARKER]);
    await pool.query("delete from team_members where how = 'admin' and user_id = $1", [karim.userId]);
    await pool.end();
  });

  test("the stored column takes every marker as it is", async () => {
    const column = await one<{ data_type: string; character_maximum_length: number | null }>(
      "select data_type, character_maximum_length from information_schema.columns where table_name = 'mission_roles' and column_name = 'role'",
    );
    expect(column.data_type).toBe("character varying");
    for (const role of MISSION_ROLES) expect(role.length).toBeLessThanOrEqual(column.character_maximum_length ?? 0);
    // No list of allowed values on the column either: nothing to migrate.
    const checks = await q<{ def: string }>(
      "select pg_get_constraintdef(c.oid) as def from pg_constraint c join pg_class t on t.oid = c.conrelid where t.relname = 'mission_roles' and c.contype = 'c'",
    );
    expect(checks.filter((c) => /role/.test(c.def))).toEqual([]);
  });

  test("the request's role is one of the three markers", () => {
    const body = (role: unknown) => ({ missionId: amman, userId: james.userId, role, on: true });
    for (const role of MISSION_ROLES) expect(settings.validateRoleInput(body(role)).role).toBe(role);
    for (const role of ["lead", "surgeon", "admin", "", null, 3]) {
      const refused = (() => {
        try {
          settings.validateRoleInput(body(role));
          return null;
        } catch (e) {
          return (e as { code?: string }).code;
        }
      })();
      expect(refused).toBe("invalid");
    }
  });

  test("an admin marks a member of the mission, and takes the marker away again", async () => {
    expect(await membership.isMissionMember(appDb, james.userId, amman)).toBe(true);
    expect(await rowsOf(james.userId)).toBe(0);
    const marked = await settings.setRole({ missionId: amman, userId: james.userId, role: MARKER, on: true }, admin);
    expect(marked.roles.filter((r) => r.userId === james.userId).map((r) => r.role)).toEqual([MARKER]);
    expect(await rowsOf(james.userId)).toBe(1);
    // Marking twice keeps one row.
    await settings.setRole({ missionId: amman, userId: james.userId, role: MARKER, on: true }, admin);
    expect(await rowsOf(james.userId)).toBe(1);
    const unmarked = await settings.setRole({ missionId: amman, userId: james.userId, role: MARKER, on: false }, admin);
    expect(unmarked.roles.some((r) => r.userId === james.userId)).toBe(false);
    expect(await rowsOf(james.userId)).toBe(0);
  });

  test("someone who is not on the mission is refused by the server, and nothing is written", async () => {
    expect(await membership.isMissionMember(appDb, karim.userId, amman)).toBe(false);
    const refused = await refusal(() => settings.setRole({ missionId: amman, userId: karim.userId, role: MARKER, on: true }, admin));
    expect(refused).toEqual({ code: "invalid", message: membersOnlyRefusal(MARKER) });
    expect(await rowsOf(karim.userId)).toBe(0);
    // The organization's own list has no members: nobody can be marked there.
    const org = await refusal(() => settings.setRole({ missionId: null, userId: james.userId, role: MARKER, on: true }, admin));
    expect(org).toEqual({ code: "invalid", message: membersOnlyRefusal(MARKER) });
    expect(await rowsOf(james.userId, MARKER, "org")).toBe(0);
  });

  test("planners and anesthesia leads keep their rule: any approved account", async () => {
    for (const role of ["planner", "anesthesia_lead"] as const) {
      const marked = await settings.setRole({ missionId: amman, userId: karim.userId, role, on: true }, admin);
      expect(marked.roles.some((r) => r.userId === karim.userId && r.role === role)).toBe(true);
      await settings.setRole({ missionId: amman, userId: karim.userId, role, on: false }, admin);
      expect(await rowsOf(karim.userId, role)).toBe(0);
    }
  });

  test("only an admin marks: a member and the mission's planner are refused", async () => {
    for (const who of [james, sara]) {
      const refused = await refusal(() => settings.setRole({ missionId: amman, userId: james.userId, role: MARKER, on: true }, who));
      expect(refused?.code).toBe("not_allowed");
    }
    expect(await rowsOf(james.userId)).toBe(0);
  });

  test("the marker of someone who has left the mission can still be taken away", async () => {
    await membership.addMember(appDb, { userId: karim.userId, missionId: amman, how: "admin", byId: admin.userId });
    await settings.setRole({ missionId: amman, userId: karim.userId, role: MARKER, on: true }, admin);
    expect(await rowsOf(karim.userId)).toBe(1);
    await membership.removeMember(appDb, { userId: karim.userId, missionId: amman, byId: admin.userId });
    // Marking them again is refused now; taking the marker away is not.
    expect((await refusal(() => settings.setRole({ missionId: amman, userId: karim.userId, role: MARKER, on: true }, admin)))?.code).toBe("invalid");
    await settings.setRole({ missionId: amman, userId: karim.userId, role: MARKER, on: false }, admin);
    expect(await rowsOf(karim.userId)).toBe(0);
  });

  test("the marked member is to the planning rule who they were before", async () => {
    const seen = async () => {
      const scope = await scopes.loadScope(appDb, amman, james);
      const sees = await scopes.privateViewer(appDb, james);
      return {
        actor: scopes.actorOf(james, scope),
        onACase: scopes.actorOf(james, scope, { onCase: true, onCaseRoles: ["surgeon"] }),
        mine: settings.settingsResponse(scope, james).mine,
        hasPlanner: scope.hasPlanner,
        planners: scopes.plannersOf(scope),
        reads: await scopes.canReadMission(appDb, scope, james),
        writes: await scopes.canWriteMission(appDb, scope, james),
        seesBirthDates: sees(amman),
        settings: scope.settings,
      };
    };
    const before = await seen();
    await settings.setRole({ missionId: amman, userId: james.userId, role: MARKER, on: true }, admin);
    const after = await seen();
    await settings.setRole({ missionId: amman, userId: james.userId, role: MARKER, on: false }, admin);
    expect(after).toEqual(before);
    expect(before.actor.isPlanner || before.actor.isAnesthesiaLead || before.actor.isAdmin).toBe(false);
  });

  // The test above compares a CURRENT member. These compare someone who has left: a marker row
  // stays until an admin takes it away, so it must count for nothing by itself.
  const leave = (who: UserSession) => membership.removeMember(appDb, { userId: who.userId, missionId: amman, byId: admin.userId });
  const comeBack = (who: UserSession) =>
    pool.query("update team_members set left_at = null, left_by_id = null where user_id = $1 and mission_id = $2 and demo_space is null", [who.userId, amman]);
  const mark = (who: UserSession, role: MissionRole, on: boolean) => settings.setRole({ missionId: amman, userId: who.userId, role, on }, admin);

  test("someone marked who then leaves the mission reads and changes its list like someone who was never marked", async () => {
    const seen = async () => {
      const scope = await scopes.loadScope(appDb, amman, james);
      return {
        reads: await scopes.canReadMission(appDb, scope, james),
        writes: await scopes.canWriteMission(appDb, scope, james),
        readable: await refusal(() => scopes.loadReadableScope(appDb, amman, james)),
        writable: await refusal(() => scopes.loadWritableScope(appDb, amman, james)),
        actor: scopes.actorOf(james, scope),
      };
    };
    try {
      await mark(james, MARKER, true);
      await leave(james);
      expect(await rowsOf(james.userId)).toBe(1);
      const withTheRow = await seen();
      await mark(james, MARKER, false);
      const withoutIt = await seen();
      expect(withTheRow).toEqual(withoutIt);
      const unknownMission = { code: "not_found", message: "Mission Not Found" };
      expect(withoutIt).toMatchObject({ reads: false, writes: false, readable: unknownMission, writable: unknownMission });
    } finally {
      await mark(james, MARKER, false);
      await comeBack(james);
    }
    expect(await membership.isMissionMember(appDb, james.userId, amman)).toBe(true);
  });

  test("the markers that plan keep what they had: their holders read and change the list, member or not", async () => {
    expect([...PLANNING_MISSION_ROLES]).toEqual(["planner", "anesthesia_lead"]);
    for (const role of PLANNING_MISSION_ROLES) {
      const can = async (who: UserSession) => {
        const scope = await scopes.loadScope(appDb, amman, who);
        return [await scopes.canReadMission(appDb, scope, who), await scopes.canWriteMission(appDb, scope, who)];
      };
      // Someone who was never on the mission (contract: any approved account may hold these).
      expect(await can(karim)).toEqual([false, false]);
      await mark(karim, role, true);
      expect({ role, can: await can(karim) }).toEqual({ role, can: [true, true] });
      await mark(karim, role, false);
      // Someone who leaves with the marker keeps reading, as before.
      try {
        await mark(james, role, true);
        await leave(james);
        expect({ role, can: await can(james) }).toEqual({ role, can: [true, true] });
      } finally {
        await mark(james, role, false);
        await comeBack(james);
      }
    }
  });

  test("the marker is no way to a case, and so none to a chart, for someone who has left", async () => {
    const hassan = (await one<{ id: string }>("select id from patients where first_name = 'Hassan' and demo_space is null")).id;
    const casesOfHassan = async () => (await one<{ n: number }>("select count(*)::int as n from surgical_cases where patient_id = $1", [hassan])).n;
    const onHisTeam = async () => (await one<{ n: number }>("select count(*)::int as n from patient_care_team where patient_id = $1 and user_id = $2", [hassan, james.userId])).n;
    const chart = async () => (await charts.checkChartAccess(james, hassan)).status;
    const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(new Date(Date.now() + 86_400_000));
    const before = { cases: await casesOfHassan(), team: await onHisTeam(), chart: await chart() };
    expect(before.chart).not.toBe("allowed");
    try {
      await mark(james, MARKER, true);
      await leave(james);
      const refused = await refusal(() => cases.planCase({ patientId: hassan, missionId: amman, operation: "Made-up operation", plannedOn: tomorrow }, james));
      expect(refused).toEqual({ code: "not_found", message: "Mission Not Found" });
      expect({ cases: await casesOfHassan(), team: await onHisTeam(), chart: await chart() }).toEqual(before);
    } finally {
      await mark(james, MARKER, false);
      await comeBack(james);
    }
  });

  // What a phone is sent is decided by the sync rules' parameter queries. Run here as plain
  // SQL for one account (request.user_id() replaced), one list of values per bucket.
  const bucketsOf = async (rules: string, userId: string) => {
    const out: Record<string, string[]> = {};
    for (const { bucket, sql } of parameterQueries(rules)) {
      let values: string[];
      try {
        const res = await pool.query(sql.replaceAll("request.user_id()", `'${userId}'::uuid`));
        values = res.rows.map((r) => Object.values(r).join("|"));
      } catch {
        values = ["(not plain SQL)"];
      }
      if (values.length > 0) out[bucket] = [...new Set([...(out[bucket] ?? []), ...values])].sort();
    }
    return out;
  };
  const phoneInFourStates = async (rules: string) => {
    try {
      const member = await bucketsOf(rules, james.userId);
      await mark(james, MARKER, true);
      const markedMember = await bucketsOf(rules, james.userId);
      await leave(james);
      const leftWithTheRow = await bucketsOf(rules, james.userId);
      await mark(james, MARKER, false);
      const left = await bucketsOf(rules, james.userId);
      return { member, markedMember, left, leftWithTheRow };
    } finally {
      await mark(james, MARKER, false);
      await comeBack(james);
    }
  };

  test("with parameter queries that ask for a marker that plans, a phone is sent the same with the marker as without", async () => {
    const rules = asksWhichMarker(SYNC_RULES) ? SYNC_RULES : askingWhichMarker(SYNC_RULES);
    expect(asksWhichMarker(rules)).toBe(true);
    const phone = await phoneInFourStates(rules);
    expect(phone.markedMember).toEqual(phone.member);
    expect(phone.leftWithTheRow).toEqual(phone.left);
    // The queries still give something: a member has the mission's list, a planner its drafts.
    expect(phone.member.case_list_mission).toContain(amman);
    expect(phone.left.case_list_mission ?? []).not.toContain(amman);
    const planner = await bucketsOf(rules, sara.userId);
    expect(planner.case_drafts).toContain(amman);
    expect(planner).toEqual(await bucketsOf(SYNC_RULES, sara.userId));
  });

  // The same on the sync rules as they are in this tree. It runs once their parameter queries
  // over marker rows ask which marker (they are changed with the sync service, not here).
  test.skipIf(!asksWhichMarker(SYNC_RULES))("a marked member's phone is sent what it was sent before (no drafts of the mission)", async () => {
    const phone = await phoneInFourStates(SYNC_RULES);
    expect(phone.markedMember).toEqual(phone.member);
    expect(phone.leftWithTheRow).toEqual(phone.left);
  });
});
