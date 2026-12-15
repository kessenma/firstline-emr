// Re-issuing the NextAuth session cookie: chunked values are read back in
// order, and a renewal that needs fewer chunks removes the ones left over.
import { describe, expect, test } from "bun:test";
import { decode, encode } from "next-auth/jwt";
import {
  chunkSessionCookie,
  renewedSessionCookies,
  SESSION_COOKIE,
  SECURE_SESSION_COOKIE,
  SESSION_COOKIE_CHUNK,
  sessionCookieParts,
} from "./webSessionCookie";

const secret = "test-nextauth-secret-for-cookie-renewal-0123";

describe("session cookie parts", () => {
  test("a short value is one cookie", () => {
    expect(chunkSessionCookie(SESSION_COOKIE, "abc")).toEqual([{ name: SESSION_COOKIE, value: "abc" }]);
  });

  test("a long value is split and joined back in order", () => {
    const value = "x".repeat(SESSION_COOKIE_CHUNK * 2) + "tail";
    const chunks = chunkSessionCookie(SESSION_COOKIE, value);
    expect(chunks.map((c) => c.name)).toEqual([`${SESSION_COOKIE}.0`, `${SESSION_COOKIE}.1`, `${SESSION_COOKIE}.2`]);
    const parts = sessionCookieParts([...chunks].reverse())!;
    expect(parts.value).toBe(value);
    expect(parts.secure).toBe(false);
  });

  test("the secure cookie name is kept", () => {
    const parts = sessionCookieParts([{ name: SECURE_SESSION_COOKIE, value: "v" }, { name: "other", value: "o" }])!;
    expect(parts.name).toBe(SECURE_SESSION_COOKIE);
    expect(parts.secure).toBe(true);
    expect(sessionCookieParts([{ name: "other", value: "o" }])).toBeNull();
  });

  test("renewing a chunked session as one cookie removes the old chunks", async () => {
    const current = {
      name: SESSION_COOKIE,
      secure: false,
      names: [`${SESSION_COOKIE}.0`, `${SESSION_COOKIE}.1`],
      value: "old",
    };
    const writes = await renewedSessionCookies(current, { sub: "u1", id: "u1", wv: 2 }, secret);
    expect(writes.filter((w) => w.maxAge === 0).map((w) => w.name)).toEqual(current.names);
    const fresh = writes.filter((w) => w.maxAge > 0);
    expect(fresh.map((w) => w.name)).toEqual([SESSION_COOKIE]);
    const token = await decode({ token: fresh[0].value, secret });
    expect(token?.wv).toBe(2);
  });

  test("an encoded token round-trips through parts", async () => {
    const value = await encode({ token: { sub: "u2", wv: 5 }, secret });
    const parts = sessionCookieParts(chunkSessionCookie(SESSION_COOKIE, value))!;
    expect((await decode({ token: parts.value, secret }))?.wv).toBe(5);
  });
});
