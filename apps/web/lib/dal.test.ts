// verifySessionFromRequest with a Bearer token and a stand-in database: the
// token must be a session token (HS256, purpose) with the account's current
// token version.
import { afterEach, beforeAll, describe, expect, mock, setSystemTime, test } from "bun:test";
import jwt from "jsonwebtoken";

const SECRET = "test-jwt-secret-for-dal-0123456789";
process.env.JWT_SECRET = SECRET;

const account = {
  id: "33333333-3333-4333-8333-333333333333",
  authorized: true as boolean | null,
  accountType: "Doctor",
  doctorSpecialty: [] as string[],
  tokenVersion: 0,
  admin: { id: "adm-1" } as { id: string } | null,
};

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
mock.module("@/lib/auth", () => ({ authOptions: {} }));
mock.module("@/db", () => ({
  db: { query: { users: { findFirst: async () => ({ ...account }) } } },
}));

let verifySessionFromRequest: (req: Request) => Promise<{ userId: string; isAdmin?: boolean } | null>;
let signSessionToken: typeof import("./sessionToken").signSessionToken;
let cutoff: Date;

beforeAll(async () => {
  ({ verifySessionFromRequest } = await import("./dal"));
  const st = await import("./sessionToken");
  signSessionToken = st.signSessionToken;
  cutoff = st.LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL;
});

afterEach(() => {
  account.tokenVersion = 0;
  account.authorized = true;
  setSystemTime();
});

const withBearer = (token: string) =>
  new Request("http://localhost/api/admin/GET/stats", { headers: { authorization: `Bearer ${token}` } });

describe("Bearer session tokens on API routes", () => {
  test("a current session token is accepted; admin comes from the database", async () => {
    const token = signSessionToken({ id: account.id, email: "nour@example.test", isAdmin: false }, 0);
    const session = await verifySessionFromRequest(withBearer(token));
    expect(session?.userId).toBe(account.id);
    expect(session?.isAdmin).toBe(true);
  });

  test("after the token version is raised (password change, denial) the token is refused", async () => {
    const token = signSessionToken({ id: account.id, email: "nour@example.test" }, 0);
    account.tokenVersion = 1;
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    // A token issued after the change works.
    const fresh = signSessionToken({ id: account.id, email: "nour@example.test" }, 1);
    expect((await verifySessionFromRequest(withBearer(fresh)))?.userId).toBe(account.id);
  });

  test("a token signed with another algorithm is refused", async () => {
    const token = jwt.sign(
      { id: account.id, email: "nour@example.test", purpose: "api_session", tv: 0 },
      SECRET,
      { algorithm: "HS512", expiresIn: "1h" },
    );
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
  });

  test("a token without a purpose works before the cutoff and is refused after it", async () => {
    setSystemTime(new Date(cutoff.getTime() - 3 * 24 * 3600 * 1000));
    const legacy = jwt.sign({ id: account.id, email: "nour@example.test", isAdmin: true }, SECRET, { expiresIn: "30d" });
    expect((await verifySessionFromRequest(withBearer(legacy)))?.userId).toBe(account.id);

    setSystemTime(new Date(cutoff.getTime() + 1000));
    expect(await verifySessionFromRequest(withBearer(legacy))).toBeNull();
  });

  test("a sign-in challenge token is not a session", async () => {
    const challenge = jwt.sign({ userId: account.id, id: account.id, purpose: "2fa_login" }, SECRET, { expiresIn: "5m" });
    expect(await verifySessionFromRequest(withBearer(challenge))).toBeNull();
  });

  test("denied accounts get no session", async () => {
    const token = signSessionToken({ id: account.id, email: "nour@example.test" }, 0);
    account.authorized = false;
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
  });
});
