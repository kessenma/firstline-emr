// apps/web/lib/testAccounts/switchCheck.test.ts
import { describe, expect, test } from "bun:test";
import { testAccountsSwitchCheck } from "./switchCheck";
import { testAccountsAllowed } from "./switch";

const OWN = "https://test.emr.example.org";

describe("the Server setup line about the test accounts switch", () => {
  test("not set: no line", () => {
    for (const env of [{}, { NEXTAUTH_URL: OWN }, { ALLOW_TEST_ACCOUNTS_ON: "", NEXTAUTH_URL: OWN }, { ALLOW_TEST_ACCOUNTS_ON: "   ", NEXTAUTH_URL: OWN }]) {
      expect(testAccountsSwitchCheck(env)).toBe(null);
    }
  });

  test("in effect: said plainly, neither a pass nor a failure", () => {
    const check = testAccountsSwitchCheck({ ALLOW_TEST_ACCOUNTS_ON: `${OWN}/`, NEXTAUTH_URL: OWN });
    expect(check).toEqual({
      id: "test-accounts",
      label: "Test accounts",
      ok: null,
      detail: `Switched on: ALLOW_TEST_ACCOUNTS_ON names this server's address (${OWN}). Do not keep real patient records here.`,
    });
  });

  test("set but not in effect: why, and what to write", () => {
    const cases: Array<[Record<string, string>, string]> = [
      [{ ALLOW_TEST_ACCOUNTS_ON: "true", NEXTAUTH_URL: OWN }, `not to an address, so test accounts stay off. Write this server's own address (${OWN})`],
      [{ ALLOW_TEST_ACCOUNTS_ON: "https://other.example.org", NEXTAUTH_URL: OWN }, `names https://other.example.org, but this server's address is ${OWN}`],
      [{ ALLOW_TEST_ACCOUNTS_ON: OWN }, "NEXTAUTH_URL isn't an address"],
      [{ ALLOW_TEST_ACCOUNTS_ON: OWN, NEXTAUTH_URL: OWN, DEMO_MODE: "true" }, "DEMO_MODE is set too"],
    ];
    for (const [env, text] of cases) {
      const check = testAccountsSwitchCheck(env);
      expect(testAccountsAllowed(env)).toBe(false);
      expect(check?.ok).toBe(false);
      expect(check?.detail).toContain(text);
      expect(check?.detail).toContain("stay off");
    }
  });

  test("the line and the switch never disagree", () => {
    const values = [undefined, "", "true", OWN, `${OWN}/x`, "https://other.example.org", "http://localhost:3000"];
    for (const ALLOW_TEST_ACCOUNTS_ON of values) {
      for (const NEXTAUTH_URL of values) {
        for (const DEMO_MODE of [undefined, "true", "false"]) {
          const env = { ALLOW_TEST_ACCOUNTS_ON, NEXTAUTH_URL, DEMO_MODE };
          const check = testAccountsSwitchCheck(env);
          expect(`${JSON.stringify(env)} ${check?.ok === null}`).toBe(`${JSON.stringify(env)} ${testAccountsAllowed(env)}`);
        }
      }
    }
  });
});
