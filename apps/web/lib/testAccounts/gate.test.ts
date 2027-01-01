// apps/web/lib/testAccounts/gate.test.ts
import { describe, expect, test } from "bun:test";
import { originOf, testAccountsAllowed } from "./switch";
import { TEST_ACCOUNT_LIMITS } from "@firstline/shared/test-accounts";
import { isTestAccount, joinedTestAccount, syncTokenLifetime, testAccountEnded } from "./gate";

const HERE = "https://test.emr.example.org";

describe("the switch", () => {
  test("unset, empty or not an address: off", () => {
    expect(testAccountsAllowed({ NEXTAUTH_URL: HERE })).toBe(false);
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: "", NEXTAUTH_URL: HERE })).toBe(false);
    for (const value of ["true", "1", "yes", "on", "test.emr.example.org", "ftp://test.emr.example.org", "*"]) {
      expect(`${value}: ${testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: value, NEXTAUTH_URL: HERE })}`).toBe(`${value}: false`);
    }
  });

  test("on only when it names this server's own address", () => {
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE, NEXTAUTH_URL: HERE })).toBe(true);
    // Case, a trailing slash and a path make no difference: the origin is compared.
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: "HTTPS://Test.EMR.example.org/", NEXTAUTH_URL: `${HERE}/app` })).toBe(true);
    // A settings file copied to another server names the wrong address there.
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE, NEXTAUTH_URL: "https://emr.clinic.example" })).toBe(false);
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE, NEXTAUTH_URL: "http://test.emr.example.org" })).toBe(false);
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE, NEXTAUTH_URL: "https://test.emr.example.org:8443" })).toBe(false);
    // A server that does not know its own address: off.
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE })).toBe(false);
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE, NEXTAUTH_URL: "" })).toBe(false);
  });

  test("never on a demo server, whatever is set", () => {
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE, NEXTAUTH_URL: HERE, DEMO_MODE: "true" })).toBe(false);
    expect(testAccountsAllowed({ ALLOW_TEST_ACCOUNTS_ON: HERE, NEXTAUTH_URL: HERE, DEMO_MODE: "false" })).toBe(true);
  });

  test("originOf", () => {
    expect(originOf("http://localhost:3000/x?y")).toBe("http://localhost:3000");
    expect(originOf("  ")).toBe(null);
    expect(originOf(undefined)).toBe(null);
    expect(originOf("javascript:alert(1)")).toBe(null);
  });
});

describe("the gate", () => {
  const now = new Date("2026-01-01T12:00:00Z");
  const later = { expiresAt: new Date("2026-01-01T13:00:00Z") };
  const earlier = { expiresAt: new Date("2026-01-01T11:59:59Z") };
  const test1 = "run.admin1@testaccount.invalid";

  test("an ordinary account is never touched, switch on or off", () => {
    for (const on of [true, false]) {
      expect(testAccountEnded({ email: "amira@clinic.example", testAccount: null }, now, on)).toBe(false);
      expect(testAccountEnded({ email: "amira@clinic.example" }, now, on)).toBe(false);
      expect(testAccountEnded({}, now, on)).toBe(false);
      expect(testAccountEnded(null, now, on)).toBe(false);
      expect(testAccountEnded(undefined, now, on)).toBe(false);
    }
    expect(isTestAccount({ email: "amira@clinic.example", testAccount: null })).toBe(false);
  });

  test("a test account runs until its time is up, to the second", () => {
    expect(testAccountEnded({ email: test1, testAccount: later }, now, true)).toBe(false);
    expect(testAccountEnded({ email: test1, testAccount: earlier }, now, true)).toBe(true);
    expect(testAccountEnded({ email: test1, testAccount: { expiresAt: now } }, now, true)).toBe(true);
    expect(testAccountEnded({ email: test1, testAccount: { expiresAt: "2026-01-01T11:00:00Z" } }, now, true)).toBe(true);
  });

  test("switched off: every test account is ended, time left or not", () => {
    expect(testAccountEnded({ email: test1, testAccount: later }, now, false)).toBe(true);
    expect(testAccountEnded({ email: test1 }, now, false)).toBe(true);
  });

  test("a test e-mail without its row (restored from a backup) is ended", () => {
    expect(testAccountEnded({ email: test1, testAccount: null }, now, true)).toBe(true);
    expect(testAccountEnded({ email: ` ${test1.toUpperCase()} ` }, now, true)).toBe(true);
  });

  test("the row decides even when the e-mail was changed", () => {
    expect(isTestAccount({ email: "renamed@clinic.example", testAccount: later })).toBe(true);
    expect(testAccountEnded({ email: "renamed@clinic.example", testAccount: earlier }, now, true)).toBe(true);
    expect(testAccountEnded({ email: "renamed@clinic.example", testAccount: later }, now, false)).toBe(true);
  });

  test("a sync token lasts no longer than the account", () => {
    expect(syncTokenLifetime({ email: "amira@clinic.example" }, "24h", now)).toBe("24h");
    expect(syncTokenLifetime(null, "24h", now)).toBe("24h");
    expect(syncTokenLifetime({ testAccount: later }, "24h", now)).toBe(3600);
    expect(syncTokenLifetime({ testAccount: { expiresAt: new Date("2026-01-09T12:00:00Z") } }, "24h", now)).toBe(86400);
    expect(syncTokenLifetime({ testAccount: later }, 600, now)).toBe(600);
    // Already over (the caller refuses before signing): never zero or negative.
    expect(syncTokenLifetime({ testAccount: earlier }, "24h", now)).toBe(1);
  });

  test("a kept account has no end of its own, and still stops with the switch", () => {
    const kept = { expiresAt: null };
    expect(isTestAccount({ email: test1, testAccount: kept })).toBe(true);
    expect(testAccountEnded({ email: test1, testAccount: kept }, now, true)).toBe(false);
    expect(testAccountEnded({ email: test1, testAccount: kept }, new Date("2036-01-01T00:00:00Z"), true)).toBe(false);
    expect(testAccountEnded({ email: test1, testAccount: kept }, now, false)).toBe(true);
    expect(testAccountEnded({ email: "renamed@clinic.example", testAccount: kept }, now, false)).toBe(true);
  });

  test("a kept account's sync token is short, so a new password ends it within the hour", () => {
    const kept = { testAccount: { expiresAt: null } };
    expect(syncTokenLifetime(kept, "24h", now)).toBe(TEST_ACCOUNT_LIMITS.keptSyncTokenSeconds);
    expect(syncTokenLifetime(kept, 600, now)).toBe(600);
    expect(syncTokenLifetime(kept, "not a time", now)).toBe(TEST_ACCOUNT_LIMITS.keptSyncTokenSeconds);
  });

  test("a row read through a join: present with an empty end is a kept account, not a missing row", () => {
    expect(joinedTestAccount(null, null)).toBe(null);
    expect(joinedTestAccount(undefined, undefined)).toBe(null);
    expect(joinedTestAccount("u1", null)).toEqual({ expiresAt: null });
    expect(joinedTestAccount("u1", later.expiresAt)).toEqual(later);
    // The two together: a kept test admin's key keeps working, an account without its row does not.
    expect(testAccountEnded({ email: test1, testAccount: joinedTestAccount("u1", null) }, now, true)).toBe(false);
    expect(testAccountEnded({ email: test1, testAccount: joinedTestAccount(null, null) }, now, true)).toBe(true);
  });
});
