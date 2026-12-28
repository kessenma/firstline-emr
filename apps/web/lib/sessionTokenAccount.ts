// apps/web/lib/sessionTokenAccount.ts
// A Bearer session token checked against the account it names: the account
// exists, the token carries the account's current token version, (unless the
// caller allows pending accounts) the account is approved, and the staff
// session the token names (`sid`, lib/sessions/) is this account's and still
// open. A phone's token from before sessions gets its row here at its first
// use (lib/sessions/adoption.ts). A phone's accepted token notes the phone's
// last activity on it.
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  bearerToken,
  readSessionToken,
  tokenVersionIsCurrent,
  type SessionTokenClaims,
} from "@/lib/sessionToken";
import { checkStaffSession, noteStaffSessionActivity } from "@/lib/sessions";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";
import { noteTestAccountUse } from "@/lib/testAccounts/use";
import type { SessionEndReason, StaffSessionEndReason } from "@firstline/shared/user";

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

/** Why a token is refused, in the words of the 401 codes (@firstline/shared/user). */
export type SessionTokenRefusal = SessionEndReason | StaffSessionEndReason;

export type SessionTokenCheck =
  | ({ ok: true } & SessionTokenAccount)
  | { ok: false; reason: SessionTokenRefusal };

/**
 * The check by token alone, with the reason when it refuses. A session row
 * that can't be read throws (the caller answers 500, never "signed out").
 */
export async function checkSessionToken(
  token: string | null,
  options: { allowPending?: boolean } = {},
): Promise<SessionTokenCheck> {
  if (!token) return { ok: false, reason: "expired" };
  const claims = readSessionToken(token);
  if (!claims) return { ok: false, reason: "expired" };

  const account = await db.query.users.findFirst({
    where: eq(users.id, claims.id),
    columns: { id: true, email: true, authorized: true, tokenVersion: true },
    with: { testAccount: TEST_ACCOUNT_GATE },
  });
  if (!account) return { ok: false, reason: "removed" };
  // A temporary test account past its time: as if the account were gone.
  if (testAccountEnded(account)) return { ok: false, reason: "removed" };
  if (!tokenVersionIsCurrent(claims, account.tokenVersion)) {
    return { ok: false, reason: "signed_out_elsewhere" };
  }
  if (!account.authorized && !options.allowPending) return { ok: false, reason: "not_approved" };
  // Ended (sign-out, an admin, a password change) or never named: refused.
  const session = await checkStaffSession(claims.sessionId, account.id, new Date(), claims.adoption);
  if (!session.ok) {
    return { ok: false, reason: session.reason === "missing" ? "expired" : session.reason };
  }
  void noteStaffSessionActivity(session.session.id);
  // Accepted: a test account's last use (lib/testAccounts/use.ts). Nothing for other accounts.
  await noteTestAccountUse(account);
  return { ok: true, claims, account };
}

export async function accountFromSessionToken(
  token: string | null,
  options: { allowPending?: boolean } = {},
): Promise<SessionTokenAccount | null> {
  const check = await checkSessionToken(token, options);
  return check.ok ? { claims: check.claims, account: check.account } : null;
}

/**
 * The staff session (`sid`) the request's Bearer session token names, when it
 * is a session token of `userId`. The caller has already accepted the
 * request's session (verifySessionFromRequest); this only reads which one.
 */
export function bearerSessionId(request: Request, userId: string): string | undefined {
  const token = bearerToken(request.headers.get("authorization"));
  const claims = token ? readSessionToken(token) : null;
  return claims && claims.id === userId ? claims.sessionId : undefined;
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
