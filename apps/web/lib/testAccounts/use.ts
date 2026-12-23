// apps/web/lib/testAccounts/use.ts
//
// When a test account was last used, for `firstline test-accounts list` and the admin's Testing
// section: how a kept or forgotten set is found. Two sources, both cheap:
//   - a sign-in: `users.last_login`, which the app writes for every account already;
//   - a request whose session or token was accepted: noted here, in the account's
//     test_accounts row, at most once per TEST_ACCOUNT_LIMITS.useNoteSeconds.
// What this does not see: traffic at the sync service between two requests to this server.
//
// An ordinary account has no test_accounts row, and nothing is read, written or even loaded for
// it: the database module is imported only when there is something to write.

import { TEST_ACCOUNT_LIMITS } from "@firstline/shared/test-accounts";

/** The account as a session check has read it (`with: { testAccount: TEST_ACCOUNT_GATE }`). */
export interface UsedAccount {
  id: string;
  testAccount?: { lastUsedAt?: Date | string | null } | null;
}

/** Notes "used now" for a test account. Never throws: a note must not fail the request. */
export async function noteTestAccountUse(account: UsedAccount | null | undefined, now: Date = new Date()): Promise<void> {
  if (!account?.testAccount) return;
  const last = account.testAccount.lastUsedAt;
  if (last && now.getTime() - new Date(last).getTime() < TEST_ACCOUNT_LIMITS.useNoteSeconds * 1000) return;
  try {
    const [{ db }, { testAccounts }, { eq }] = await Promise.all([import("@/db/connection"), import("@/db/schema"), import("drizzle-orm")]);
    await db.update(testAccounts).set({ lastUsedAt: now }).where(eq(testAccounts.userId, account.id));
    // One render can check the same row several times (lib/dal.ts reads it once): note it once.
    account.testAccount.lastUsedAt = now;
  } catch {
    // The list shows an older time. Nothing else depends on it.
  }
}
