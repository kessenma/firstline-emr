// The surgical lead marker against a real Postgres (docs/features/anesthesia, round 2: leads
// are visible on a mission): the stored column takes the value, only an admin marks, only a
// member of the mission can be marked and the server refuses anyone else, planners and
// anesthesia leads keep their rule, and the marked member is to the planning rule exactly who
// they were before.
// Runs only when SURGICAL_LEAD_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (without --my-cases
// it adds the case lists by one demo reset first, as the CI job's template needs). Every row it
// writes is removed again.
//
//   SURGICAL_LEAD_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/my-cases/surgicalLead.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { MISSION_ROLES, membersOnlyRefusal, type MissionRole } from "@firstline/shared/my-cases";
import type { UserSession } from "@/lib/dal";

const url = process.env.SURGICAL_LEAD_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const MARKER: MissionRole = "surgical_lead";

describe.skipIf(!url)("the surgical lead marker on a scratch database", () => {
  let pool: Pool;
  let membership: typeof import("@/lib/missions/membership");
  let settings: typeof import("./settings");
  let scopes: typeof import("./scope");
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

  // Open, and not shown by anything above: the test before this one compares a CURRENT member.
  // Two rules count any marker row of a person without asking which marker it is (see
  // lib/surgicalLead.guard.test.ts). Until they ask, the marker is more than a label in these
  // two ways. Both need a change outside this file's feature (the read rule, the sync rules).
  test.todo("someone marked who then leaves the mission reads and changes its list like someone who was never marked");
  test.todo("a marked member's phone is sent what it was sent before (no drafts of the mission)");
});
