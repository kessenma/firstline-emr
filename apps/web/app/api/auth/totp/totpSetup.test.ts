// Authenticator setup (/api/auth/totp/setup + verify-setup) with a stand-in
// database: first-time setup works without signing in (signup, the setup page
// after sign-in asks for one); replacing an authenticator the account already
// uses, or adding one to an account with another second step (a passkey, an
// administrator's temporary code waiting), needs that account to be signed in.
import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import jwt from "jsonwebtoken";
import { TOTP } from "otpauth";
import { getTableName } from "drizzle-orm";

const SECRET = "test-jwt-secret-for-totp-setup-0123456789";
process.env.JWT_SECRET = SECRET;
process.env.TOTP_ENCRYPTION_KEY = "b".repeat(64);

const USER = { id: "44444444-4444-4444-8444-444444444444", email: "rami@example.test", authorized: true, tokenVersion: 0, accountType: "Doctor", doctorSpecialty: [], admin: null };
const state = {
  credential: null as null | { id: string },
  inserted: 0,
  passkeys: 0,
  pendingReset: 0,
};

const fakeDb = {
  query: {
    users: { findFirst: async () => ({ ...USER }) },
    totpCredentials: { findFirst: async () => state.credential },
  },
  // Counts for lib/signInSecondStep.ts loadSecondStepFacts.
  select: () => ({
    from: (table: unknown) => {
      const name = getTableName(table as never);
      const n =
        name === "totp_credentials"
          ? state.credential ? 1 : 0
          : name === "passkey_credentials"
            ? state.passkeys
            : name === "two_factor_recovery_codes"
              ? state.pendingReset
              : 0;
      const rows = [{ count: n }];
      return { where: () => Object.assign(Promise.resolve(rows), { limit: async () => [] }) };
    },
  }),
  update: () => ({ set: () => ({ where: async () => [] }) }),
  insert: () => ({
    values: async () => {
      state.inserted += 1;
      state.credential = { id: `totp-${state.inserted}` };
    },
  }),
};

mock.module("@/db/connection", () => ({ db: fakeDb }));
mock.module("@/db", () => ({ db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
mock.module("@/lib/auth", () => ({ authOptions: {} }));

let setup: (req: Request) => Promise<Response>;
let verifySetup: (req: Request) => Promise<Response>;
let sessionToken: (userId: string) => string;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const s = await import("./setup/route");
  const v = await import("./verify-setup/route");
  setup = (req) => s.POST(new NextRequest(req));
  verifySetup = (req) => v.POST(new NextRequest(req));
  const { signSessionToken } = await import("@/lib/sessionToken");
  sessionToken = (id) => signSessionToken({ id, email: USER.email }, 0);
});

beforeEach(() => {
  state.credential = null;
  state.inserted = 0;
  state.passkeys = 0;
  state.pendingReset = 0;
});

const post = (path: string, body: unknown, bearer?: string) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
  });

async function enrol(bearer?: string) {
  const started = await (await setup(post("/api/auth/totp/setup", { email: USER.email }))).json();
  const { rawSecret } = jwt.decode(started.setupToken) as { rawSecret: string };
  const code = new TOTP({ secret: rawSecret, digits: 6, period: 30, algorithm: "SHA1" }).generate();
  return verifySetup(post("/api/auth/totp/verify-setup", { code, setupToken: started.setupToken }, bearer));
}

describe("authenticator setup for an existing account", () => {
  test("first-time setup works without signing in, as before", async () => {
    const res = await enrol();
    expect(res.status).toBe(200);
    expect(state.inserted).toBe(1);
  });

  test("replacing an authenticator without signing in is refused", async () => {
    state.credential = { id: "totp-existing" };
    const res = await enrol();
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("Sign in to change it");
    expect(state.inserted).toBe(0);
  });

  test("another account's session can't replace it either", async () => {
    state.credential = { id: "totp-existing" };
    const res = await enrol(sessionToken("55555555-5555-4555-8555-555555555555"));
    expect(res.status).toBe(403);
    expect(state.inserted).toBe(0);
  });

  test("the signed-in account can replace its own authenticator", async () => {
    state.credential = { id: "totp-existing" };
    const res = await enrol(sessionToken(USER.id));
    expect(res.status).toBe(200);
    expect(state.inserted).toBe(1);
  });

  test("adding one to a passkey account without signing in is refused", async () => {
    state.passkeys = 1;
    const res = await enrol();
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("Sign in first");
    expect(state.inserted).toBe(0);
  });

  test("the signed-in passkey account can add one", async () => {
    state.passkeys = 1;
    const res = await enrol(sessionToken(USER.id));
    expect(res.status).toBe(200);
    expect(state.inserted).toBe(1);
  });

  test("while an administrator's temporary code waits, setup needs a sign-in", async () => {
    state.pendingReset = 1;
    const res = await enrol();
    expect(res.status).toBe(403);
    expect(state.inserted).toBe(0);
  });
});
