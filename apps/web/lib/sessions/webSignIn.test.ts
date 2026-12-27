// apps/web/lib/sessions/webSignIn.test.ts
//
// A web sign-in (password, passkey or demo entry) starts one staff session of kind "web" in
// createSessionUser, where both providers end (lib/auth.ts; the start and its failure are
// tested through the password provider in app/api/auth/mobile-login/mobileLogin.test.ts). The
// NextAuth jwt callback then makes the cookie: it and its API token both name that session.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import type { NextAuthOptions } from "next-auth";
import { readSessionToken } from "@/lib/sessionToken";
import { _useStaffSessionStore, memoryStaffSessionStore } from "./index";

const SECRET = "made-up-nextauth-secret-for-the-sessions-test";
const RANA = "44444444-4444-4444-8444-444444444444";
const SESSION = "55555555-5555-4555-8555-555555555555";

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

/** The cookie's contents right after a sign-in: what the jwt callback makes of the session user. */
async function signedIn(sessionId?: string): Promise<Record<string, unknown>> {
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
      ...(sessionId ? { sessionId } : {}),
    };
    return (await authOptions.callbacks!.jwt!({ token: {}, user } as never)) as Record<string, unknown>;
  } finally {
    if (before === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = before;
  }
}

describe("the cookie of a web sign-in names its staff session", () => {
  test("the cookie and its API token name the session the sign-in started", async () => {
    const cookie = await signedIn(SESSION);
    expect(cookie.sid).toBe(SESSION);
    expect(readSessionToken(cookie.accessToken as string, { secret: SECRET })?.sessionId).toBe(SESSION);
    // The rest of the cookie is what it was.
    expect(cookie.wv).toBe(2);
    expect((jwt.decode(cookie.accessToken as string) as Record<string, unknown>).tv).toBe(4);
  });

  test("the cookie is made without writing a row of its own", async () => {
    await signedIn(SESSION);
    expect(store.rows.size).toBe(0);
  });
});
