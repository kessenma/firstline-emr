// Admin "Sign out of all phones" (/api/admin/POST/sign-out-phones) with a
// stand-in database: only admins can use it, it raises the account's token
// version so the account's phone session tokens stop working, and it leaves a
// log row naming the admin and the account by id only.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Every session token names an open staff session (lib/sessions/).
import { stopTestSessions, testSessionId } from "@/lib/testing/sessionTokens";
import { getTableName } from "drizzle-orm";
import { CLINICIAN } from "@firstline/shared/user";

process.env.JWT_SECRET = "test-jwt-secret-for-phone-sign-out-0123456789";

interface Row {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  authorized: boolean;
  tokenVersion: number;
  accountType: string;
  doctorSpecialty: string[];
  admin: { id: string } | null;
}

const ADMIN = "aaaaaaaa-1111-4111-8111-111111111111";
const DOCTOR = "bbbbbbbb-2222-4222-8222-222222222222";
const state: { users: Row[]; logs: Record<string, unknown>[] } = { users: [], logs: [] };

function idIn(where: unknown): string | undefined {
  const seen = new WeakSet<object>();
  let found: string | undefined;
  const walk = (v: unknown, d: number) => {
    if (found || d > 8 || v === null || v === undefined) return;
    if (typeof v === "string" && state.users.some((u) => u.id === v)) found = v;
    else if (typeof v === "object") {
      if (seen.has(v as object)) return;
      seen.add(v as object);
      if ("value" in (v as Record<string, unknown>)) walk((v as { value: unknown }).value, d + 1);
      for (const k of Object.keys(v as object)) walk((v as Record<string, unknown>)[k], d + 1);
    }
  };
  walk(where, 0);
  return found;
}

const fakeDb = {
  query: {
    users: {
      findFirst: async (args: { where: unknown }) => {
        const id = idIn(args.where);
        return state.users.find((u) => u.id === id);
      },
    },
  },
  update: (table: unknown) => ({
    set: (_values: unknown) => ({
      where: (where: unknown) => ({
        returning: async () => {
          if (getTableName(table as never) !== "users") return [];
          const u = state.users.find((x) => x.id === idIn(where));
          if (!u) return [];
          u.tokenVersion += 1;
          return [{ id: u.id }];
        },
      }),
    }),
  }),
  insert: (table: unknown) => ({
    values: async (row: Record<string, unknown>) => {
      state.logs.push({ table: getTableName(table as never), ...row });
    },
  }),
};

mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
mock.module("@/lib/auth", () => ({ authOptions: {} }));

let signOutPhones: (req: Request) => Promise<Response>;
let tokenFor: (id: string) => string;
let accountFromSessionToken: (t: string) => Promise<unknown>;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("./route");
  signOutPhones = (req) => route.POST(new NextRequest(req));
  const { signSessionToken } = await import("@/lib/sessionToken");
  tokenFor = (id) => {
    const u = state.users.find((x) => x.id === id)!;
    return signSessionToken({ id, email: u.email, sessionId: testSessionId(id) }, u.tokenVersion);
  };
  accountFromSessionToken = (await import("@/lib/sessionTokenAccount")).accountFromSessionToken;
});

beforeEach(() => {
  const common = { authorized: true, tokenVersion: 0, accountType: CLINICIAN, doctorSpecialty: [] };
  state.users = [
    { ...common, id: ADMIN, email: "hala@example.test", firstName: "Hala", lastName: "Test", admin: { id: "adm-1" } },
    { ...common, id: DOCTOR, email: "omid@example.test", firstName: "Omid", lastName: "Test", admin: null },
  ];
  state.logs = [];
});

const post = (body: unknown, bearer?: string) =>
  new Request("http://localhost/api/admin/POST/sign-out-phones", {
    method: "POST",
    headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
  });

describe("sign a user out of all phones", () => {
  test("without a session: 401, nothing changes", async () => {
    const res = await signOutPhones(post({ userId: DOCTOR }));
    expect(res.status).toBe(401);
    expect(state.users[1].tokenVersion).toBe(0);
    expect(state.logs).toHaveLength(0);
  });

  test("a non-admin: 403, nothing changes", async () => {
    const res = await signOutPhones(post({ userId: ADMIN }, tokenFor(DOCTOR)));
    expect(res.status).toBe(403);
    expect(state.users[0].tokenVersion).toBe(0);
    expect(state.logs).toHaveLength(0);
  });

  test("an admin ends the account's phone sessions and leaves a log row", async () => {
    const phoneToken = tokenFor(DOCTOR);
    expect(await accountFromSessionToken(phoneToken)).not.toBeNull();

    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => lines.push(args.map(String).join(" "));
    let res: Response;
    try {
      res = await signOutPhones(post({ userId: DOCTOR }, tokenFor(ADMIN)));
    } finally {
      console.log = original;
    }

    expect(res.status).toBe(200);
    expect(state.users[1].tokenVersion).toBe(1);
    expect(state.users[0].tokenVersion).toBe(0);
    expect(await accountFromSessionToken(phoneToken)).toBeNull();

    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({
      table: "user_profile_logs",
      userId: DOCTOR,
      changedBy: ADMIN,
      isAdminAction: true,
    });

    const logged = lines.join("\n");
    expect(logged).toContain(DOCTOR);
    expect(logged).toContain(ADMIN);
    for (const word of ["Omid", "Hala", "omid@example.test", "hala@example.test"]) {
      expect(logged).not.toContain(word);
    }
  });

  test("an unknown account: 404, no log row", async () => {
    const res = await signOutPhones(post({ userId: "cccccccc-3333-4333-8333-333333333333" }, tokenFor(ADMIN)));
    expect(res.status).toBe(404);
    expect(state.logs).toHaveLength(0);
  });

  test("a missing or malformed id: 400", async () => {
    expect((await signOutPhones(post({}, tokenFor(ADMIN)))).status).toBe(400);
    expect((await signOutPhones(post({ userId: "not-an-id" }, tokenFor(ADMIN)))).status).toBe(400);
  });
});

afterAll(() => stopTestSessions());
