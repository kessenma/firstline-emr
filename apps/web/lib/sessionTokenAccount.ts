// apps/web/lib/sessionTokenAccount.ts
// A Bearer session token checked against the account it names: the account
// exists, the token carries the account's current token version and (unless
// the caller allows pending accounts) the account is approved.
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  bearerToken,
  readSessionToken,
  tokenVersionIsCurrent,
  type SessionTokenClaims,
} from "@/lib/sessionToken";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";
import { noteTestAccountUse } from "@/lib/testAccounts/use";

export interface SessionTokenAccount {
  claims: SessionTokenClaims;
  account: {
    id: string;
    authorized: boolean | null;
    tokenVersion: number;
    /** Set on a temporary test account only (lib/testAccounts/gate.ts). */
    testAccount?: { expiresAt: Date | null; lastUsedAt?: Date | null } | null;
  };
}

export async function accountFromSessionToken(
  token: string | null,
  options: { allowPending?: boolean } = {},
): Promise<SessionTokenAccount | null> {
  if (!token) return null;
  const claims = readSessionToken(token);
  if (!claims) return null;

  const account = await db.query.users.findFirst({
    where: eq(users.id, claims.id),
    columns: { id: true, email: true, authorized: true, tokenVersion: true },
    with: { testAccount: TEST_ACCOUNT_GATE },
  });
  if (!account) return null;
  // A temporary test account past its time: as if the account were gone.
  if (testAccountEnded(account)) return null;
  if (!tokenVersionIsCurrent(claims, account.tokenVersion)) return null;
  if (!account.authorized && !options.allowPending) return null;
  // Accepted: a test account's last use (lib/testAccounts/use.ts). Nothing for other accounts.
  await noteTestAccountUse(account);
  return { claims, account };
}

export function accountFromAuthorizationHeader(
  request: Request,
  options: { allowPending?: boolean } = {},
): Promise<SessionTokenAccount | null> {
  return accountFromSessionToken(
    bearerToken(request.headers.get("authorization")),
    options,
  );
}

/**
 * Value for `users.token_version` in an update that ends every session token
 * the account has (password change, denial). Use inside `.set({ ... })`.
 */
export const nextTokenVersion = () => sql`${users.tokenVersion} + 1`;
