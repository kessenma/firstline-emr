// apps/web/lib/sessions/adoption.test.ts
// Which tokens without a session id are a phone's from before sessions (Q31),
// and the session id such a token names. No database.
import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import jwt from "jsonwebtoken";
import { CLINICIAN } from "@firstline/shared/user";
import { readSessionToken, signSessionToken } from "@/lib/sessionToken";
import { isStaffSessionId } from "./rules";
import { PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE, adoptedSessionId, preSessionsPhoneToken } from "./adoption";

const SECRET = "made-up-secret-for-adoption";
const RANA = "44444444-4444-4444-8444-444444444444";
const CUTOFF = PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.getTime();
const HOUR = 3600 * 1000;

afterEach(() => setSystemTime());

/** A token signed at `at`, as the server signed it then. */
function signedAt(at: number, user: Parameters<typeof signSessionToken>[0]): string {
  setSystemTime(new Date(at));
  return signSessionToken(user, 0, SECRET);
}

/** Tokens are read a day after the cutoff (the clock stays there for the rest of the test). */
const readLater = () => setSystemTime(new Date(CUTOFF + 24 * HOUR));

const phone = { id: RANA, email: "rana@example.test", accountType: CLINICIAN, isAdmin: false, firstName: "Rana", lastName: "Test" };
const browser = { id: RANA, email: "rana@example.test", isAdmin: false };
const claimsOf = (token: string) => jwt.decode(token) as Record<string, unknown>;

describe("the cutoff", () => {
  test("after the sessions migration's journal time, on the day it went live", () => {
    expect(PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.getTime()).toBeGreaterThan(1798401068719);
    expect(PHONE_TOKENS_ADOPTED_IF_ISSUED_BEFORE.toISOString().slice(0, 10)).toBe("2026-12-27");
  });
});

describe("the session id of an adopted token", () => {
  test("is a UUID made from the token: the same token, the same id; another token, another id", () => {
    const a = signedAt(CUTOFF - HOUR, phone);
    const b = signedAt(CUTOFF - 2 * HOUR, phone);
    expect(isStaffSessionId(adoptedSessionId(a))).toBe(true);
    expect(adoptedSessionId(a)).toBe(adoptedSessionId(a));
    expect(adoptedSessionId(a)).not.toBe(adoptedSessionId(b));
    // Version 8 (a made-up kind), never the version 4 of a sign-in's random id.
    expect(adoptedSessionId(a)[14]).toBe("8");
    expect("89ab").toContain(adoptedSessionId(a)[19]);
  });
});

describe("which tokens are adopted", () => {
  test("a phone's token issued before the cutoff, naming no session: its sign-in and end times", () => {
    const token = signedAt(CUTOFF - HOUR, phone);
    const claims = claimsOf(token);
    expect(preSessionsPhoneToken(token, claims)).toEqual({
      sessionId: adoptedSessionId(token),
      adoption: {
        createdAt: new Date((claims.iat as number) * 1000),
        expiresAt: new Date((claims.exp as number) * 1000),
      },
    });
  });

  test("a phone token from a password change (no account type stored) still counts as a phone's", () => {
    const token = signedAt(CUTOFF - HOUR, { id: RANA, email: "rana@example.test", firstName: "Rana" });
    expect(preSessionsPhoneToken(token, claimsOf(token))).not.toBeNull();
  });

  test("a phone's token issued at or after the cutoff is not", () => {
    for (const at of [CUTOFF, CUTOFF + HOUR]) {
      const token = signedAt(at, phone);
      expect(preSessionsPhoneToken(token, claimsOf(token))).toBeNull();
    }
  });

  test("the browser's API token (id, email and admin flag only) is not, however old", () => {
    const token = signedAt(CUTOFF - 5 * 24 * HOUR, browser);
    expect(preSessionsPhoneToken(token, claimsOf(token))).toBeNull();
  });

  test("a token that names a session, or names junk as one, is not", () => {
    const named = signedAt(CUTOFF - HOUR, { ...phone, sessionId: crypto.randomUUID() });
    expect(preSessionsPhoneToken(named, claimsOf(named))).toBeNull();
    const claims = { ...claimsOf(signedAt(CUTOFF - HOUR, phone)), sid: "not-a-session" };
    expect(preSessionsPhoneToken("x", claims)).toBeNull();
  });

  test("claims without times are not", () => {
    const claims = claimsOf(signedAt(CUTOFF - HOUR, phone));
    expect(preSessionsPhoneToken("x", { ...claims, iat: undefined })).toBeNull();
    expect(preSessionsPhoneToken("x", { ...claims, exp: "soon" })).toBeNull();
  });
});

describe("reading a token", () => {
  test("an adopted phone token reads with its session id and the row to write", () => {
    const token = signedAt(CUTOFF - HOUR, phone);
    readLater();
    const claims = readSessionToken(token, { secret: SECRET });
    expect(claims?.sessionId).toBe(adoptedSessionId(token));
    expect(claims?.adoption?.expiresAt.getTime()).toBe((claimsOf(token).exp as number) * 1000);
  });

  test("a token with its own session id reads as before, with nothing to adopt", () => {
    const sid = crypto.randomUUID();
    const token = signedAt(CUTOFF - HOUR, { ...phone, sessionId: sid });
    readLater();
    const claims = readSessionToken(token, { secret: SECRET });
    expect(claims?.sessionId).toBe(sid);
    expect(claims?.adoption).toBeUndefined();
  });

  test("other tokens without a session id read with none", () => {
    const tokens = [signedAt(CUTOFF - HOUR, browser), signedAt(CUTOFF + HOUR, phone)];
    readLater();
    for (const token of tokens) {
      const claims = readSessionToken(token, { secret: SECRET });
      expect(claims?.id).toBe(RANA);
      expect(claims?.sessionId).toBeUndefined();
      expect(claims?.adoption).toBeUndefined();
    }
  });
});
