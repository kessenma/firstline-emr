// apps/web/lib/testAccounts/switchCheck.ts
//
// The line the admin Server setup section shows about the test accounts switch, worked out
// from the settings alone (switch.ts holds the rule):
//   - not set: no line at all. A server whose operator never touched the setting shows nothing.
//   - set and in effect: said plainly, with the warning that goes with it.
//   - set but not in effect: why, and what to write instead. This is the case a developer
//     meets when setting it up, and the command line can't tell it from "not set".

import { TEST_ACCOUNTS_ON_NOTICE } from "@firstline/shared/test-accounts";
import type { ServerCheck } from "@/lib/server-config/checks";
import { originOf, testAccountsAllowed } from "./switch";

export const TEST_ACCOUNTS_SETTING = "ALLOW_TEST_ACCOUNTS_ON";

export function testAccountsSwitchCheck(env: { ALLOW_TEST_ACCOUNTS_ON?: string; NEXTAUTH_URL?: string; DEMO_MODE?: string }): ServerCheck | null {
  const value = (env.ALLOW_TEST_ACCOUNTS_ON ?? "").trim();
  if (!value) return null;
  const line = (ok: boolean | null, detail: string): ServerCheck => ({ id: "test-accounts", label: "Test accounts", ok, detail });
  const own = originOf(env.NEXTAUTH_URL);
  if (testAccountsAllowed(env)) {
    return line(null, `Switched on: ${TEST_ACCOUNTS_SETTING} names this server's address (${own}). ${TEST_ACCOUNTS_ON_NOTICE.slice(TEST_ACCOUNTS_ON_NOTICE.indexOf(". ") + 2)}`);
  }
  if (env.DEMO_MODE === "true") {
    return line(false, `${TEST_ACCOUNTS_SETTING} is set, but DEMO_MODE is set too, and test accounts are never switched on together with it. They stay off.`);
  }
  const named = originOf(value);
  if (!named) {
    return line(false, `${TEST_ACCOUNTS_SETTING} is set, but not to an address, so test accounts stay off. Write this server's own address${own ? ` (${own})` : ""}, or remove the setting.`);
  }
  if (!own) {
    return line(false, `${TEST_ACCOUNTS_SETTING} is set, but NEXTAUTH_URL isn't an address, so the server can't tell whether it is meant. Test accounts stay off.`);
  }
  return line(false, `${TEST_ACCOUNTS_SETTING} names ${named}, but this server's address is ${own}, so test accounts stay off. Write ${own} to switch them on, or remove the setting.`);
}
