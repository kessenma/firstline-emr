// POST /api/auth/sign-out (a phone signing out) and the browser's sign-out
// (NextAuth events.signOut): each ends the staff session it names, and every
// token of that session is refused afterwards (sessions plan, Phase 1).
import { afterAll, beforeAll, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";

process.env.JWT_SECRET = "test-jwt-secret-for-sign-out-0123456789";
process.env.NEXTAUTH_SECRET = "test-nextauth-secret-for-sign-out-0123";

const RANA = "77777777-7777-4777-8777-777777777777";
const account = { id: RANA, authorized: true as boolean | null, tokenVersion: 0 };

const fakeDb = {
  query: {
    users: {
      findFirst: async () => ({ ...account, webSessionVersion: 0, accountType: "Triage", admin: null }),
    },
  },
};
mock.module("@/db", () => ({ pool: {}, db: fakeDb }));

type Sessions = typeof import("@/lib/sessions");
let S: Sessions;
let store: ReturnType<Sessions["memoryStaffSessionStore"]>;
let signOut: (req: Request) => Promise<Response>;
let sign: typeof import("@/lib/sessionToken").signSessionToken;
let accountFromSessionToken: typeof import("@/lib/sessionTokenAccount").accountFromSessionToken;

beforeAll(async () => {
  S = await import("@/lib/sessions");
  const { NextRequest } = await import("next/server");
  const route = await import("./route");
  signOut = (req) => route.POST(new NextRequest(req));
  sign = (await import("@/lib/sessionToken")).signSessionToken;
  accountFromSessionToken = (await import("@/lib/sessionTokenAccount")).accountFromSessionToken;
});
beforeEach(() => {
  store = S.memoryStaffSessionStore();
  S._useStaffSessionStore(store);
  account.authorized = true;
  account.tokenVersion = 0;
});
afterAll(() => S._useStaffSessionStore(null));

const post = (token?: string) =>
  new Request("http://localhost/api/auth/sign-out", {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const phone = async () => {
  const sid = (await S.startStaffSession({ userId: RANA, kind: "phone" }))!;
  return { sid, token: sign({ id: RANA, email: "rana@example.test", sessionId: sid }, 0) };
};

describe("POST /api/auth/sign-out", () => {
  test("ends the phone's session: 200, then its token is refused with SIGNED_OUT", async () => {
    const { sid, token } = await phone();
    const other = await phone();
    const res = await signOut(post(token));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(store.rows.get(sid)).toMatchObject({ endReason: "signed_out" });
    expect(await accountFromSessionToken(token)).toBeNull();
    // The person's other phone stays signed in.
    expect(store.rows.get(other.sid)!.endedAt).toBeNull();
    expect(await accountFromSessionToken(other.token)).not.toBeNull();

    const again = await signOut(post(token));
    expect(again.status).toBe(401);
    expect(await again.json()).toEqual({ ok: false, error: "Unauthorized", code: "SIGNED_OUT" });
  });

  test("a pending account signs out too", async () => {
    const { sid, token } = await phone();
    account.authorized = false;
    expect((await signOut(post(token))).status).toBe(200);
    expect(store.rows.get(sid)).toMatchObject({ endReason: "signed_out" });
  });

  test("no token, junk, or a token that names no session: 401 SESSION_EXPIRED, nothing ended", async () => {
    const { sid } = await phone();
    for (const token of [undefined, "not-a-token", sign({ id: RANA, email: "rana@example.test" }, 0)]) {
      const res = await signOut(post(token));
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe("SESSION_EXPIRED");
    }
    expect(store.rows.get(sid)!.endedAt).toBeNull();
  });

  test("a phone signed in before sessions: its adopted session ends, and the token is refused", async () => {
    const cutoff = S.PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.getTime();
    try {
      setSystemTime(new Date(cutoff - 3600_000));
      const old = sign({ id: RANA, email: "rana@example.test", accountType: "Triage", firstName: "Rana" }, 0);
      setSystemTime(new Date(cutoff + 86_400_000));
      const res = await signOut(post(old));
      expect(res.status).toBe(200);
      expect(store.rows.get(S.adoptedSessionId(old))).toMatchObject({ kind: "phone", endReason: "signed_out" });
      expect(await accountFromSessionToken(old)).toBeNull();
      expect((await (await signOut(post(old))).json()).code).toBe("SIGNED_OUT");
      expect(store.rows.size).toBe(1);
    } finally {
      setSystemTime();
    }
  });

  test("a token whose version moved on (password changed): 401 SIGNED_OUT_ELSEWHERE", async () => {
    const { token } = await phone();
    account.tokenVersion = 1;
    const res = await signOut(post(token));
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("SIGNED_OUT_ELSEWHERE");
  });

  test("a session row that can't be read or ended: 500, never a false success", async () => {
    const { token } = await phone();
    store.end = async () => {
      throw new Error("connection refused");
    };
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args.map(String).join(" "));
    try {
      const res = await signOut(post(token));
      expect(res.status).toBe(500);
      expect((await res.json()).ok).toBe(false);
    } finally {
      console.error = original;
    }
    expect(errors.join("\n")).not.toContain(token);
  });
});

describe("the browser's sign-out (NextAuth events.signOut)", () => {
  test("ends the session the cookie names; nothing for a cookie without one", async () => {
    const { authOptions } = (await import("@/lib/auth.ts?real")) as typeof import("@/lib/auth");
    const event = authOptions.events!.signOut! as (m: unknown) => Promise<void>;
    const sid = (await S.startStaffSession({ userId: RANA, kind: "web" }))!;
    await event({ token: { id: RANA, sid } });
    expect(store.rows.get(sid)).toMatchObject({ endReason: "signed_out" });
    // The cookie's API token names the same session, so it is refused too.
    expect(await accountFromSessionToken(sign({ id: RANA, email: "r@example.test", sessionId: sid }, 0))).toBeNull();
    await event({ token: { id: RANA } });
    await event({ token: null });
    expect([...store.rows.values()].filter((r) => r.endedAt)).toHaveLength(1);
  });
});
