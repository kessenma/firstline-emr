import { describe, expect, test } from "bun:test";
import {
  TEST_ACCOUNT_LIMITS,
  TEST_ACCOUNT_SETS,
  isTestAccountEmail,
  isTestAccountLabel,
  parseTtl,
  ttlProblem,
} from "./rules";

describe("test accounts: shared rules", () => {
  test("an e-mail is a test account's by its domain only", () => {
    expect(isTestAccountEmail("run1.clinician1@testaccount.invalid")).toBe(true);
    expect(isTestAccountEmail(" Run1.Admin1@TESTACCOUNT.invalid ")).toBe(true);
    expect(isTestAccountEmail("someone@example.org")).toBe(false);
    expect(isTestAccountEmail("testaccount.invalid@example.org")).toBe(false);
    expect(isTestAccountEmail("x@nottestaccount.invalid")).toBe(false);
    expect(isTestAccountEmail(null)).toBe(false);
    expect(isTestAccountEmail(undefined)).toBe(false);
  });

  test("labels: lower-case letters, digits and dashes, 24 at most", () => {
    for (const ok of ["a", "sync-rig", "run-42", "9lives", "a".repeat(24)]) expect(isTestAccountLabel(ok)).toBe(true);
    for (const bad of ["", "-a", "Sync", "a b", "a_b", "a.b", "a/b", "a".repeat(25), 7, null]) {
      expect(isTestAccountLabel(bad)).toBe(false);
    }
  });

  test("a time to live is a number with a unit", () => {
    expect(parseTtl("90s")).toBe(90);
    expect(parseTtl("15m")).toBe(900);
    expect(parseTtl("2h")).toBe(7200);
    expect(parseTtl(" 3D ")).toBe(259200);
    for (const bad of ["", "2", "h", "2 hours", "-1h", "1.5h", "2w"]) expect(parseTtl(bad)).toBeNull();
  });

  test("the time to live has a floor and a ceiling", () => {
    expect(ttlProblem(TEST_ACCOUNT_LIMITS.ttlDefaultSeconds)).toBeNull();
    expect(ttlProblem(TEST_ACCOUNT_LIMITS.ttlMinSeconds)).toBeNull();
    expect(ttlProblem(TEST_ACCOUNT_LIMITS.ttlMaxSeconds)).toBeNull();
    expect(ttlProblem(TEST_ACCOUNT_LIMITS.ttlMinSeconds - 1)).toContain("at least");
    expect(ttlProblem(TEST_ACCOUNT_LIMITS.ttlMaxSeconds + 1)).toContain("7 days");
    expect(ttlProblem(1.5)).toContain("whole number");
    expect(ttlProblem("3600")).toContain("whole number");
  });

  test("the ready-made sets fit the limits and never make a pending admin", () => {
    for (const [name, set] of Object.entries(TEST_ACCOUNT_SETS)) {
      expect(isTestAccountLabel(name)).toBe(true);
      expect(set.accounts.length).toBeGreaterThan(0);
      expect(set.accounts.length).toBeLessThanOrEqual(TEST_ACCOUNT_LIMITS.perSet);
      for (const a of set.accounts) expect(a.admin && a.state === "pending").toBeFalsy();
    }
    const rig = TEST_ACCOUNT_SETS["sync-rig"];
    expect(rig.patients).toBe(true);
    expect(rig.accounts.filter((a) => a.admin).length).toBe(1);
    expect(rig.accounts.filter((a) => a.state === "pending").length).toBe(1);
    expect(new Set(rig.accounts.filter((a) => a.kind === "clinician").map((a) => a.specialtySlot)).size).toBe(2);
  });
});
