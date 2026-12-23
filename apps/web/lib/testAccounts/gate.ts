// apps/web/lib/testAccounts/gate.ts
//
// When a temporary test account may no longer be used. Asked wherever an account signs in and
// wherever a session or token is checked (the list is in gate.guard.test.ts), with the row the
// check has already read: no extra query.
//
// A test account is ended when
//   - its time to live has run out, or
//   - test accounts are switched off on this server (switch.ts), or
//   - it carries a test account's e-mail but has no test_accounts row (restored from another
//     server's backup, which leaves that table out).
// An ended account is refused like an account that does not exist. Every other account is
// never touched by this: no row and no test e-mail means "not a test account".

import { isTestAccountEmail } from "@firstline/shared/test-accounts";
import { testAccountsOn } from "./switch";

/** `with: { testAccount: TEST_ACCOUNT_GATE }` on a users query: the one column the gate reads. */
export const TEST_ACCOUNT_GATE = { columns: { expiresAt: true } } as const;

/** What the gate reads of an account row. Both fields may be absent (older fakes in tests). */
export interface GatedAccount {
  email?: string | null;
  testAccount?: { expiresAt: Date | string } | null;
}

export function isTestAccount(account: GatedAccount | null | undefined): boolean {
  return !!account && (!!account.testAccount || isTestAccountEmail(account.email));
}

export function testAccountEnded(
  account: GatedAccount | null | undefined,
  now: Date = new Date(),
  on: boolean = testAccountsOn(),
): boolean {
  if (!account || !isTestAccount(account)) return false;
  if (!on) return true;
  if (!account.testAccount) return true;
  return new Date(account.testAccount.expiresAt).getTime() <= now.getTime();
}

/**
 * Lifetime for a sync token: the usual one, cut to what the test account has left, so the sync
 * service stops serving an expired test account's phone without another check.
 */
export function syncTokenLifetime<T extends string | number>(
  account: GatedAccount | null | undefined,
  usual: T,
  now: Date = new Date(),
): T | number {
  if (!account?.testAccount) return usual;
  const left = Math.floor((new Date(account.testAccount.expiresAt).getTime() - now.getTime()) / 1000);
  const usualSeconds = typeof usual === "number" ? usual : secondsOf(usual);
  return Math.max(1, usualSeconds === null ? left : Math.min(left, usualSeconds));
}

/** "24h", "15m", "30s", "7d" as seconds; null for anything else. */
function secondsOf(text: string): number | null {
  const m = /^(\d+)\s*([smhd])$/.exec(text.trim());
  if (!m) return null;
  return Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as "s" | "m" | "h" | "d"];
}
