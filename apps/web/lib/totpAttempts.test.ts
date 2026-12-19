import { beforeEach, describe, expect, test } from "bun:test";
import {
  TOTP_FAILURE_WINDOW_MS,
  TOTP_MAX_FAILURES,
  _resetTotpFailures,
  clearTotpFailures,
  recordTotpFailure,
  totpAttemptsBlocked,
} from "./totpAttempts";

beforeEach(() => _resetTotpFailures());

describe("wrong authenticator codes per account", () => {
  test(`blocks after ${TOTP_MAX_FAILURES} wrong codes`, () => {
    const t = 1_000_000;
    for (let i = 0; i < TOTP_MAX_FAILURES; i++) {
      expect(totpAttemptsBlocked("u-1", t)).toBe(false);
      recordTotpFailure("u-1", t);
    }
    expect(totpAttemptsBlocked("u-1", t)).toBe(true);
    // Other accounts are not affected.
    expect(totpAttemptsBlocked("u-2", t)).toBe(false);
  });

  test("the block ends after the window", () => {
    const t = 1_000_000;
    for (let i = 0; i < TOTP_MAX_FAILURES; i++) recordTotpFailure("u-1", t);
    expect(totpAttemptsBlocked("u-1", t + TOTP_FAILURE_WINDOW_MS)).toBe(true);
    expect(totpAttemptsBlocked("u-1", t + TOTP_FAILURE_WINDOW_MS + 1)).toBe(false);
  });

  test("a right code clears the count", () => {
    for (let i = 0; i < TOTP_MAX_FAILURES - 1; i++) recordTotpFailure("u-1");
    clearTotpFailures("u-1");
    recordTotpFailure("u-1");
    expect(totpAttemptsBlocked("u-1")).toBe(false);
  });
});
