// apps/web/lib/testAccounts/gateLookup.ts
//
// The gate (gate.ts) for the few checks that hold an account row read WITHOUT its
// test_accounts row (a plain `select` they already made). One primary-key lookup in a table
// that is empty on every server without test accounts. Checks that read the account through
// `db.query.users` ask gate.ts directly and need no second statement.

import { eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { testAccounts } from "@/db/schema";
import { testAccountEnded } from "./gate";

/** True when this account is a temporary test account that may no longer be used. */
export async function testAccountOver(account: { id: string; email?: string | null }): Promise<boolean> {
  const [row] = await db
    .select({ expiresAt: testAccounts.expiresAt })
    .from(testAccounts)
    .where(eq(testAccounts.userId, account.id))
    .limit(1);
  return testAccountEnded({ email: account.email, testAccount: row ?? null });
}
