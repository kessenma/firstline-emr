import { afterEach, describe, expect, test } from "bun:test";
import {
  VERIFICATION_CODE_MAX_WRONG,
  VERIFICATION_CODE_WAIT_MINUTES,
  _resetWrongCodes,
  clearWrongCodes,
  recordWrongCode,
  tooManyWrongCodes,
  verificationCodeKey,
  verificationCodeMatches,
} from "./verificationCodeLimit";

afterEach(() => _resetWrongCodes());

const MINUTE = 60 * 1000;
const start = Date.UTC(2026, 0, 5, 9, 0, 0);
const account = verificationCodeKey("new.nurse@example.test");

describe("verification code tries", () => {
  test("the limit is five wrong codes, then a fifteen minute wait", () => {
    expect(VERIFICATION_CODE_MAX_WRONG).toBe(5);
    expect(VERIFICATION_CODE_WAIT_MINUTES).toBe(15);
  });

  test("an account may get the code wrong a few times", () => {
    for (let i = 0; i < VERIFICATION_CODE_MAX_WRONG - 1; i++) recordWrongCode(account, start);
    expect(tooManyWrongCodes(account, start)).toBe(false);
  });

  test("after the last allowed wrong code the account waits", () => {
    for (let i = 0; i < VERIFICATION_CODE_MAX_WRONG; i++) recordWrongCode(account, start + i);
    expect(tooManyWrongCodes(account, start + MINUTE)).toBe(true);
    expect(tooManyWrongCodes(account, start + 14 * MINUTE)).toBe(true);
  });

  test("the wait ends after fifteen minutes and counting starts again", () => {
    for (let i = 0; i < VERIFICATION_CODE_MAX_WRONG; i++) recordWrongCode(account, start);
    const later = start + VERIFICATION_CODE_WAIT_MINUTES * MINUTE + 1;
    expect(tooManyWrongCodes(account, later)).toBe(false);
    recordWrongCode(account, later);
    expect(tooManyWrongCodes(account, later)).toBe(false);
  });

  test("one account's wrong codes do not count for another", () => {
    for (let i = 0; i < VERIFICATION_CODE_MAX_WRONG; i++) recordWrongCode(account, start);
    expect(tooManyWrongCodes(verificationCodeKey("other.doctor@example.test"), start)).toBe(false);
  });

  test("the same email counts as one account however it is typed", () => {
    for (let i = 0; i < VERIFICATION_CODE_MAX_WRONG; i++) {
      recordWrongCode(verificationCodeKey(i % 2 ? " New.Nurse@Example.test " : "NEW.NURSE@EXAMPLE.TEST"), start);
    }
    expect(tooManyWrongCodes(account, start)).toBe(true);
  });

  test("the right code clears the count", () => {
    for (let i = 0; i < VERIFICATION_CODE_MAX_WRONG - 1; i++) recordWrongCode(account, start);
    clearWrongCodes(account);
    recordWrongCode(account, start);
    expect(tooManyWrongCodes(account, start)).toBe(false);
  });
});

describe("verification code comparison", () => {
  test("only the stored code matches", () => {
    expect(verificationCodeMatches("A1B2C3", "A1B2C3")).toBe(true);
    expect(verificationCodeMatches("A1B2C3", "A1B2C4")).toBe(false);
    expect(verificationCodeMatches("A1B2C3", "a1b2c3")).toBe(false);
    expect(verificationCodeMatches("A1B2C3", "A1B2C")).toBe(false);
    expect(verificationCodeMatches("A1B2C3", "A1B2C3 ")).toBe(false);
  });

  test("an account without a stored code matches nothing", () => {
    expect(verificationCodeMatches(null, "")).toBe(false);
    expect(verificationCodeMatches(null, "null")).toBe(false);
    expect(verificationCodeMatches(undefined, "undefined")).toBe(false);
    expect(verificationCodeMatches("", "")).toBe(false);
  });

  test("anything that is not text matches nothing", () => {
    expect(verificationCodeMatches("123456", 123456)).toBe(false);
    expect(verificationCodeMatches("A1B2C3", ["A1B2C3"])).toBe(false);
    expect(verificationCodeMatches("A1B2C3", undefined)).toBe(false);
  });
});
