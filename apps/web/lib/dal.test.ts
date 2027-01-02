// verifySessionFromRequest with a Bearer token and a stand-in database: the
// token must be a session token (HS256, purpose) with the account's current
// token version, naming an open staff session of the account (lib/sessions/).
// Web sessions (the NextAuth cookie) take their rights from the same account
// read, on API routes and in server components.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import jwt from "jsonwebtoken";
import { CLINICIAN } from "@firstline/shared/user";

const SECRET = "test-jwt-secret-for-dal-0123456789";
process.env.JWT_SECRET = SECRET;

const account = {
  id: "33333333-3333-4333-8333-333333333333",
  authorized: true as boolean | null,
  accountType: CLINICIAN,
  doctorSpecialty: [] as string[],
  tokenVersion: 0,
  admin: { id: "adm-1" } as { id: string } | null,
};

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
// The web session (NextAuth cookie) a test signs in with; null = none.
let webSession: { user: Record<string, unknown> } | null = null;
mock.module("next-auth/next", () => ({ getServerSession: async () => webSession }));
mock.module("@/lib/auth", () => ({ authOptions: {} }));
let accountReads = 0;
// select().from().where() chains (admin-signup routes) answer no rows.
const noRows: Record<string, unknown> = {};
for (const step of ["from", "where", "innerJoin", "leftJoin"]) noRows[step] = () => noRows;
noRows.orderBy = async () => [];
noRows.limit = async () => [];
mock.module("@/db", () => ({
  pool: {}, db: {
    select: () => noRows,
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
/** An open staff session of the account (lib/testing/sessionTokens.ts). */
let sid: () => string;

beforeAll(async () => {
  ({ verifySessionFromRequest } = await import("./dal"));
  const st = await import("./sessionToken");
  signSessionToken = st.signSessionToken;
  cutoff = st.LEGACY_SESSION_TOKENS_ACCEPTED_UNTIL;
  const { testSessionId } = await import("./testing/sessionTokens");
  sid = () => testSessionId(account.id);
});
afterAll(async () => (await import("./testing/sessionTokens")).stopTestSessions());

afterEach(() => {
  account.tokenVersion = 0;
  account.authorized = true;
  account.admin = { id: "adm-1" };
  account.accountType = CLINICIAN;
  account.doctorSpecialty = [];
  webSession = null;
  setSystemTime();
});

const withBearer = (token: string) =>
  new Request("http://localhost/api/admin/GET/stats", { headers: { authorization: `Bearer ${token}` } });

// These tests were written while the code's own data shape number was 1, and show the check
// with a server at 1 and at 2. The cutover raised the code's number to 2, so every test here
// starts with a server at 1 stood in; the tests of a server at 2 stand that in themselves.
beforeEach(async () => (await import("./dataShape")).forceServerDataShapeForTests(1));
afterEach(async () => (await import("./dataShape")).forceServerDataShapeForTests(null));

describe("Bearer session tokens on API routes", () => {
  test("a current session token is accepted; admin comes from the database", async () => {
    const token = signSessionToken({ id: account.id, email: "nour@example.test", isAdmin: false, sessionId: sid() }, 0);
    const session = await verifySessionFromRequest(withBearer(token));
    expect(session?.userId).toBe(account.id);
    expect(session?.isAdmin).toBe(true);
  });

  test("after the token version is raised (password change, denial) the token is refused", async () => {
    const token = signSessionToken({ id: account.id, email: "nour@example.test", sessionId: sid() }, 0);
    account.tokenVersion = 1;
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    // A token issued after the change works.
    const fresh = signSessionToken({ id: account.id, email: "nour@example.test", sessionId: sid() }, 1);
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
    const legacy = jwt.sign({ id: account.id, email: "nour@example.test", isAdmin: true, sid: sid() }, SECRET, {
      expiresIn: "30d",
    });
    expect((await verifySessionFromRequest(withBearer(legacy)))?.userId).toBe(account.id);

    setSystemTime(new Date(cutoff.getTime() + 1000));
    expect(await verifySessionFromRequest(withBearer(legacy))).toBeNull();
  });

  test("a sign-in challenge token is not a session", async () => {
    const challenge = jwt.sign({ userId: account.id, id: account.id, purpose: "2fa_login" }, SECRET, { expiresIn: "5m" });
    expect(await verifySessionFromRequest(withBearer(challenge))).toBeNull();
  });

  test("denied accounts get no session", async () => {
    const token = signSessionToken({ id: account.id, email: "nour@example.test", sessionId: sid() }, 0);
    account.authorized = false;
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
  });
});

describe("the data shape number on API routes", () => {
  afterEach(async () => (await import("./dataShape")).forceServerDataShapeForTests(null));
  const force = async (n: number) => (await import("./dataShape")).forceServerDataShapeForTests(n);
  const sessionToken = (extra: Record<string, unknown> = {}) =>
    jwt.sign({ id: account.id, email: "nour@example.test", purpose: "api_session", tv: 0, sid: sid(), ...extra }, SECRET, {
      expiresIn: "30d",
    });

  test("while the server's number is 1 a token without a number, with 1 or with junk opens a session as before", async () => {
    const { NOT_A_DATA_SHAPE } = await import("./testing/dataShapeValues");
    const dal = await import("./dal");
    for (const token of [sessionToken(), sessionToken({ ds: 1 }), ...NOT_A_DATA_SHAPE.map((ds) => sessionToken({ ds }))]) {
      expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
      expect(await dal.sessionEndReason(withBearer(token))).toBeNull();
    }
  });

  test("with the server at 2 those tokens open nothing, and the reason is too_old; a token with 2 opens a session", async () => {
    const { NOT_A_DATA_SHAPE } = await import("./testing/dataShapeValues");
    const dal = await import("./dal");
    const signedAtOne = signSessionToken({ id: account.id, email: "nour@example.test", sessionId: sid() }, 0);
    await force(2);
    accountReads = 0;
    for (const token of [signedAtOne, sessionToken(), sessionToken({ ds: 1 }), ...NOT_A_DATA_SHAPE.map((ds) => sessionToken({ ds }))]) {
      expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
      expect(await dal.sessionEndReason(withBearer(token))).toBe("too_old");
    }
    // Refused before the account is looked at.
    expect(accountReads).toBe(0);
    expect((await verifySessionFromRequest(withBearer(sessionToken({ ds: 2 }))))?.userId).toBe(account.id);
    const fresh = signSessionToken({ id: account.id, email: "nour@example.test", sessionId: sid() }, 0);
    expect((await verifySessionFromRequest(withBearer(fresh)))?.userId).toBe(account.id);
    expect(await dal.sessionEndReason(withBearer(fresh))).toBeNull();
  });

  test("with the server at 2 a token that is no session token at all is still just expired", async () => {
    const dal = await import("./dal");
    await force(2);
    expect(await dal.sessionEndReason(withBearer("not-a-token"))).toBe("expired");
    const challenge = jwt.sign({ id: account.id, purpose: "2fa_login" }, SECRET, { expiresIn: "5m" });
    expect(await dal.sessionEndReason(withBearer(challenge))).toBe("expired");
    expect(await dal.sessionEndReason(new Request("http://localhost/api/user/x"))).toBe("expired");
  });

  test("the browser's session cookie is not asked for a number: it opens a session with the server at 2", async () => {
    const dal = await import("./dal");
    await force(2);
    webSession = { user: { id: account.id, email: "nour@example.test" } };
    expect((await verifySessionFromRequest(new Request("http://localhost/api/admin/GET/stats")))?.userId).toBe(account.id);
    expect(await dal.sessionEndReason(new Request("http://localhost/api/user/x"))).toBeNull();
    // A cookie session with an old Bearer token beside it: the cookie decides.
    expect((await verifySessionFromRequest(withBearer(sessionToken({ ds: 1 }))))?.userId).toBe(account.id);
  });
});

describe("rights come from the database on every request, not from the token", () => {
  const adminToken = () =>
    signSessionToken(
      {
        id: account.id,
        email: "nour@example.test",
        isAdmin: true,
        accountType: CLINICIAN,
        doctorSpecialty: ["Spine"],
        sessionId: sid(),
      },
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

describe("web sessions: rights come from the database, not the session cookie", () => {
  // A cookie issued while the account was an admin (or before it became one).
  const signInWithCookie = (isAdmin: boolean) => {
    webSession = {
      user: {
        id: account.id,
        email: "rana@example.test",
        isAdmin,
        accountType: CLINICIAN,
        doctorSpecialty: ["Spine"],
        firstName: "Rana",
        lastName: "Haddad",
      },
    };
  };
  const plain = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
  const redirectOf = async (run: () => Promise<unknown>) => {
    try {
      await run();
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };

  test("a removed admin keeps the cookie but loses admin rights at once", async () => {
    signInWithCookie(true);
    account.admin = null;

    const dal = await import("./dal");
    const fromRequest = await dal.verifySessionFromRequest(plain("/api/admin/GET/stats"));
    expect(fromRequest?.userId).toBe(account.id);
    expect(fromRequest?.isAdmin).toBe(false);

    // Server components.
    const page = await dal.verifySession({ noRedirect: true });
    expect(page?.isAdmin).toBe(false);
    expect(await redirectOf(() => dal.requireAdmin())).toBe("redirect:/");

    // Admin API routes.
    const { requireAdmin } = await import("./org/http");
    const refused = await requireAdmin(plain("/api/admin/GET/org-profile"));
    expect(refused instanceof Response && refused.status).toBe(403);
  });

  test("a removed admin is refused by the admin page", async () => {
    mock.module("@/app/admin/AdminPageClient", () => ({ default: () => null }));
    const AdminPage = (await import("@/app/admin/page")).default;

    signInWithCookie(true);
    account.admin = null;
    expect(await redirectOf(() => AdminPage())).toBe("redirect:/");

    account.admin = { id: "adm-1" };
    expect(await redirectOf(() => AdminPage())).toBeNull();
  });

  test("a removed admin gets 403 from the admin-signup routes; a signed-out caller 401", async () => {
    const pending = (await import("@/app/api/admin-signup/pending-users/route")).GET;
    const followUp = (await import("@/app/api/admin-signup/send-follow-up/route")).POST;
    const { NextRequest } = await import("next/server");
    const get = () => new NextRequest(plain("/api/admin-signup/pending-users"));
    const post = () =>
      new NextRequest(
        plain("/api/admin-signup/send-follow-up", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId: "44444444-4444-4444-8444-444444444444" }),
        }),
      );

    expect((await pending(get())).status).toBe(401);
    expect((await followUp(post())).status).toBe(401);

    signInWithCookie(true);
    account.admin = null;
    expect((await pending(get())).status).toBe(403);
    expect((await followUp(post())).status).toBe(403);

    account.admin = { id: "adm-1" };
    expect((await pending(get())).status).toBe(200);
    // Past the admin check: the made-up invitee does not exist.
    expect((await followUp(post())).status).toBe(400);
  });

  test("a user made admin after signing in gets admin rights without a new sign-in", async () => {
    signInWithCookie(false);
    account.admin = { id: "adm-2" };

    const dal = await import("./dal");
    expect((await dal.verifySession({ noRedirect: true }))?.isAdmin).toBe(true);
    expect((await dal.requireAdmin()).userId).toBe(account.id);
    expect((await dal.verifySessionFromRequest(plain("/api/admin/GET/stats")))?.isAdmin).toBe(true);
  });

  test("account type and specialties in server components are the database's", async () => {
    signInWithCookie(false);
    account.accountType = "Triage";
    account.doctorSpecialty = ["Hand"];
    const dal = await import("./dal");
    const page = await dal.verifySession({ noRedirect: true });
    expect(page?.accountType).toBe("Triage");
    expect(page?.doctorSpecialty).toEqual(["Hand"]);
  });

  test("a denied account's cookie opens no server page", async () => {
    signInWithCookie(true);
    account.authorized = false;
    const dal = await import("./dal");
    expect(await dal.verifySession({ noRedirect: true })).toBeNull();
    expect(await redirectOf(() => dal.verifySession())).toBe("redirect:/auth/login");
  });

  test("why a session ended: a cookie for a denied account is not_approved; a good one none", async () => {
    const dal = await import("./dal");
    signInWithCookie(false);
    expect(await dal.sessionEndReason(plain("/api/user/x"))).toBeNull();
    account.authorized = false;
    expect(await dal.sessionEndReason(plain("/api/user/x"))).toBe("not_approved");
    webSession = null;
    expect(await dal.sessionEndReason(plain("/api/user/x"))).toBe("expired");
  });
});

// A phone's accepted token notes its staff session's last activity (lib/sessions/); nothing is
// refused because of the session, and refused tokens note nothing.
describe("a phone's token and its staff session", () => {
  let sessions: ReturnType<typeof import("./sessions").memoryStaffSessionStore>;
  let startStaffSession: typeof import("./sessions").startStaffSession;
  let accountFromSessionToken: typeof import("./sessionTokenAccount").accountFromSessionToken;
  const notes = () => sessions.notePhoneActivity as unknown as ReturnType<typeof mock>;

  beforeAll(async () => {
    const s = await import("./sessions");
    startStaffSession = s.startStaffSession;
    accountFromSessionToken = (await import("./sessionTokenAccount")).accountFromSessionToken;
  });
  beforeEach(async () => {
    const s = await import("./sessions");
    sessions = s.memoryStaffSessionStore();
    sessions.notePhoneActivity = mock(sessions.notePhoneActivity);
    s._useStaffSessionStore(sessions);
  });
  afterAll(async () => (await import("./sessions"))._useStaffSessionStore(null));

  const phoneToken = async (version = 0) => {
    const sid = (await startStaffSession({ userId: account.id, kind: "phone", now: new Date(Date.now() - 5 * 60_000) }))!;
    return { sid, token: signSessionToken({ id: account.id, email: "nour@example.test", sessionId: sid }, version) };
  };

  test("every route's check: an accepted token moves the phone's last activity", async () => {
    const { sid, token } = await phoneToken();
    expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
    expect(notes()).toHaveBeenCalledTimes(1);
    expect(notes().mock.calls[0][0]).toBe(sid);
    expect(await notes().mock.results[0].value).toBe(true);
  });

  test("the check by token alone does the same", async () => {
    const { sid, token } = await phoneToken();
    expect((await accountFromSessionToken(token))?.claims.sessionId).toBe(sid);
    expect(notes()).toHaveBeenCalledTimes(1);
  });

  test("a refused token, a token without a session and a browser's cookie note nothing", async () => {
    const { token } = await phoneToken(0);
    account.tokenVersion = 1;
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    expect(await accountFromSessionToken(token)).toBeNull();
    account.tokenVersion = 0;
    // A token without a session that is not a phone's from before sessions (plan Q6, Q31):
    // no answer.
    const without = signSessionToken({ id: account.id, email: "nour@example.test" }, 0);
    expect(await verifySessionFromRequest(withBearer(without))).toBeNull();
    webSession = { user: { id: account.id, email: "nour@example.test" } };
    expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
    expect(notes()).toHaveBeenCalledTimes(0);
  });

  test("the session's id is not part of the session the route gets", async () => {
    const { token } = await phoneToken();
    const session = (await verifySessionFromRequest(withBearer(token))) as Record<string, unknown>;
    expect(Object.keys(session).sort()).toEqual(
      ["accountType", "demoSpace", "doctorSpecialty", "email", "firstName", "isAdmin", "isAuth", "lastName", "userId"],
    );
  });
});

// Sessions plan, Phase 1: a token is refused once its staff session has ended
// or when it names none, and the 401's reason says which.
describe("an ended staff session refuses its token", () => {
  let sessions: ReturnType<typeof import("./sessions").memoryStaffSessionStore>;
  let s: typeof import("./sessions");
  let dal: typeof import("./dal");
  let accountFromSessionToken: typeof import("./sessionTokenAccount").accountFromSessionToken;
  let checkSessionToken: typeof import("./sessionTokenAccount").checkSessionToken;

  beforeAll(async () => {
    s = await import("./sessions");
    dal = await import("./dal");
    ({ accountFromSessionToken, checkSessionToken } = await import("./sessionTokenAccount"));
  });
  beforeEach(() => {
    sessions = s.memoryStaffSessionStore();
    s._useStaffSessionStore(sessions);
  });
  afterAll(() => s._useStaffSessionStore(null));

  const tokenOf = (sessionId?: string, userId = account.id) =>
    signSessionToken({ id: userId, email: "nour@example.test", sessionId }, 0);
  const open = async (kind: "web" | "phone" = "phone", userId = account.id) =>
    (await s.startStaffSession({ userId, kind }))!;

  test("an open session's token is accepted by every reader", async () => {
    const token = tokenOf(await open());
    expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
    expect((await accountFromSessionToken(token))?.claims.id).toBe(account.id);
    expect(await dal.sessionEndReason(withBearer(token))).toBeNull();
  });

  test.each(["signed_out", "ended_by_you", "ended_by_admin", "idle", "max_age"] as const)(
    "ended as %s: refused everywhere, and the reason is the row's",
    async (reason) => {
      const id = await open();
      const token = tokenOf(id);
      expect(await s.endStaffSession(id, reason)).toBe(true);
      expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
      expect(await accountFromSessionToken(token)).toBeNull();
      expect(await checkSessionToken(token)).toEqual({ ok: false, reason });
      expect(await dal.sessionEndReason(withBearer(token))).toBe(reason);
    },
  );

  test("the browser's own API token (a web row) is refused the same way", async () => {
    const id = await open("web");
    const token = tokenOf(id);
    expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
    await s.endStaffSession(id, "signed_out");
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    expect(await dal.sessionEndReason(withBearer(token))).toBe("signed_out");
  });

  test("a token without a session, with an unknown one, or with another account's is expired", async () => {
    const other = await open("phone", "55555555-5555-4555-8555-555555555555");
    for (const token of [tokenOf(undefined), tokenOf(crypto.randomUUID()), tokenOf(other)]) {
      expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
      expect(await accountFromSessionToken(token)).toBeNull();
      expect(await checkSessionToken(token)).toEqual({ ok: false, reason: "expired" });
      expect(await dal.sessionEndReason(withBearer(token))).toBe("expired");
    }
  });

  test("past its absolute end the session is ended as max_age at the next request", async () => {
    const id = (await s.startStaffSession({ userId: account.id, kind: "phone", now: new Date(Date.now() - 31 * 86_400_000) }))!;
    const token = tokenOf(id);
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    expect(sessions.rows.get(id)?.endReason).toBe("max_age");
    expect(await dal.sessionEndReason(withBearer(token))).toBe("max_age");
  });

  test("the version numbers still come first (password change, denial)", async () => {
    const token = tokenOf(await open());
    account.tokenVersion = 1;
    expect(await dal.sessionEndReason(withBearer(token))).toBe("signed_out_elsewhere");
    expect(await checkSessionToken(token)).toEqual({ ok: false, reason: "signed_out_elsewhere" });
  });

  test("a session row that can't be read is not accepted: the request fails, it is not signed out", async () => {
    const token = tokenOf(await open());
    sessions.read = async () => {
      throw new Error("connection refused");
    };
    await expect(verifySessionFromRequest(withBearer(token))).rejects.toThrow();
    await expect(accountFromSessionToken(token)).rejects.toThrow();
  });
});

// Sessions plan, Q31: a phone's token from before sessions (no `sid`, issued before the
// cutoff) gets one staff session at its next contact and is that session from then on.
// Browsers' tokens and later phone tokens without `sid` stay refused.
describe("a phone signed in before sessions", () => {
  let sessions: ReturnType<typeof import("./sessions").memoryStaffSessionStore>;
  let s: typeof import("./sessions");
  let dal: typeof import("./dal");
  let st: typeof import("./sessionTokenAccount");
  let CUTOFF: number;
  const HOUR = 3600 * 1000;

  beforeAll(async () => {
    s = await import("./sessions");
    dal = await import("./dal");
    st = await import("./sessionTokenAccount");
    CUTOFF = s.PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.getTime();
  });
  beforeEach(() => {
    sessions = s.memoryStaffSessionStore();
    s._useStaffSessionStore(sessions);
  });
  afterAll(() => s._useStaffSessionStore(null));

  /** A token as the server signed it at `at`, then the clock moves to a day after the cutoff. */
  const signedAt = (at: number, kind: "phone" | "browser" = "phone") => {
    setSystemTime(new Date(at));
    const user =
      kind === "phone"
        ? { id: account.id, email: "nour@example.test", accountType: CLINICIAN, isAdmin: false, firstName: "Nour", lastName: "Test" }
        : { id: account.id, email: "nour@example.test", isAdmin: false };
    const token = signSessionToken(user, 0);
    setSystemTime(new Date(CUTOFF + 24 * HOUR));
    return token;
  };
  const rows = () => [...sessions.rows.values()];

  test("adopted once: one phone row for the token, with its sign-in and end times, at every reader", async () => {
    const token = signedAt(CUTOFF - HOUR);
    const claims = jwt.decode(token) as { iat: number; exp: number };
    expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({
      id: s.adoptedSessionId(token),
      userId: account.id,
      kind: "phone",
      createdAt: new Date(claims.iat * 1000),
      expiresAt: new Date(claims.exp * 1000),
      endedAt: null,
    });
    // Later requests, by any reader, use the same row.
    expect((await st.checkSessionToken(token)).ok).toBe(true);
    expect((await st.accountFromSessionToken(token))?.claims.sessionId).toBe(s.adoptedSessionId(token));
    expect(await dal.sessionEndReason(withBearer(token))).toBeNull();
    expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
    expect(rows()).toHaveLength(1);
  });

  test("the check by token alone adopts too (the sync token refresh, sign-out)", async () => {
    const token = signedAt(CUTOFF - HOUR);
    expect((await st.checkSessionToken(token, { allowPending: true })).ok).toBe(true);
    expect(rows().map((r) => r.id)).toEqual([s.adoptedSessionId(token)]);
  });

  test("adopted, then ended by an admin: refused with the admin's reason, and not adopted again", async () => {
    const token = signedAt(CUTOFF - HOUR);
    expect((await verifySessionFromRequest(withBearer(token)))?.userId).toBe(account.id);
    expect(await s.endStaffSessionsOf(account.id, { kinds: ["phone"], reason: "ended_by_admin" })).toBe(1);
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    expect(await st.checkSessionToken(token)).toEqual({ ok: false, reason: "ended_by_admin" });
    expect(await dal.sessionEndReason(withBearer(token))).toBe("ended_by_admin");
    expect(rows()).toHaveLength(1);
  });

  test("adopted, then signed out on its row: refused", async () => {
    const token = signedAt(CUTOFF - HOUR);
    const check = await st.checkSessionToken(token);
    expect(check.ok).toBe(true);
    expect(await s.endStaffSession(check.ok ? check.claims.sessionId : undefined, "signed_out")).toBe(true);
    expect(await st.checkSessionToken(token)).toEqual({ ok: false, reason: "signed_out" });
  });

  test("the version numbers still come first: no row for a token whose version moved on", async () => {
    const token = signedAt(CUTOFF - HOUR);
    account.tokenVersion = 1;
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    expect(await st.checkSessionToken(token)).toEqual({ ok: false, reason: "signed_out_elsewhere" });
    expect(rows()).toHaveLength(0);
  });

  test("a phone token issued at or after the cutoff without a session: refused, no row", async () => {
    for (const at of [CUTOFF, CUTOFF + HOUR]) {
      const token = signedAt(at);
      expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
      expect(await st.checkSessionToken(token)).toEqual({ ok: false, reason: "expired" });
      expect(await dal.sessionEndReason(withBearer(token))).toBe("expired");
    }
    expect(rows()).toHaveLength(0);
  });

  test("the browser's API token from before sessions: refused, no row", async () => {
    const token = signedAt(CUTOFF - HOUR, "browser");
    expect(await verifySessionFromRequest(withBearer(token))).toBeNull();
    expect(await st.checkSessionToken(token)).toEqual({ ok: false, reason: "expired" });
    expect(rows()).toHaveLength(0);
  });

  test("first requests arriving together write one row", async () => {
    const token = signedAt(CUTOFF - HOUR);
    const answers = await Promise.all([
      verifySessionFromRequest(withBearer(token)),
      verifySessionFromRequest(withBearer(token)),
      st.checkSessionToken(token),
      st.checkSessionToken(token),
    ]);
    expect(answers.every((a) => a !== null && (a as { ok?: boolean }).ok !== false)).toBe(true);
    expect(rows()).toHaveLength(1);
  });

  test("a row that can't be written: the generic server error, never a session-less answer", async () => {
    const token = signedAt(CUTOFF - HOUR);
    sessions.insertOnce = async () => {
      throw new Error(`insert failed for ${account.id} nour@example.test`);
    };
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(verifySessionFromRequest(withBearer(token))).rejects.toThrow("Something went wrong. Try again.");
      await expect(st.checkSessionToken(token)).rejects.toThrow("Something went wrong. Try again.");
      const logged = errors.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
      expect(logged).not.toContain(account.id);
      expect(logged).not.toContain("nour@example.test");
    } finally {
      errors.mockRestore();
    }
    expect(rows()).toHaveLength(0);
  });
});
