import { describe, expect, test } from "bun:test";
import { verificationCodeMatches } from "./verificationCodeLimit";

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
