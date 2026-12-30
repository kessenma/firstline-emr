import { describe, expect, test } from "bun:test";
import {
  SESSION_END_CODES,
  STAFF_SESSION_END_CODES,
  isSessionEndCode,
  sessionEndCode,
  sessionEndReasonFromCode,
} from "./sessionEnd";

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

describe("staff session end codes (sessions plan D12)", () => {
  test("one code per end reason a session row can hold", () => {
    expect(STAFF_SESSION_END_CODES).toEqual({
      signed_out: "SIGNED_OUT",
      ended_by_you: "ENDED_BY_YOU",
      ended_by_admin: "ENDED_BY_ADMIN",
      idle: "SIGNED_OUT_IDLE",
      max_age: "SESSION_MAX_AGE",
    });
  });

  test("no code is shared with the table the phone keeps messages for", () => {
    const all = [...Object.values(SESSION_END_CODES), ...Object.values(STAFF_SESSION_END_CODES)];
    expect(new Set(all).size).toBe(all.length);
  });

  test("a phone reads them as no stated reason, so it signs out with its plain words", () => {
    for (const code of Object.values(STAFF_SESSION_END_CODES)) {
      expect(sessionEndReasonFromCode(code)).toBeNull();
    }
  });

  test("sessionEndCode gives the code of a reason from either table", () => {
    expect(sessionEndCode("expired")).toBe("SESSION_EXPIRED");
    expect(sessionEndCode("signed_out_elsewhere")).toBe("SIGNED_OUT_ELSEWHERE");
    expect(sessionEndCode("signed_out")).toBe("SIGNED_OUT");
    expect(sessionEndCode("ended_by_admin")).toBe("ENDED_BY_ADMIN");
  });

  test("isSessionEndCode takes the codes of both tables and nothing else", () => {
    for (const code of [...Object.values(SESSION_END_CODES), ...Object.values(STAFF_SESSION_END_CODES)]) {
      expect(isSessionEndCode(code)).toBe(true);
    }
    for (const junk of [undefined, null, 1, "", "signed_out", "toString", "SIGNED_OUT "]) {
      expect(isSessionEndCode(junk)).toBe(false);
    }
  });
});
