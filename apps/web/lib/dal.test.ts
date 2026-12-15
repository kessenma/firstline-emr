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
let accountReads = 0;
mock.module("@/db", () => ({
  db: {
    query: {
      users: {
        findFirst: async () => {
          accountReads += 1;
          return { ...account };
        },
      },
    },
  },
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
  account.admin = { id: "adm-1" };
  account.accountType = "Doctor";
  account.doctorSpecialty = [];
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

describe("rights come from the database on every request, not from the token", () => {
  const adminToken = () =>
    signSessionToken(
      { id: account.id, email: "nour@example.test", isAdmin: true, accountType: "Doctor", doctorSpecialty: ["Spine"] },
      0,
    );
  const post = (path: string, token: string, body: unknown) =>
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  test("an admin removed after sign-in: the phone's token gets 403 on admin routes", async () => {
    const token = adminToken();
    expect((await verifySessionFromRequest(withBearer(token)))?.isAdmin).toBe(true);

    account.admin = null;
    expect((await verifySessionFromRequest(withBearer(token)))?.isAdmin).toBe(false);

    const { requireAdmin } = await import("./org/http");
    const refused = await requireAdmin(withBearer(token));
    expect(refused instanceof Response && refused.status).toBe(403);

    const { POST } = await import("@/app/api/admin/POST/sign-out-phones/route");
    const { NextRequest } = await import("next/server");
    const res = await POST(
      new NextRequest(post("/api/admin/POST/sign-out-phones", token, { userId: account.id })),
    );
    expect(res.status).toBe(403);
  });

  test("account type and specialties are the database's too", async () => {
    account.accountType = "Triage";
    account.doctorSpecialty = ["Hand"];
    const session = (await verifySessionFromRequest(withBearer(adminToken()))) as Record<string, unknown> | null;
    expect(session?.accountType).toBe("Triage");
    expect(session?.doctorSpecialty).toEqual(["Hand"]);
  });

  test("one account read per request", async () => {
    accountReads = 0;
    await verifySessionFromRequest(withBearer(adminToken()));
    expect(accountReads).toBe(1);
  });

  test("reading a token gives no rights to look at", async () => {
    const { readSessionToken } = await import("./sessionToken");
    const claims = readSessionToken(adminToken()) as Record<string, unknown> | null;
    expect(claims?.id).toBe(account.id);
    expect(Object.keys(claims ?? {})).not.toContain("isAdmin");
    expect(Object.keys(claims ?? {})).not.toContain("accountType");
    expect(Object.keys(claims ?? {})).not.toContain("doctorSpecialty");
  });
});
