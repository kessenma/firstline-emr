// apps/web/lib/testAccounts/recipe.test.ts
import { describe, expect, test } from "bun:test";
import { KEPT_ADMIN_REASON, TEST_ACCOUNT_LIMITS, TEST_ACCOUNT_SETS, isTestAccountEmail, isTestAccountLabel } from "@firstline/shared/test-accounts";
import { generateLabel, generatePassword, nameAccounts, planFromRequest } from "./recipe";

const one = [{ kind: "triage" }];
const refused = (body: unknown) => {
  const result = planFromRequest(body);
  return result.ok ? "accepted" : result.error;
};

describe("what a create request may ask for", () => {
  test("the ready-made sets pass", () => {
    for (const [name, set] of Object.entries(TEST_ACCOUNT_SETS)) {
      const result = planFromRequest({ label: "run-1", accounts: set.accounts, patients: set.patients });
      expect(`${name}: ${result.ok}`).toBe(`${name}: true`);
    }
  });

  test("defaults: approved, no admin, the default time to live, a clinician's first specialty", () => {
    const result = planFromRequest({ accounts: [{ kind: "clinician" }, { kind: "triage" }] });
    if (!result.ok) throw new Error(result.error);
    expect(result.plan.label).toBe(null);
    expect(result.plan.ttlSeconds).toBe(TEST_ACCOUNT_LIMITS.ttlDefaultSeconds);
    expect(result.plan.patients).toBe(false);
    expect(result.plan.accounts[0]).toMatchObject({ state: "approved", admin: false, specialtySlot: 1, specialties: [] });
    expect(result.plan.accounts[1]).toMatchObject({ state: "approved", admin: false, specialtySlot: null });
  });

  test("refusals: the body's shape", () => {
    for (const body of [null, "x", 7, [], undefined]) expect(refused(body)).toBe("Send a JSON object.");
    expect(refused({ accounts: one, password: "x" })).toBe("Unknown field: password.");
    expect(refused({ accounts: one, expiresAt: "2099-01-01" })).toBe("Unknown field: expiresAt.");
    expect(refused({})).toBe("Ask for at least one account.");
    expect(refused({ accounts: [] })).toBe("Ask for at least one account.");
    expect(refused({ accounts: "many" })).toBe("Ask for at least one account.");
    expect(refused({ accounts: one, patients: "yes" })).toBe("patients is true or false.");
  });

  test("a kept set: no time to live, and an admin only when asked for by name", () => {
    const kept = planFromRequest({ accounts: [{ kind: "clinician" }], keep: true });
    if (!kept.ok) throw new Error(kept.error);
    expect(kept.plan.keep).toBe(true);
    expect(planFromRequest({ accounts: one }).ok && (planFromRequest({ accounts: one }) as { plan: { keep: boolean } }).plan.keep).toBe(false);
    expect(refused({ accounts: one, keep: "yes" })).toBe("keep is true or false.");
    expect(refused({ accounts: one, keep: true, ttlSeconds: 3600 })).toBe("A kept set has no time to live: send keep or ttlSeconds, not both.");
    // An admin in a kept set is refused with the reason, until the request says keepAdmin.
    const withAdmin = { accounts: [{ kind: "triage", admin: true }, { kind: "clinician" }], keep: true };
    expect(refused(withAdmin)).toBe(`${KEPT_ADMIN_REASON} Add --keep-admin to make one.`);
    expect(refused({ ...withAdmin, keepAdmin: true })).toBe("accepted");
    // keepAdmin alone means nothing, and is refused rather than ignored.
    expect(refused({ accounts: one, keepAdmin: true })).toBe("keepAdmin goes with keep and an admin account.");
    expect(refused({ accounts: one, keep: true, keepAdmin: true })).toBe("keepAdmin goes with keep and an admin account.");
    expect(refused({ accounts: one, keepAdmin: "yes" })).toBe("keepAdmin is true or false.");
    // A set that ends by itself may hold an admin as before.
    expect(refused({ accounts: [{ kind: "triage", admin: true }] })).toBe("accepted");
  });

  test("refusals: the ceilings", () => {
    const many = Array.from({ length: TEST_ACCOUNT_LIMITS.perSet + 1 }, () => ({ kind: "triage" }));
    expect(refused({ accounts: many })).toBe(`A set holds ${TEST_ACCOUNT_LIMITS.perSet} accounts at most.`);
    expect(refused({ accounts: many.slice(1) })).toBe("accepted");
    expect(refused({ accounts: one, ttlSeconds: TEST_ACCOUNT_LIMITS.ttlMaxSeconds + 1 })).toContain("can't be longer than 7 days");
    expect(refused({ accounts: one, ttlSeconds: TEST_ACCOUNT_LIMITS.ttlMinSeconds - 1 })).toContain("at least");
    expect(refused({ accounts: one, ttlSeconds: "3600" })).toContain("whole number");
    expect(refused({ accounts: one, ttlSeconds: 60.5 })).toContain("whole number");
    expect(refused({ accounts: one, ttlSeconds: TEST_ACCOUNT_LIMITS.ttlMaxSeconds })).toBe("accepted");
  });

  test("refusals: the label", () => {
    for (const label of ["Run", "a b", "-a", "a".repeat(25), "", 7, "a@b", "../x"]) {
      expect(`${label}: ${refused({ label, accounts: one })}`).toContain("A label is up to 24");
    }
  });

  test("refusals: one account", () => {
    expect(refused({ accounts: ["triage"] })).toBe("Each account is an object.");
    expect(refused({ accounts: [{ kind: "admin" }] })).toContain("An account's kind is one of");
    expect(refused({ accounts: [{ kind: "triage", email: "me@clinic.example" }] })).toBe("Unknown account field: email.");
    expect(refused({ accounts: [{ kind: "triage", password: "chosen" }] })).toBe("Unknown account field: password.");
    expect(refused({ accounts: [{ kind: "triage", admin: "yes" }] })).toBe("admin is true or false.");
    expect(refused({ accounts: [{ kind: "triage", state: "denied" }] })).toBe("An account's state is approved or pending.");
    expect(refused({ accounts: [{ kind: "triage", admin: true, state: "pending" }] })).toBe("An account waiting for approval can't be an admin.");
    expect(refused({ accounts: [{ kind: "triage", specialtySlot: 1 }] })).toBe("Only a clinician account holds specialties.");
    expect(refused({ accounts: [{ kind: "triage", specialties: ["Spine"] }] })).toBe("Only a clinician account holds specialties.");
    expect(refused({ accounts: [{ kind: "clinician", specialties: ["Spine"], specialtySlot: 1 }] })).toContain("not both");
    expect(refused({ accounts: [{ kind: "clinician", specialtySlot: 0 }] })).toContain("whole number from 1 to 8");
    expect(refused({ accounts: [{ kind: "clinician", specialtySlot: 1.5 }] })).toContain("whole number from 1 to 8");
    expect(refused({ accounts: [{ kind: "clinician", specialties: "Spine" }] })).toContain("specialties is a list");
    expect(refused({ accounts: [{ kind: "clinician", specialties: ["x".repeat(121)] }] })).toContain("specialties is a list");
    expect(refused({ accounts: [{ kind: "clinician", specialties: [" "] }] })).toContain("specialties is a list");
  });

  test("patients need someone approved to make them", () => {
    expect(refused({ accounts: [{ kind: "clinician", state: "pending" }], patients: true })).toBe(
      "Patients need at least one approved account in the set.",
    );
  });
});

describe("names, addresses and passwords", () => {
  test("every account is recognisable: the address can't exist, the name says Test and the set", () => {
    const result = planFromRequest({ label: "run-1", accounts: TEST_ACCOUNT_SETS["sync-rig"].accounts });
    if (!result.ok) throw new Error(result.error);
    const named = nameAccounts("run-1", result.plan.accounts);
    expect(named.map((a) => a.email)).toEqual([
      "run-1.admin1@testaccount.invalid",
      "run-1.clinician1@testaccount.invalid",
      "run-1.clinician2@testaccount.invalid",
      "run-1.clinician3@testaccount.invalid",
      "run-1.triage1@testaccount.invalid",
      "run-1.pending1@testaccount.invalid",
    ]);
    for (const a of named) {
      expect(isTestAccountEmail(a.email)).toBe(true);
      expect(a.firstName).toBe("Test");
      expect(a.lastName).toContain("(run-1)");
    }
    expect(new Set(named.map((a) => a.email)).size).toBe(named.length);
  });

  test("a password is generated: 20 characters from letters and digits that can't be confused", () => {
    let at = 0;
    const password = generatePassword((below) => at++ % below);
    expect(password).toHaveLength(20);
    expect(/^[a-km-zA-HJ-NP-Z2-9]+$/.test(password)).toBe(true);
    // Every character comes from the dice it is given.
    expect(generatePassword(() => 0)).toBe("a".repeat(20));
    expect(new Set(Array.from({ length: 50 }, () => generatePassword((n) => Math.floor(Math.random() * n)))).size).toBe(50);
  });

  test("a made-up label is a label", () => {
    for (let i = 0; i < 20; i++) expect(isTestAccountLabel(generateLabel((n) => Math.floor(Math.random() * n)))).toBe(true);
  });
});
