// People a demo visitor may name in My cases, and the people a mission lists, against a real
// Postgres (docs/features/demo-per-visitor.md). Accounts are not copied per visitor the way
// patients are: a visitor's space holds their own accounts, and the rest of the seeded clinic
// stays in no space. So a visitor marks, assigns and lists the seeded clinic and their own
// accounts; never another visitor's, nor the seeded account their own was copied from.
//
// Before: marking anyone but oneself in a mission's Cases settings answered "Account Not Found"
// (the lookup matched the visitor's own space only), and GET /api/missions/{id}/members listed
// the visitor twice (their own copy of Amira and the seeded Amira, a member of both missions).
//
// Runs only when MY_CASES_DEMO_ACCOUNTS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the demo
// marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only. It sets
// DEMO_MODE for this process only.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { CLINICIAN } from "@firstline/shared/user";
import type { UserSession } from "@/lib/dal";
import type { DemoChoice } from "@/lib/demo/entryChoice";
import { seedId } from "@/lib/demo/seed";

const url = process.env.MY_CASES_DEMO_ACCOUNTS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("people a demo visitor names in My cases, on a scratch database", () => {
  let pool: Pool;
  let demoSession: typeof import("@/lib/demo/session");
  let settings: typeof import("./settings");
  const saved = { mode: process.env.DEMO_MODE, jwt: process.env.JWT_SECRET, nextAuth: process.env.NEXTAUTH_SECRET };

  const amira = seedId("users", "amira");
  const omar = seedId("users", "omar");
  const sara = seedId("users", "sara");
  const amman = seedId("missions", "amman");

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  const kind = (role: "triage" | "doctor", adminRights: boolean): DemoChoice => ({
    resume: false,
    role,
    adminRights,
    accountType: role === "triage" ? "Triage" : CLINICIAN,
    specialty: null,
  });
  let nextAddress = 0;
  const enter = async (wanted: DemoChoice, key: string | null) => {
    const entry = await demoSession.enterDemo(wanted, `198.51.100.${(nextAddress += 1)}`, key);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };
  const sessionOf = async (userId: string): Promise<UserSession> => {
    const [u] = await q<{ email: string; account_type: string; demo_space: string | null; admin: boolean; first_name: string; last_name: string }>(
      `select u.email, u.account_type, u.demo_space, u.first_name, u.last_name,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.id = $1`,
      [userId],
    );
    return {
      isAuth: true,
      userId,
      email: u.email,
      accountType: u.account_type,
      isAdmin: u.admin,
      firstName: u.first_name,
      lastName: u.last_name,
      demoSpace: u.demo_space,
    } as UserSession;
  };
  const planners = async (missionId: string, session: UserSession) =>
    (await settings.getSettings(missionId, session)).roles
      .filter((r) => r.role === "planner")
      .map((r) => r.userId)
      .sort();
  const mark = (session: UserSession, userId: string, on = true) =>
    settings.setRole({ missionId: amman, userId, role: "planner", on }, session);

  let members: (missionId: string, as: string) => Promise<string[]>;
  let visitorA = ""; // admin (triage with admin rights)
  let visitorADoctor = ""; // the same visitor's doctor account
  let visitorB = ""; // another visitor, admin

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    process.env.JWT_SECRET = "made-up-secret-for-the-my-cases-demo-test-0123";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-my-cases-demo";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 3 });
    demoSession = await import("@/lib/demo/session");
    const reset = await import("@/lib/demo/reset");
    settings = await import("./settings");
    await pool.query("update demo_visitors set left_at = now()");
    await pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
    expect((await reset.resetDemo()).outcome).toBe("reset");

    const a = await enter(kind("triage", true), null);
    visitorA = a.user.id;
    visitorADoctor = (await enter(kind("doctor", false), a.visitor)).user.id;
    visitorB = (await enter(kind("triage", true), null)).user.id;

    const { NextRequest } = await import("next/server");
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const route = await import("@/app/api/missions/[missionId]/members/route");
    members = async (missionId, as) => {
      const [row] = await q<{ email: string; token_version: number }>("select email, token_version from users where id = $1", [as]);
      const token = signSessionToken({ id: as, email: row.email, sessionId: await startedSessionId(as) }, row.token_version);
      const res = await route.GET(
        new NextRequest(`http://localhost/api/missions/${missionId}/members`, { headers: { authorization: `Bearer ${token}` } }),
        { params: Promise.resolve({ missionId }) },
      );
      expect(res.status).toBe(200);
      return ((await res.json()) as { members: { id: string }[] }).members.map((m) => m.id).sort();
    };
  });

  afterAll(async () => {
    for (const [name, value] of [
      ["DEMO_MODE", saved.mode],
      ["JWT_SECRET", saved.jwt],
      ["NEXTAUTH_SECRET", saved.nextAuth],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the seeded clinic stays in no space; each visitor's accounts are in their own", async () => {
    const rows = await q<{ id: string; demo_space: string | null }>("select id, demo_space from users where id = any($1::uuid[])", [
      [omar, amira, visitorA, visitorADoctor, visitorB],
    ]);
    const space = new Map(rows.map((r) => [r.id, r.demo_space]));
    expect(space.get(omar)).toBeNull();
    expect(space.get(amira)).toBeNull();
    expect(space.get(visitorA)).not.toBeNull();
    expect(space.get(visitorADoctor)).toBe(space.get(visitorA));
    expect(space.get(visitorB)).not.toBe(space.get(visitorA));
  });

  test("a visitor marks seeded staff and their own accounts as planners, in their copy only", async () => {
    const a = await sessionOf(visitorA);
    await mark(a, omar);
    await mark(a, visitorADoctor);
    await mark(a, visitorA);
    expect(await planners(amman, a)).toEqual([omar, visitorA, visitorADoctor].sort());
    // Another visitor's copy of the mission is untouched.
    expect(await planners(amman, await sessionOf(visitorB))).not.toContain(omar);
    await mark(a, omar, false);
    expect(await planners(amman, a)).not.toContain(omar);
  });

  test("never another visitor's account, nor the seeded account the visitor's own was copied from", async () => {
    const a = await sessionOf(visitorA);
    for (const other of [visitorB, amira]) {
      await expect(mark(a, other)).rejects.toMatchObject({ message: "Account Not Found" });
    }
    // Sara is the doctor template this visitor's doctor account came from.
    await expect(mark(a, sara)).rejects.toMatchObject({ message: "Account Not Found" });
    await expect(mark(await sessionOf(visitorB), visitorA)).rejects.toMatchObject({ message: "Account Not Found" });
  });

  test("a mission's member list shows each visitor once, with the seeded clinic and no other visitor", async () => {
    const listA = await members(amman, visitorA);
    expect(listA.filter((id) => id === visitorA)).toHaveLength(1);
    expect(listA).not.toContain(amira);
    expect(listA).not.toContain(visitorB);
    expect(listA).toContain(omar);
    const listB = await members(amman, visitorB);
    expect(listB).toContain(visitorB);
    expect(listB).not.toContain(visitorA);
    expect(listB).not.toContain(amira);
  });
});
