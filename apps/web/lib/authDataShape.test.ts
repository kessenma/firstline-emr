// apps/web/lib/authDataShape.test.ts
//
// The web's own sign-in and the data shape number (lib/dataShape.ts): a browser shows the
// server's own pages, so it states no number and is never asked for one. The session token its
// cookie carries is signed like every other, with the server's number.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import jwt from "jsonwebtoken";
import type { NextAuthOptions } from "next-auth";
import { forceServerDataShapeForTests } from "./dataShape";
import { readSessionToken } from "./sessionToken";

const SECRET = "made-up-nextauth-secret-for-the-data-shape-test";

// Other test files replace "@/lib/auth" for the whole run (bun's mock.module). The real module
// is loaded under another specifier, which the mock doesn't replace (as
// lib/authDemoProvider.test.ts does).
let authOptions: NextAuthOptions;
beforeAll(async () => {
  const real = await import(`${new URL("./auth.ts", import.meta.url).pathname}?real`);
  ({ authOptions } = real as typeof import("@/lib/auth"));
});
// These tests were written while the code's own data shape number was 1, and show the check
// with a server at 1 and at 2. The cutover raised the code's number to 2, so every test here
// starts with a server at 1 stood in; the tests of a server at 2 stand that in themselves.
beforeEach(async () => (await import("./dataShape")).forceServerDataShapeForTests(1));

afterEach(() => forceServerDataShapeForTests(null));

/** The cookie's contents right after a sign-in: what the jwt callback makes of the account. */
async function signedIn(): Promise<Record<string, unknown>> {
  const before = process.env.NEXTAUTH_SECRET;
  process.env.NEXTAUTH_SECRET = SECRET;
  try {
    const user = {
      id: "44444444-4444-4444-8444-444444444444",
      email: "rana@example.test",
      firstName: "Rana",
      lastName: "Test",
      isAdmin: false,
      tokenVersion: 4,
      webSessionVersion: 2,
    };
    const token = await authOptions.callbacks!.jwt!({ token: {}, user } as never);
    return token as Record<string, unknown>;
  } finally {
    if (before === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = before;
  }
}

describe("the web's own sign-in and the data shape number", () => {
  test("the session token in the cookie carries the server's number: 1 today", async () => {
    const cookie = await signedIn();
    const claims = jwt.decode(cookie.accessToken as string) as Record<string, unknown>;
    expect(claims.ds).toBe(1);
    expect(claims.tv).toBe(4);
    expect(readSessionToken(cookie.accessToken as string, { secret: SECRET })?.id).toBe(cookie.id as string);
  });

  test("with the server at 2 a browser signs in as before, and its token is one the server accepts", async () => {
    const atOne = await signedIn();
    forceServerDataShapeForTests(2);
    const cookie = await signedIn();
    expect((jwt.decode(cookie.accessToken as string) as Record<string, unknown>).ds).toBe(2);
    expect(readSessionToken(cookie.accessToken as string, { secret: SECRET })?.id).toBe(cookie.id as string);
    // The token of a cookie from before is refused where a route reads the token alone.
    expect(readSessionToken(atOne.accessToken as string, { secret: SECRET })).toBeNull();
  });

  test("the sign-in pages' providers read no number and never answer 'too old'", () => {
    const source = readFileSync(join(import.meta.dir, "auth.ts"), "utf8");
    for (const word of ["dataShape", "appIsTooOld", "APP_TOO_OLD", "serverDataShape"]) {
      expect(`${word}: ${source.includes(word)}`).toBe(`${word}: false`);
    }
    for (const provider of authOptions.providers) {
      const fields = Object.keys((provider as { options?: { credentials?: object } }).options?.credentials ?? {});
      expect(fields).not.toContain("dataShape");
    }
  });
});
