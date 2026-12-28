// One place per person on a care team, against a real Postgres (docs/testing/sync-rig.md, F4).
//
// A person is put on a patient's care team from three places: the server after an edit
// (ensureCareTeamMembership), the join request (POST /api/patient/care-team, also what the
// phone uploads) and "take case" (POST /api/patient/{id}/take-case). Each looks for the
// pair's row and adds one when there is none. A unique index (migration 0099) refuses a
// second active row, so requests that arrive at the same moment must wait for each other
// (the lock) and leave the person on the team once, each answered without an error.
//
// Runs only when CARE_TEAM_ONCE_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. A database of its
// own: it replaces modules for its whole process and ends the app's connection pool. Uses
// made-up accounts and removes what it adds.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";

const url = process.env.CARE_TEAM_ONCE_TEST_DATABASE_URL;

/** Requests sent at the same moment. Under the pool's 20 connections. */
const AT_ONCE = 12;
/** A race does not show every time: each case is tried with this many fresh accounts. */
const ROUNDS = 5;

function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];
}

describe.skipIf(!url)("one place per person on a care team, on a scratch database", () => {
  let dbm: typeof import("@/db");
  let sql: typeof import("drizzle-orm").sql;
  let ensureCareTeamMembership: typeof import("./ensureCareTeamMembership").ensureCareTeamMembership;
  let join: (userId: string, role: string) => Promise<Response>;
  let takeCase: (userId: string, role: string) => Promise<Response>;
  const saved = { jwt: process.env.JWT_SECRET, db: process.env.DATABASE_URL };
  const made: string[] = [];
  let patientId = "";

  const exec = (q: ReturnType<typeof import("drizzle-orm").sql>) => dbm.db.execute(q);

  /** A made-up approved triage account. */
  const newPerson = async (): Promise<string> => {
    const id = randomUUID();
    await exec(sql`
      insert into users (id, email, first_name, last_name, account_type, authorized)
      values (${id}, ${`once-${id.slice(0, 8)}@example.test`}, 'Test', 'Person', 'Triage', true)`);
    made.push(id);
    return id;
  };
  /** The person's rows on the patient's team, removed ones too. */
  const places = async (userId: string) =>
    rowsOf<{ id: string; role: string; removed_at: string | null }>(
      await exec(sql`
        select id, role, removed_at from patient_care_team
        where patient_id = ${patientId} and user_id = ${userId}`),
    );
  const atOnce = <T>(make: (i: number) => Promise<T>) =>
    Promise.all(Array.from({ length: AT_ONCE }, (_, i) => make(i)));

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_SECRET = "made-up-secret-for-the-care-team-once-test";
    // The session check outside a running Next server: no cookie session, Bearer tokens only.
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    dbm = await import("@/db");
    sql = (await import("drizzle-orm")).sql;
    ({ ensureCareTeamMembership } = await import("./ensureCareTeamMembership"));
    patientId = rowsOf<{ id: string }>(await exec(sql`select id from patients order by created_at limit 1`))[0].id;

    const { NextRequest } = await import("next/server");
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const headers = async (userId: string) => {
      const [row] = rowsOf<{ email: string; token_version: number }>(
        await exec(sql`select email, token_version from users where id = ${userId}`),
      );
      const token = await signSessionToken({ id: userId, email: row.email, sessionId: await startedSessionId(userId) }, row.token_version);
      return { "content-type": "application/json", authorization: `Bearer ${token}` };
    };
    const careTeamRoute = await import("@/app/api/patient/care-team/route");
    const takeCaseRoute = await import("@/app/api/patient/[id]/take-case/route");
    join = async (userId, role) =>
      careTeamRoute.POST(
        new NextRequest("http://localhost/api/patient/care-team", {
          method: "POST",
          headers: await headers(userId),
          // As the phone uploads it: a row id of its own, made offline.
          body: JSON.stringify({ id: randomUUID(), patientId, userId, role, isLead: 0 }),
        }),
      );
    takeCase = async (userId, role) =>
      takeCaseRoute.POST(
        new NextRequest(`http://localhost/api/patient/${patientId}/take-case`, {
          method: "POST",
          headers: await headers(userId),
          body: JSON.stringify({ role }),
        }),
        { params: Promise.resolve({ id: patientId }) },
      );
  });

  afterAll(async () => {
    for (const id of made) {
      await exec(sql`delete from telegram_thread_participants where user_id = ${id}`);
      await exec(sql`delete from patient_care_team where user_id = ${id}`);
      await exec(sql`delete from users where id = ${id}`);
    }
    for (const [name, value] of [["JWT_SECRET", saved.jwt], ["DATABASE_URL", saved.db]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("edits by one person at the same moment put them on the team once", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const person = await newPerson();
      const outcomes = await atOnce(() => ensureCareTeamMembership({ patientId, userId: person, role: "triage" }));
      const rows = await places(person);
      expect(rows.map((r) => r.removed_at)).toEqual([null]);
      expect(outcomes.filter((o) => o === "created")).toHaveLength(1);
      expect(outcomes.filter((o) => o === "unchanged")).toHaveLength(AT_ONCE - 1);
    }
  });

  test("a person who left comes back on their old row, once", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const person = await newPerson();
      await ensureCareTeamMembership({ patientId, userId: person, role: "triage" });
      const [old] = await places(person);
      await exec(sql`update patient_care_team set removed_at = now() where id = ${old.id}`);

      const outcomes = await atOnce(() => ensureCareTeamMembership({ patientId, userId: person, role: "triage" }));
      const rows = await places(person);
      expect(rows.map((r) => [r.id, r.removed_at])).toEqual([[old.id, null]]);
      expect(outcomes.filter((o) => o === "reactivated")).toHaveLength(1);
    }
  });

  test("someone already on the team keeps their role when they edit", async () => {
    const person = await newPerson();
    await ensureCareTeamMembership({ patientId, userId: person, role: "consulting" });
    expect(await ensureCareTeamMembership({ patientId, userId: person, role: "triage" })).toBe("unchanged");
    expect((await places(person)).map((r) => r.role)).toEqual(["consulting"]);
  });

  test("adds made inside a caller's transaction (a new patient's creator) at once add one row", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const person = await newPerson();
      const outcomes = await atOnce(() =>
        dbm.db.transaction((tx) =>
          tx.transaction((sp) => ensureCareTeamMembership({ patientId, userId: person, role: "consulting", tx: sp })),
        ),
      );
      expect((await places(person)).map((r) => r.removed_at)).toEqual([null]);
      expect(outcomes.filter((o) => o === "created")).toHaveLength(1);
    }
  });

  test("the phone's join request sent several times at once adds one row", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const person = await newPerson();
      const answers = await atOnce(() => join(person, "consulting"));
      expect(answers.map((a) => a.status)).toEqual(Array(AT_ONCE).fill(200));
      expect((await places(person)).map((r) => r.removed_at)).toEqual([null]);
    }
  });

  test("take case sent several times at once adds one row", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const person = await newPerson();
      const answers = await atOnce(() => takeCase(person, "consulting"));
      expect(answers.map((a) => a.status)).toEqual(Array(AT_ONCE).fill(200));
      expect((await places(person)).map((r) => r.removed_at)).toEqual([null]);
    }
  });

  test("an edit, a join and take case at the same moment add one row between them", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const person = await newPerson();
      await atOnce<unknown>((i) => {
        if (i % 3 === 0) return ensureCareTeamMembership({ patientId, userId: person, role: "triage" });
        if (i % 3 === 1) return join(person, "consulting");
        return takeCase(person, "consulting");
      });
      expect((await places(person)).map((r) => r.removed_at)).toEqual([null]);
    }
  });
});
