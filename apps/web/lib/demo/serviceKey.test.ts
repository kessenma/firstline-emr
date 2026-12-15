// apps/web/lib/demo/serviceKey.test.ts
//
// The key check in front of POST /api/demo/reset.
import { describe, expect, test } from "bun:test";
import { bearerToken, serviceKeyMatches } from "./serviceKey";

const KEY = "a-made-up-service-key";

describe("serviceKeyMatches", () => {
  test("the right key, as a Bearer token", () => {
    expect(serviceKeyMatches(`Bearer ${KEY}`, KEY)).toBe(true);
    expect(serviceKeyMatches(`bearer   ${KEY}  `, KEY)).toBe(true);
  });

  test("no header, a wrong key, or the key without Bearer", () => {
    expect(serviceKeyMatches(null, KEY)).toBe(false);
    expect(serviceKeyMatches(undefined, KEY)).toBe(false);
    expect(serviceKeyMatches("", KEY)).toBe(false);
    expect(serviceKeyMatches("Bearer something-else", KEY)).toBe(false);
    expect(serviceKeyMatches(`Bearer ${KEY}x`, KEY)).toBe(false);
    expect(serviceKeyMatches(`Bearer ${KEY.slice(0, -1)}`, KEY)).toBe(false);
    expect(serviceKeyMatches(KEY, KEY)).toBe(false);
    expect(serviceKeyMatches(`Basic ${KEY}`, KEY)).toBe(false);
  });

  test("no key configured means closed, never open", () => {
    expect(serviceKeyMatches("Bearer ", "")).toBe(false);
    expect(serviceKeyMatches("Bearer anything", "")).toBe(false);
    expect(serviceKeyMatches("Bearer anything", "   ")).toBe(false);
    expect(serviceKeyMatches("Bearer undefined", undefined)).toBe(false);
    expect(serviceKeyMatches(null, undefined)).toBe(false);
  });

  test("reads the server's key when none is passed", () => {
    const before = process.env.FIRSTLINE_SERVICE_KEY;
    try {
      process.env.FIRSTLINE_SERVICE_KEY = KEY;
      expect(serviceKeyMatches(`Bearer ${KEY}`)).toBe(true);
      process.env.FIRSTLINE_SERVICE_KEY = "";
      expect(serviceKeyMatches(`Bearer ${KEY}`)).toBe(false);
    } finally {
      if (before === undefined) delete process.env.FIRSTLINE_SERVICE_KEY;
      else process.env.FIRSTLINE_SERVICE_KEY = before;
    }
  });
});

describe("bearerToken", () => {
  test("takes the token out of the header", () => {
    expect(bearerToken("Bearer abc")).toBe("abc");
    expect(bearerToken("abc")).toBeNull();
    expect(bearerToken("Bearer ")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});
