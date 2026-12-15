import { describe, expect, test } from "bun:test";
import { demoBlockedBody, isDemoBlocked, isDemoProfile, DEMO_NOTICE } from "./types";

describe("demo contract", () => {
  test("the blocked answer is recognised", () => {
    expect(isDemoBlocked(403, demoBlockedBody())).toBe(true);
  });

  test("an ordinary 403 is not a demo block", () => {
    expect(isDemoBlocked(403, { error: "Forbidden" })).toBe(false);
    expect(isDemoBlocked(403, null)).toBe(false);
    expect(isDemoBlocked(403, "Not available in the demo")).toBe(false);
  });

  test("the same body with another status is not a demo block", () => {
    expect(isDemoBlocked(401, demoBlockedBody())).toBe(false);
    expect(isDemoBlocked(200, demoBlockedBody())).toBe(false);
  });

  test("a profile without the field is not a demo (older servers)", () => {
    expect(isDemoProfile({})).toBe(false);
    expect(isDemoProfile({ demo: null })).toBe(false);
    expect(isDemoProfile(null)).toBe(false);
    expect(isDemoProfile(undefined)).toBe(false);
  });

  test("a profile with the field is a demo", () => {
    expect(isDemoProfile({ demo: { roles: ["admin"], notice: DEMO_NOTICE } })).toBe(true);
  });
});
