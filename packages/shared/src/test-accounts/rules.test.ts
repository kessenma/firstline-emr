import { describe, expect, test } from "bun:test";
import {
  KEPT_ADMIN_REASON,
  TEST_ACCOUNTS_LOG,
  TEST_ACCOUNTS_ON_NOTICE,
  TEST_ACCOUNT_LIMITS,
  TEST_ACCOUNT_SETS,
  isStaleSet,
  isTestAccountEmail,
  isTestAccountLabel,
  madeByText,
  parseAge,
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

  test("who made a set, in words: the admin's name and the key's name, never more", () => {
    expect(madeByText({ createdBy: "Amira Haddad", createdByKey: "rig" })).toBe("Amira Haddad (key rig)");
    expect(madeByText({ createdBy: "Amira Haddad", createdByKey: null })).toBe("Amira Haddad");
    expect(madeByText({ createdBy: null, createdByKey: null })).toBe("someone who is gone");
    expect(madeByText({ createdBy: " ", createdByKey: "ci" })).toBe("someone who is gone (key ci)");
  });

  test("stale: a kept or expired set nobody used for the given time; a running set never is", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const days = (n: number) => new Date(now.getTime() - n * 86400_000).toISOString();
    const set = (over: Partial<Parameters<typeof isStaleSet>[0]>) => ({ kept: false, expired: false, lastUsedAt: null, createdAt: days(30), ...over });
    // Kept, last used 15 days ago: stale at the default of 14 days, not at 20.
    expect(isStaleSet(set({ kept: true, lastUsedAt: days(15) }), now)).toBe(true);
    expect(isStaleSet(set({ kept: true, lastUsedAt: days(15) }), now, 20 * 86400)).toBe(false);
    expect(isStaleSet(set({ kept: true, lastUsedAt: days(13) }), now)).toBe(false);
    // Never used: counted from when it was made.
    expect(isStaleSet(set({ kept: true, createdAt: days(15) }), now)).toBe(true);
    expect(isStaleSet(set({ kept: true, createdAt: days(2) }), now)).toBe(false);
    // Expired and left lying: stale. Still running: never, however long ago it was used.
    expect(isStaleSet(set({ expired: true, lastUsedAt: days(40) }), now)).toBe(true);
    expect(isStaleSet(set({ lastUsedAt: days(40) }), now)).toBe(false);
    expect(TEST_ACCOUNT_LIMITS.staleDays).toBe(14);
  });

  test("an age for --stale is a number and a unit, and more than nothing", () => {
    expect(parseAge("14d")).toBe(14 * 86400);
    expect(parseAge("36h")).toBe(36 * 3600);
    expect(parseAge("0d")).toBe(null);
    expect(parseAge("two weeks")).toBe(null);
  });

  test("kept accounts: few, and their own words", () => {
    expect(TEST_ACCOUNT_LIMITS.keptPerServer).toBe(20);
    expect(TEST_ACCOUNT_LIMITS.keptPerServer).toBeLessThan(TEST_ACCOUNT_LIMITS.perServer);
    expect(TEST_ACCOUNT_LIMITS.keptSyncTokenSeconds).toBeLessThanOrEqual(3600);
    expect(KEPT_ADMIN_REASON.split(". ").length).toBe(1);
    expect(TEST_ACCOUNTS_ON_NOTICE).toBe("Test accounts are switched on for this server. Do not keep real patient records here.");
  });

  test("every log action fits the log's column (32 characters)", () => {
    for (const action of Object.values(TEST_ACCOUNTS_LOG)) expect(action.length).toBeLessThanOrEqual(32);
    expect(new Set(Object.values(TEST_ACCOUNTS_LOG)).size).toBe(Object.values(TEST_ACCOUNTS_LOG).length);
  });
});
