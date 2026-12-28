// The account type Evac is not offered or accepted any more (Kyle's answer Q10 on the sync-rig
// board). The database's account_type list never held it, so sign-up and an admin's create-user
// answered 500 when it was sent and saved nothing. Now both answer 400 for it, and for any other
// account type outside the list, and still create the two kinds of account there are.
//
// Runs only when EVAC_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. A database of its
// own: it replaces modules for its whole process and ends the app's connection pool. Made-up
// people; the accounts it creates are removed at the end.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { STORED_ACCOUNT_TYPES, TRIAGE } from "@firstline/shared/user";

const url = process.env.EVAC_TEST_DATABASE_URL;
const OUTSIDE = ["Evac", "Coordinator", "triage"];

function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];
}

describe.skipIf(!url)("account types outside the database's list, on a scratch database", () => {
  let dbm: typeof import("@/db");
  let sql: typeof import("drizzle-orm").sql;
  let NextRequestCtor: typeof import("next/server").NextRequest;
  const saved = { jwt: process.env.JWT_SECRET, db: process.env.DATABASE_URL };
  let adminAuth: Record<string, string> = {};
  const emails: string[] = [];

  const exec = (q: ReturnType<typeof import("drizzle-orm").sql>) => dbm.db.execute(q);
  const usersState = async () =>
    rowsOf<{ n: string; h: string }>(
      await exec(sql`select count(*)::text as n, md5(string_agg(md5(u::text), '' order by u.id)) as h from users u`),
    )[0];
  const email = () => {
    const e = `evac-${randomUUID().slice(0, 8)}@example.test`;
    emails.push(e);
    return e;
  };

  async function call(route: string, path: string, body: unknown, auth: Record<string, string> = {}) {
    const mod = await import(route);
    const req = new NextRequestCtor(`http://localhost${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: JSON.stringify(body),
    });
    const res: Response = await mod.POST(req);
    return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  }
  const signup = (accountType: string) =>
    call("@/app/api/auth/signup/route", "/api/auth/signup", {
      email: email(),
      password: "made-up-Passw0rd!",
      firstName: "Testa",
      lastName: "Evac",
      accountType,
      languages: ["English"],
      countries: ["Jordan"],
    });
  const createUser = (accountType: string) =>
    call(
      "@/app/api/admin/POST/create-user/route",
      "/api/admin/POST/create-user",
      {
        email: email(),
        firstName: "Testa",
        lastName: "Evac",
        gender: "Female",
        accountType,
        languages: ["English"],
        countries: ["Jordan"],
      },
      adminAuth,
    );

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_SECRET = "made-up-secret-for-the-evac-test";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({
      cookies: async () => ({ get: () => undefined }),
      headers: async () => new Headers(),
    }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    dbm = await import("@/db");
    sql = (await import("drizzle-orm")).sql;
    NextRequestCtor = (await import("next/server")).NextRequest;
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const [omar] = rowsOf<{ id: string; email: string; token_version: number }>(
      await exec(sql`select id, email, token_version from users where email = 'omar@demo.firstline.local'`),
    );
    adminAuth = { authorization: `Bearer ${await signSessionToken({ id: omar.id, email: omar.email, sessionId: await startedSessionId(omar.id) }, omar.token_version)}` };
  });

  afterAll(async () => {
    for (const e of emails) {
      await exec(sql`delete from user_settings where user_id in (select id from users where email = ${e})`).catch(() => {});
      await exec(sql`delete from users where email = ${e}`).catch(() => {});
    }
    for (const [name, value] of [["JWT_SECRET", saved.jwt], ["DATABASE_URL", saved.db]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  const listed = `accountType must be one of: ${STORED_ACCOUNT_TYPES.join(", ")}`;

  for (const word of OUTSIDE) {
    test(`sign-up with ${word}: 400, no account`, async () => {
      const before = await usersState();
      const r = await signup(word);
      expect(r.status).toBe(400);
      expect(r.json?.message).toBe(listed);
      expect(r.json?.field).toBe("accountType");
      expect(await usersState()).toEqual(before);
    });

    test(`an admin's create-user with ${word}: 400, no account`, async () => {
      const before = await usersState();
      const r = await createUser(word);
      expect(r.status).toBe(400);
      expect(r.json?.message).toBe(listed);
      expect(r.json?.field).toBe("accountType");
      expect(await usersState()).toEqual(before);
    });
  }

  test("a triage account is still created by both", async () => {
    expect((await signup(TRIAGE)).status).toBe(201);
    expect((await createUser(TRIAGE)).status).toBeLessThan(300);
  });
});
