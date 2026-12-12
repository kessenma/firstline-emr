import { afterEach, describe, expect, test } from "bun:test";
import {
  _resetSetupCodeFailures,
  checkSetupCode,
  setupCodeMatches,
  setupCodeRequired,
} from "./setupCode";

const original = process.env.FIRSTLINE_SETUP_CODE;
afterEach(() => {
  process.env.FIRSTLINE_SETUP_CODE = original;
  _resetSetupCodeFailures();
});

const req = (ip = "203.0.113.5") => new Request("http://x/", { headers: { "x-forwarded-for": ip } });

describe("setup code", () => {
  test("not configured: everything passes, as before", () => {
    delete process.env.FIRSTLINE_SETUP_CODE;
    expect(setupCodeRequired()).toBe(false);
    expect(setupCodeMatches(undefined)).toBe(true);
    expect(checkSetupCode(req(), undefined).ok).toBe(true);
  });

  test("configured: needs the right code, ignoring spaces and dashes", () => {
    process.env.FIRSTLINE_SETUP_CODE = "ABCD1234EFGH";
    expect(setupCodeMatches("ABCD1234EFGH")).toBe(true);
    expect(setupCodeMatches(" ABCD-1234-EFGH ")).toBe(true);
    expect(setupCodeMatches("abcd1234efgh")).toBe(false);
    expect(setupCodeMatches("")).toBe(false);
    expect(setupCodeMatches(42)).toBe(false);
  });

  test("ten wrong codes lock that client out", () => {
    process.env.FIRSTLINE_SETUP_CODE = "ABCD1234EFGH";
    for (let i = 0; i < 10; i++) expect(checkSetupCode(req(), "wrong")).toMatchObject({ ok: false, status: 403 });
    expect(checkSetupCode(req(), "ABCD1234EFGH")).toMatchObject({ ok: false, status: 429 });
    expect(checkSetupCode(req("198.51.100.7"), "ABCD1234EFGH").ok).toBe(true);
  });
});
