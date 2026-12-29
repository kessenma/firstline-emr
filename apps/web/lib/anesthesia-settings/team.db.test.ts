// lib/anesthesia-settings/team.db.test.ts
// The level line of the settings page's team, against a real database: the route answers what
// an account states as words, and answers the same people the same rights whatever they state.
//
// It lives beside the reader it tests, outside lib/anesthesia: the files there decide who may
// add to a record and never name a kind (lib/providerKinds/label.guard.test.ts).
//
// Runs only when ANESTHESIA_SETTINGS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`. Every row it makes is made-up and removed again.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { CLINICIAN } from "@firstline/shared/user";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.ANESTHESIA_SETTINGS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

type Handler = (request: NextRequest, props: { params: Promise<Record<string, string>> }) => Promise<Response>;

describe.skipIf(!url)("the settings page's team on a scratch database", () => {
  let pool: Pool;
  let current: UserSession | null = null;
  const stand = dalStandIn(() => current);
  const q = async <T = Record<string, any>>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, any>>(text: string, values: unknown[] = []) => (await q<T>(text, values))[0]!;
  const tag = randomUUID().slice(0, 8);
  const people: Record<string, UserSession> = {};
  let missionId = "";
  let hadFeature = false;
  let teamRoute: typeof import("@/app/api/anesthesia-settings/team/route");
  let settingsRoute: typeof import("@/app/api/anesthesia/mission-settings/route");
  let membership: typeof import("@/lib/missions/membership");
  let beta: typeof import("@/lib/betaFeatures");
  let appDb: (typeof import("@/db"))["db"];

  async function person(name: string): Promise<UserSession> {
    const email = `zz-anes-team-${name}-${tag}@example.test`;
    const row = await one<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized) values ($1, 'Made-up', $2, $3, true) returning id`,
      [email, name, CLINICIAN],
    );
    const session: UserSession = { isAuth: true, userId: row.id, email, accountType: CLINICIAN, isAdmin: false, doctorSpecialty: [], firstName: "Made-up", lastName: name, demoSpace: null };
    people[name] = session;
    await membership.addMember(appDb, { userId: row.id, missionId, how: "admin" });
    return session;
  }

  async function get(as: UserSession, handler: Handler, path: string) {
    current = as;
    const response = await handler(new NextRequest(`http://localhost${path}`), { params: Promise.resolve({}) });
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const team = (as: UserSession) => get(as, teamRoute.GET as unknown as Handler, `/api/anesthesia-settings/team?missionId=${missionId}`);
  const canEdit = async (as: UserSession) => (await get(as, settingsRoute.GET as unknown as Handler, `/api/anesthesia/mission-settings?missionId=${missionId}`)).body.canEdit;
  const kindId = async (key: string) => (await one<{ id: string }>(`select id from provider_kinds where key = $1`, [key])).id;
  const state = (who: UserSession, kind: string | null, stage: string | null, other: string | null = null) =>
    q(`update users set provider_kind_id = $2, training_stage = $3, provider_kind_other = $4 where id = $1`, [who.userId, kind, stage, other]);

  beforeAll(async () => {
    process.env.DEMO_MODE = "";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    mock.module("@/lib/dal", () => stand.module);
    pool = new Pool({ connectionString: url, max: 2 });
    appDb = (await import("@/db")).db;
    membership = await import("@/lib/missions/membership");
    beta = await import("@/lib/betaFeatures");
    teamRoute = await import("@/app/api/anesthesia-settings/team/route");
    settingsRoute = await import("@/app/api/anesthesia/mission-settings/route");
    missionId = (await one<{ id: string }>(`insert into missions (name, country, status) values ($1, 'Made-up land', 'active') returning id`, [`Made-up team mission ${tag}`])).id;
    await person("nurse");
    await person("plain");
    await person("lead");
    await q(`insert into mission_roles (mission_id, scope_key, user_id, role) values ($1::uuid, $1::text, $2, 'anesthesia_lead')`, [missionId, people.lead.userId]);
    hadFeature = await beta.isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE);
    await beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, true, people.lead.userId);
  });

  afterAll(async () => {
    current = null;
    const ids = Object.values(people).map((p) => p.userId);
    if (!hadFeature) await q(`delete from org_feature_flags where key = $1`, [ANESTHESIA_RECORD_FEATURE]);
    await q(`delete from mission_roles where user_id = any($1::uuid[])`, [ids]);
    await q(`delete from team_members where user_id = any($1::uuid[])`, [ids]);
    await q(`delete from missions where id = $1`, [missionId]);
    await q(`delete from users where id = any($1::uuid[])`, [ids]);
    await pool.end();
    stand.handOver();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("an account that states nothing reads Not stated", async () => {
    const answer = await team(people.plain);
    expect(answer.status).toBe(200);
    expect(answer.body.team.map((m: { level: string }) => m.level)).toEqual(["Not stated", "Not stated", "Not stated"]);
  });

  test("what an account states is answered as words: the kind's name, and the stage after it", async () => {
    await state(people.nurse, await kindId("nurse_anesthetist"), "in_training");
    await state(people.plain, await kindId("nurse_anesthetist"), "qualified");
    const byName = Object.fromEntries((await team(people.lead)).body.team.map((m: { name: string }) => [m.name, m]));
    expect(byName["Made-up nurse"].level).toBe("Nurse anesthetist, in training");
    // A stage that adds no words is not written out.
    expect(byName["Made-up plain"].level).toBe("Nurse anesthetist");
    await state(people.plain, await kindId("nurse_anesthetist"), null, "Made-up recovery aide");
    const typed = Object.fromEntries((await team(people.lead)).body.team.map((m: { name: string }) => [m.name, m]));
    expect(typed["Made-up plain"].level).toBe("Made-up recovery aide");
  });

  test("the answer carries words only: no key of a kind, no stage, no column of the account", async () => {
    const answer = await team(people.lead);
    for (const member of answer.body.team) expect(Object.keys(member).sort()).toEqual(["id", "image", "level", "markers", "name", "specialties"]);
    expect(JSON.stringify(answer.body)).not.toMatch(/nurse_anesthetist|in_training|provider|stage|example\.test/i);
  });

  test("a level gives nothing: who may change the settings is the same whatever each person states", async () => {
    const before = { lead: await canEdit(people.lead), nurse: await canEdit(people.nurse), plain: await canEdit(people.plain) };
    expect(before).toEqual({ lead: true, nurse: false, plain: false });
    await state(people.lead, null, null);
    await state(people.nurse, await kindId("nurse_anesthetist"), "qualified");
    expect({ lead: await canEdit(people.lead), nurse: await canEdit(people.nurse), plain: await canEdit(people.plain) }).toEqual(before);
    // The order of the team does not follow a level either: the lead first, then by name.
    expect((await team(people.plain)).body.team.map((m: { name: string }) => m.name)).toEqual(["Made-up lead", "Made-up nurse", "Made-up plain"]);
  });
});
