import { describe, expect, test } from "bun:test";
import { SESSION_END_CODES, sessionEndReasonFromCode } from "./sessionEnd";

describe("session end codes", () => {
  test("every code maps back to its reason", () => {
    for (const [reason, code] of Object.entries(SESSION_END_CODES)) {
      expect(sessionEndReasonFromCode(code)).toBe(reason as keyof typeof SESSION_END_CODES);
    }
  });

  test("codes are distinct", () => {
    const codes = Object.values(SESSION_END_CODES);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test("anything else is no reason", () => {
    expect(sessionEndReasonFromCode(undefined)).toBeNull();
    expect(sessionEndReasonFromCode("Unauthorized")).toBeNull();
    expect(sessionEndReasonFromCode("expired")).toBeNull();
    expect(sessionEndReasonFromCode(401)).toBeNull();
  });
});
