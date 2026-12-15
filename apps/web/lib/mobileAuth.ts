// apps/web/lib/mobileAuth.ts
// Routes that take either a web session or the phone's Bearer session token.
// The token is checked like everywhere else (lib/sessionToken.ts): HS256,
// purpose, and the account's current token version.
import { NextRequest } from "next/server";
import { accountFromAuthorizationHeader } from "@/lib/sessionTokenAccount";

/**
 * Whose token it is. Rights (admin, account type) are not taken from the
 * token: routes that need them use verifySessionFromRequest (lib/dal.ts),
 * which reads them from the database.
 */
export interface MobileTokenUser {
  id: string;
  email: string;
}

/**
 * The account named by the request's Bearer session token, or null. Pending
 * accounts are included (callers decide what they may do).
 */
export async function verifyMobileToken(
  request: NextRequest,
): Promise<MobileTokenUser | null> {
  const found = await accountFromAuthorizationHeader(request, {
    allowPending: true,
  });
  if (!found) return null;
  return {
    id: found.claims.id,
    email: found.claims.email,
  };
}

/**
 * User id from the NextAuth session (web) or the Bearer session token (phone).
 */
export async function getUserIdFromRequest(
  request: NextRequest,
  session?: { user?: { id?: string } } | null,
): Promise<string | null> {
  if (session?.user?.id) return session.user.id;
  const user = await verifyMobileToken(request);
  return user?.id ?? null;
}
