// apps/web/lib/sessions/webSignIn.test.ts
//
// A web sign-in (password, passkey or demo entry: every provider ends in the NextAuth jwt
// callback) starts one staff session of kind "web", and both the cookie and its API token name
// it. When the row can't be written the cookie is the one a sign-in made before sessions.
import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import jwt from "jsonwebtoken";
import type { NextAuthOptions } from "next-auth";
import { readSessionToken } from "@/lib/sessionToken";
import { _useStaffSessionStore, memoryStaffSessionStore } from "./index";

const SECRET = "made-up-nextauth-secret-for-the-sessions-test";
const RANA = "44444444-4444-4444-8444-444444444444";

// Other test files replace "@/lib/auth" for the whole run (bun's mock.module); the real module
// is loaded under another specifier (as lib/authDataShape.test.ts does).
let authOptions: NextAuthOptions;
let store: ReturnType<typeof memoryStaffSessionStore>;
beforeAll(async () => {
  const real = await import(`${new URL("../auth.ts", import.meta.url).pathname}?sessions`);
  ({ authOptions } = real as typeof import("@/lib/auth"));
});
beforeEach(() => {
  store = memoryStaffSessionStore();
  _useStaffSessionStore(store);
});
afterAll(() => _useStaffSessionStore(null));

/** The cookie's contents right after a sign-in: what the jwt callback makes of the account. */
async function signedIn(signInHeaders?: Record<string, string>): Promise<Record<string, unknown>> {
  const before = process.env.NEXTAUTH_SECRET;
  process.env.NEXTAUTH_SECRET = SECRET;
  try {
    const user = {
      id: RANA,
      email: "rana@example.test",
      firstName: "Rana",
      lastName: "Test",
      isAdmin: false,
      tokenVersion: 4,
      webSessionVersion: 2,
      ...(signInHeaders ? { signInHeaders } : {}),
    };
    return (await authOptions.callbacks!.jwt!({ token: {}, user } as never)) as Record<string, unknown>;
  } finally {
    if (before === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = before;
  }
}

describe("a web sign-in starts a staff session", () => {
  test("one web row; the cookie and its API token name it", async () => {
    const cookie = await signedIn({
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.2 Safari/605.1.15",
      "x-forwarded-for": "203.0.113.7",
    });
    expect(store.rows.size).toBe(1);
    const [row] = [...store.rows.values()];
    expect(row).toMatchObject({
      userId: RANA,
      kind: "web",
      deviceLabel: "Safari on Mac",
      lastIp: "203.0.113.7",
      idleMinutes: null,
      dataShape: null,
      endedAt: null,
    });
    expect(cookie.sid).toBe(row.id);
    expect(readSessionToken(cookie.accessToken as string, { secret: SECRET })?.sessionId).toBe(row.id);
    // The rest of the cookie is what it was.
    expect(cookie.wv).toBe(2);
    expect((jwt.decode(cookie.accessToken as string) as Record<string, unknown>).tv).toBe(4);
  });

  test("two sign-ins, two rows", async () => {
    const a = await signedIn();
    const b = await signedIn();
    expect(store.rows.size).toBe(2);
    expect(a.sid).not.toBe(b.sid);
    expect([...store.rows.values()].every((r) => r.deviceLabel === null && r.lastIp === null)).toBe(true);
  });

  test("a row that can't be written: the same cookie as before sessions, without a session id", async () => {
    const withRow = await signedIn();
    _useStaffSessionStore({
      ...store,
      insert: async () => {
        throw new Error("relation does not exist");
      },
    });
    const errors = spyOn(console, "error").mockImplementation(() => {});
    let without: Record<string, unknown>;
    try {
      without = await signedIn();
    } finally {
      errors.mockRestore();
    }
    expect(without.sid).toBeUndefined();
    expect(Object.keys(without).sort()).toEqual(Object.keys(withRow).filter((k) => k !== "sid").sort());
    const claims = jwt.decode(without.accessToken as string) as Record<string, unknown>;
    expect(Object.keys(claims)).toEqual(["id", "email", "isAdmin", "doctorSpecialty", "purpose", "tv", "ds", "iat", "exp"]);
    expect(readSessionToken(without.accessToken as string, { secret: SECRET })?.id).toBe(RANA);
  });
});
