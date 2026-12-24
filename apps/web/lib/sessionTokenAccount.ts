// apps/web/lib/sessionTokenAccount.ts
// A Bearer session token checked against the account it names: the account
// exists, the token carries the account's current token version and (unless
// the caller allows pending accounts) the account is approved. A phone's
// accepted token notes the phone's last activity on its staff session
// (lib/sessions/); nothing is refused because of the session in Phase 0.
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  bearerToken,
  readSessionToken,
  tokenVersionIsCurrent,
  type SessionTokenClaims,
} from "@/lib/sessionToken";
import { noteStaffSessionActivity } from "@/lib/sessions";

export interface SessionTokenAccount {
  claims: SessionTokenClaims;
  account: { id: string; authorized: boolean | null; tokenVersion: number };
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
    columns: { id: true, authorized: true, tokenVersion: true },
  });
  if (!account) return null;
  if (!tokenVersionIsCurrent(claims, account.tokenVersion)) return null;
  if (!account.authorized && !options.allowPending) return null;
  if (claims.sessionId) void noteStaffSessionActivity(claims.sessionId);
  return { claims, account };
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
