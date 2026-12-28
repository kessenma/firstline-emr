// Signed-in "Change password" (/api/user/change-password) with a stand-in
// database: the current password is required and wrong ones are limited, the
// new one follows the reset rule, and a change ends the account's other web
// and phone sessions while the session that made it keeps working.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { getTableName } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { CLINICIAN } from "@firstline/shared/user";

process.env.JWT_SECRET = "test-jwt-secret-for-password-change-0123456789";
process.env.NEXTAUTH_SECRET = "test-nextauth-secret-for-password-change-0123";

interface Row {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  password: string | null;
  authorized: boolean;
  tokenVersion: number;
  webSessionVersion: number;
  accountType: string;
  doctorSpecialty: string[];
  admin: { id: string } | null;
}

const NOOR = "aaaaaaaa-1111-4111-8111-111111111111";
const SAMI = "bbbbbbbb-2222-4222-8222-222222222222";
const OLD = "old-garden-4";
const NEW = "harbor-lamp-7";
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
        const row = state.users.find((u) => u.id === id);
        return row ? { ...row } : undefined;
      },
    },
  },
  update: (table: unknown) => ({
    set: (values: Record<string, unknown>) => ({
      where: (where: unknown) => ({
        returning: async () => {
          if (getTableName(table as never) !== "users") return [];
          const u = state.users.find((x) => x.id === idIn(where));
          if (!u) return [];
          if (typeof values.password === "string") u.password = values.password;
          if ("tokenVersion" in values) u.tokenVersion += 1;
          if ("webSessionVersion" in values) u.webSessionVersion += 1;
          return [{ id: u.id, tokenVersion: u.tokenVersion, webSessionVersion: u.webSessionVersion }];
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

// The web session the NextAuth stand-in reports (null = no browser session).
let webSessionUser: string | null = null;
mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({
  getServerSession: async () =>
    webSessionUser ? { user: { id: webSessionUser, email: "", accountType: CLINICIAN } } : null,
}));
mock.module("@/lib/auth", () => ({ authOptions: {} }));

let changePassword: (req: Request) => Promise<Response>;
let tokenFor: (id: string) => string;
let accountFromSessionToken: (t: string) => Promise<unknown>;
let readSessionToken: typeof import("@/lib/sessionToken").readSessionToken;
let encode: typeof import("next-auth/jwt").encode;
let decode: typeof import("next-auth/jwt").decode;
let webSessionIsCurrent: typeof import("@/lib/webSessions").webSessionIsCurrent;
let clearWrong: () => void;
let freeTries = 0;
// A change names a staff session and fails without one (lib/sessions/): rows are kept in
// memory here.
let sessions: ReturnType<typeof import("@/lib/sessions").memoryStaffSessionStore>;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const staffSessions = await import("@/lib/sessions");
  sessions = staffSessions.memoryStaffSessionStore();
  staffSessions._useStaffSessionStore(sessions);
  const route = await import("./route");
  changePassword = (req) => route.POST(new NextRequest(req));
  const st = await import("@/lib/sessionToken");
  readSessionToken = st.readSessionToken;
  // A phone signed in with its own open session (every session token names one).
  tokenFor = (id) => {
    const u = state.users.find((x) => x.id === id)!;
    const sessionId = crypto.randomUUID();
    const now = new Date();
    sessions.rows.set(sessionId, {
      id: sessionId, userId: id, kind: "phone", createdAt: now, lastActiveAt: now,
      expiresAt: staffSessions.staffSessionExpiry(now), idleMinutes: null, endedAt: null,
      endReason: null, deviceLabel: null, lastIp: null, appVersion: null, dataShape: null,
    });
    return st.signSessionToken({ id, email: u.email, sessionId }, u.tokenVersion);
  };
  accountFromSessionToken = (await import("@/lib/sessionTokenAccount")).accountFromSessionToken;
  ({ encode, decode } = await import("next-auth/jwt"));
  webSessionIsCurrent = (await import("@/lib/webSessions")).webSessionIsCurrent;
  // Wrong passwords are counted in memory here (lib/signInLimits.ts).
  const signInLimits = await import("@/lib/signInLimits");
  const limits = signInLimits.memorySignInLimitStore();
  signInLimits._useSignInLimitStore(limits);
  clearWrong = () => limits.rows.clear();
  freeTries = signInLimits.SIGN_IN_LIMIT_DEFAULTS.freeTries;
});

afterAll(async () => {
  (await import("@/lib/signInLimits"))._useSignInLimitStore(null);
  (await import("@/lib/sessions"))._useStaffSessionStore(null);
});

let oldHash = "";
beforeAll(async () => {
  oldHash = await bcrypt.hash(OLD, 4);
});

beforeEach(() => {
  const common = {
    authorized: true, tokenVersion: 0, webSessionVersion: 0, accountType: CLINICIAN,
    doctorSpecialty: [], admin: null, password: oldHash,
  };
  state.users = [
    { ...common, id: NOOR, email: "noor@example.test", firstName: "Noor", lastName: "Test" },
    { ...common, id: SAMI, email: "sami@example.test", firstName: "Sami", lastName: "Test" },
  ];
  state.logs = [];
  webSessionUser = null;
  clearWrong?.();
});

const post = (body: unknown, opts: { bearer?: string; cookie?: string } = {}) =>
  new Request("http://localhost/api/user/change-password", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(opts.bearer ? { authorization: `Bearer ${opts.bearer}` } : {}),
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
    },
    body: JSON.stringify(body),
  });

const browserCookie = async (id: string, wv: number) =>
  `next-auth.session-token=${await encode({
    token: { sub: id, id, email: "noor@example.test", wv },
    secret: process.env.NEXTAUTH_SECRET!,
  })}`;

/** The renewed session value from Set-Cookie (joined chunks), or null. */
function sessionFrom(res: Response): string | null {
  const parts = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .filter((c) => c.startsWith("next-auth.session-token"))
    .map((c) => c.slice(c.indexOf("=") + 1))
    .filter(Boolean);
  return parts.length ? parts.join("") : null;
}

describe("change password: refusals", () => {
  test("without a session: 401", async () => {
    const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }));
    expect(res.status).toBe(401);
  });

  test("the new password follows the reset rule", async () => {
    for (const newPassword of ["short1", "no-digits-here"]) {
      const res = await changePassword(post({ currentPassword: OLD, newPassword }, { bearer: tokenFor(NOOR) }));
      expect(res.status).toBe(400);
    }
    const same = await changePassword(post({ currentPassword: OLD, newPassword: OLD }, { bearer: tokenFor(NOOR) }));
    expect(same.status).toBe(400);
    expect(state.users[0].password).toBe(oldHash);
    expect(state.users[0].tokenVersion).toBe(0);
  });

  test("a wrong current password changes nothing", async () => {
    const res = await changePassword(post({ currentPassword: "not-it-9", newPassword: NEW }, { bearer: tokenFor(SAMI) }));
    expect(res.status).toBe(400);
    expect(state.users[1].password).toBe(oldHash);
    expect(state.users[1].tokenVersion).toBe(0);
    expect(state.logs).toHaveLength(0);
  });

  test("after the free wrong current passwords even the right one waits", async () => {
    const token = tokenFor(NOOR);
    for (let i = 0; i < freeTries; i++) {
      const r = await changePassword(post({ currentPassword: `wrong-${i}x`, newPassword: NEW }, { bearer: token }));
      expect(r.status).toBe(400);
    }
    const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { bearer: token }));
    expect(res.status).toBe(429);
    expect(state.users[0].password).toBe(oldHash);
    // Another account is not held up.
    const other = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { bearer: tokenFor(SAMI) }));
    expect(other.status).toBe(200);
  });
});

describe("change password from a phone", () => {
  test("ends the account's other sessions; this phone gets a new token", async () => {
    const thisPhone = tokenFor(SAMI);
    const otherPhone = tokenFor(SAMI);

    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => lines.push(args.map(String).join(" "));
    let res: Response;
    try {
      res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { bearer: thisPhone }));
    } finally {
      console.log = original;
    }
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const u = state.users[1];
    expect(await bcrypt.compare(NEW, u.password!)).toBe(true);
    expect(u.tokenVersion).toBe(1);
    expect(u.webSessionVersion).toBe(1);

    expect(await accountFromSessionToken(otherPhone)).toBeNull();
    expect(await accountFromSessionToken(body.authToken)).not.toBeNull();
    expect(readSessionToken(body.authToken)?.tokenVersion).toBe(1);
    // Old browser sessions (version 0) have ended.
    expect(await webSessionIsCurrent(SAMI, { wv: 0 })).toBe(false);
    expect(sessionFrom(res)).toBeNull();

    // A log row with ids only, and no names or addresses in the server log.
    expect(state.logs).toEqual([
      {
        table: "user_profile_logs",
        userId: SAMI,
        changedBy: SAMI,
        changes: [{ field: "password", oldValue: null, newValue: "changed" }],
        isAdminAction: false,
      },
    ]);
    const logged = lines.join("\n");
    expect(logged).toContain(SAMI);
    for (const word of ["Sami", "sami@example.test", NEW, OLD]) expect(logged).not.toContain(word);
  });
});

describe("change password from a browser", () => {
  test("this browser's session is re-issued; other browsers and phones end", async () => {
    webSessionUser = NOOR;
    const phone = tokenFor(NOOR);
    const res = await changePassword(
      post({ currentPassword: OLD, newPassword: NEW }, { cookie: await browserCookie(NOOR, 0) }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.authToken).toBeUndefined();

    const value = sessionFrom(res);
    expect(value).not.toBeNull();
    const renewed = await decode({ token: value!, secret: process.env.NEXTAUTH_SECRET! });
    expect(renewed?.id).toBe(NOOR);
    expect(renewed?.wv).toBe(1);
    expect(await webSessionIsCurrent(NOOR, renewed!)).toBe(true);
    expect(await webSessionIsCurrent(NOOR, { wv: 0 })).toBe(false);

    // The session's API token carries the new token version.
    const api = readSessionToken(renewed!.accessToken as string, {
      secret: process.env.NEXTAUTH_SECRET!,
    });
    expect(api?.tokenVersion).toBe(1);
    expect(await accountFromSessionToken(phone)).toBeNull();

    const cookieLine = res.headers.getSetCookie().find((c) => c.startsWith("next-auth.session-token="))!;
    expect(cookieLine.toLowerCase()).toContain("httponly");
    expect(cookieLine.toLowerCase()).toContain("samesite=lax");
  });

  test("a browser session that had already ended is not brought back", async () => {
    state.users[0].webSessionVersion = 3;
    const res = await changePassword(
      post({ currentPassword: OLD, newPassword: NEW }, { cookie: await browserCookie(NOOR, 2), bearer: tokenFor(NOOR) }),
    );
    expect(res.status).toBe(200);
    expect(sessionFrom(res)).toBeNull();
    expect((await res.json()).authToken).toBeString();
  });
});

// The session that changed the password keeps its staff session (lib/sessions/); one from
// before sessions were written starts one, and when that row can't be written nothing changes.
describe("change password and the staff session", () => {
  let startStaffSession: typeof import("@/lib/sessions").startStaffSession;
  let sign: typeof import("@/lib/sessionToken").signSessionToken;

  beforeAll(async () => {
    startStaffSession = (await import("@/lib/sessions")).startStaffSession;
    sign = (await import("@/lib/sessionToken")).signSessionToken;
  });
  beforeEach(() => sessions.rows.clear());

  /** Calls the route while no session row can be written. */
  async function withoutRows(req: Request): Promise<Response> {
    const s = await import("@/lib/sessions");
    s._useStaffSessionStore({
      ...sessions,
      insert: async () => {
        throw new Error("relation does not exist");
      },
    });
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      return await changePassword(req);
    } finally {
      errors.mockRestore();
      s._useStaffSessionStore(sessions);
    }
  }
  const unchanged = (id: string) => {
    const u = state.users.find((x) => x.id === id)!;
    expect(u.password).toBe(oldHash);
    expect(u.tokenVersion).toBe(0);
    expect(u.webSessionVersion).toBe(0);
    expect(state.logs).toEqual([]);
  };

  const sidOf = (token: string) =>
    JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sid as string | undefined;

  test("a phone: the new token names the same session, and no row is added", async () => {
    const sid = (await startStaffSession({ userId: SAMI, kind: "phone" }))!;
    const token = sign({ id: SAMI, email: "sami@example.test", sessionId: sid }, 0);
    const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { bearer: token }));
    expect(res.status).toBe(200);
    expect(sidOf((await res.json()).authToken)).toBe(sid);
    expect(sessions.rows.size).toBe(1);
  });

  test("a token without a session that is no phone's from before sessions is refused: nothing changes", async () => {
    const token = sign({ id: SAMI, email: "sami@example.test" }, 0);
    const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { bearer: token }));
    expect(res.status).toBe(401);
    expect(sessions.rows.size).toBe(0);
    unchanged(SAMI);
  });

  describe("a phone signed in before sessions (Q31)", () => {
    afterEach(() => setSystemTime());

    test("its adopted session stays and the new token names it; the account's other sessions end", async () => {
      const s = await import("@/lib/sessions");
      const cutoff = s.PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.getTime();
      setSystemTime(new Date(cutoff - 3600_000));
      const old = sign(
        { id: SAMI, email: "sami@example.test", accountType: CLINICIAN, firstName: "Sami", lastName: "Test" },
        0,
      );
      setSystemTime(new Date(cutoff + 86_400_000));
      const otherPhone = (await startStaffSession({ userId: SAMI, kind: "phone" }))!;
      const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { bearer: old }));
      expect(res.status).toBe(200);
      const fresh = (await res.json()).authToken as string;
      const adopted = s.adoptedSessionId(old);
      expect(sidOf(fresh)).toBe(adopted);
      expect(sessions.rows.get(adopted)).toMatchObject({ userId: SAMI, kind: "phone", endedAt: null });
      expect(sessions.rows.get(otherPhone)!.endReason).toBe("ended_by_you");
      expect(sessions.rows.size).toBe(2);
      expect(await accountFromSessionToken(fresh)).not.toBeNull();
      // The old token's version moved on.
      expect(await accountFromSessionToken(old)).toBeNull();
    });
  });

  test("a browser: the renewed cookie and its API token keep the session, and no row is added", async () => {
    webSessionUser = NOOR;
    const sid = (await startStaffSession({ userId: NOOR, kind: "web" }))!;
    const cookie = `next-auth.session-token=${await encode({
      token: { sub: NOOR, id: NOOR, email: "noor@example.test", wv: 0, sid },
      secret: process.env.NEXTAUTH_SECRET!,
    })}`;
    const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { cookie }));
    expect(res.status).toBe(200);
    const renewed = await decode({ token: sessionFrom(res)!, secret: process.env.NEXTAUTH_SECRET! });
    expect(renewed?.sid).toBe(sid);
    expect(sidOf(renewed!.accessToken as string)).toBe(sid);
    expect(sessions.rows.size).toBe(1);
  });

  test("a browser cookie from before sessions: one web row is started and the cookie names it", async () => {
    webSessionUser = NOOR;
    const res = await changePassword(
      post({ currentPassword: OLD, newPassword: NEW }, { cookie: await browserCookie(NOOR, 0) }),
    );
    expect(res.status).toBe(200);
    expect(sessions.rows.size).toBe(1);
    const [row] = [...sessions.rows.values()];
    expect(row).toMatchObject({ userId: NOOR, kind: "web" });
    const renewed = await decode({ token: sessionFrom(res)!, secret: process.env.NEXTAUTH_SECRET! });
    expect(renewed?.sid).toBe(row.id);
    expect(sidOf(renewed!.accessToken as string)).toBe(row.id);
  });

  test("a refused change starts and changes no session", async () => {
    const token = tokenFor(SAMI);
    const before = structuredClone([...sessions.rows.values()]);
    const res = await changePassword(post({ currentPassword: "not-it-9", newPassword: NEW }, { bearer: token }));
    expect(res.status).toBe(400);
    expect([...sessions.rows.values()]).toEqual(before);
  });

  test("a browser cookie from before sessions, a row that can't be written: the server error, nothing changed", async () => {
    webSessionUser = NOOR;
    const res = await withoutRows(
      post({ currentPassword: OLD, newPassword: NEW }, { cookie: await browserCookie(NOOR, 0) }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, message: "Could not change the password. Try again." });
    expect(sessionFrom(res)).toBeNull();
    unchanged(NOOR);
  });

  test("every other session of the account ends (ended_by_you); this one and other accounts' stay", async () => {
    const mine = (await startStaffSession({ userId: SAMI, kind: "phone" }))!;
    const otherPhone = (await startStaffSession({ userId: SAMI, kind: "phone" }))!;
    const browser = (await startStaffSession({ userId: SAMI, kind: "web" }))!;
    const someoneElse = (await startStaffSession({ userId: NOOR, kind: "web" }))!;
    const token = sign({ id: SAMI, email: "sami@example.test", sessionId: mine }, 0);
    const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { bearer: token }));
    expect(res.status).toBe(200);
    expect(sessions.rows.get(mine)!.endedAt).toBeNull();
    expect(sessions.rows.get(otherPhone)!.endReason).toBe("ended_by_you");
    expect(sessions.rows.get(browser)!.endReason).toBe("ended_by_you");
    expect(sessions.rows.get(someoneElse)!.endedAt).toBeNull();
    // The new token works; a token of an ended session does not.
    expect(await accountFromSessionToken((await res.json()).authToken)).not.toBeNull();
    expect(await accountFromSessionToken(sign({ id: SAMI, email: "s@example.test", sessionId: otherPhone }, 1))).toBeNull();
  });

  test("a browser's change keeps its own session and ends the account's phones", async () => {
    webSessionUser = NOOR;
    const sid = (await startStaffSession({ userId: NOOR, kind: "web" }))!;
    const phone = (await startStaffSession({ userId: NOOR, kind: "phone" }))!;
    const cookie = `next-auth.session-token=${await encode({
      token: { sub: NOOR, id: NOOR, email: "noor@example.test", wv: 0, sid },
      secret: process.env.NEXTAUTH_SECRET!,
    })}`;
    const res = await changePassword(post({ currentPassword: OLD, newPassword: NEW }, { cookie }));
    expect(res.status).toBe(200);
    expect(sessions.rows.get(sid)!.endedAt).toBeNull();
    expect(sessions.rows.get(phone)!.endReason).toBe("ended_by_you");
  });

  test("a session that has its row needs no new one: the change goes through while rows can't be written", async () => {
    const sid = (await startStaffSession({ userId: SAMI, kind: "phone" }))!;
    const token = sign({ id: SAMI, email: "sami@example.test", sessionId: sid }, 0);
    const res = await withoutRows(post({ currentPassword: OLD, newPassword: NEW }, { bearer: token }));
    expect(res.status).toBe(200);
    expect(sidOf((await res.json()).authToken)).toBe(sid);
  });
});
