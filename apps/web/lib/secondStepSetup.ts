// apps/web/lib/secondStepSetup.ts
// Who may add a second sign-in step (a passkey or an authenticator app) to an
// account, on web and phone. Used by the passkey registration routes
// (lib/passkeyRegistration.ts) and the authenticator setup routes
// (lib/authenticatorSetup.ts).
//
// - An existing account gets a new second step only from its own session: the
//   web session cookie or the phone's Bearer token (lib/dal.ts).
// - Right after signup, and after a password sign-in that must set up a second
//   step, the server hands out a short-lived setup token bound to that account
//   (signup reply field `passkeyRegistrationToken`, sign-in error
//   `2FA_SETUP_REQUIRED:<token>`; the names are kept for released apps). It
//   counts only while the account has no active second step of the kind being
//   added, so it adds one passkey and one authenticator at most.
// - An email that has no account yet gets the signup flow: the new step is
//   checked and handed back to the signup form, nothing is stored.
import jwt from "jsonwebtoken";

export const SECOND_STEP_SETUP_PURPOSE = "second_step_setup";
export const SECOND_STEP_SETUP_TOKEN_MAX_AGE_SECONDS = 600;

/**
 * The purpose setup tokens carried before they also covered authenticators.
 * Still read, so a token handed out just before an update keeps working.
 */
const EARLIER_SETUP_PURPOSE = "passkey_registration";

/** The secret setup tokens are signed with (read per call). */
export function secondStepSetupSecret(env: NodeJS.ProcessEnv = process.env): string {
  return env.JWT_SECRET || env.NEXTAUTH_SECRET || "";
}

/** Verified claims of an HS256 token, or null. */
export function verifiedClaims(token: unknown, secret: string): Record<string, unknown> | null {
  if (typeof token !== "string" || !token || token.length > 4000 || !secret) return null;
  try {
    const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
    return decoded && typeof decoded === "object" ? (decoded as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * A setup token for an account that was just created or just proved its
 * password. Null when the server has no secret (callers then leave it out).
 */
export function signSecondStepSetupToken(
  userId: string,
  secret: string = secondStepSetupSecret(),
): string | null {
  if (!secret || !userId) return null;
  return jwt.sign({ userId, purpose: SECOND_STEP_SETUP_PURPOSE }, secret, {
    algorithm: "HS256",
    expiresIn: SECOND_STEP_SETUP_TOKEN_MAX_AGE_SECONDS,
  });
}

/** The account a valid setup token names, or null. */
export function readSecondStepSetupToken(
  token: unknown,
  secret: string = secondStepSetupSecret(),
): string | null {
  const claims = verifiedClaims(token, secret);
  if (!claims) return null;
  if (claims.purpose !== SECOND_STEP_SETUP_PURPOSE && claims.purpose !== EARLIER_SETUP_PURPOSE) {
    return null;
  }
  return typeof claims.userId === "string" && claims.userId ? claims.userId : null;
}

export type SecondStepSetupAccess =
  /** The new step may be stored on this account. */
  | { kind: "account"; userId: string; via: "session" | "setup-token" }
  /** No account is involved (signup): nothing is stored. */
  | { kind: "new-email" }
  | { kind: "refused"; status: 401 | 403; error: string };

export interface SecondStepSetupMessages {
  /** No session and no setup token for an existing account. */
  signIn: string;
  /** A session or setup token of another account. */
  ownAccountOnly: string;
  /** A setup token while the account already has this kind of step. */
  alreadySetUp: string;
}

/**
 * May this request add a second step to `targetUserId`?
 *
 * @param targetUserId the existing account the request is about; null when
 *   no account is involved (an email without an account).
 * @param sessionUserId the signed-in account (web cookie or Bearer token).
 * @param tokenUserId the account a valid setup token names.
 * @param hasActive whether the account already has an active step of the
 *   kind being added (the setup token then no longer counts).
 */
export async function secondStepSetupAccess(input: {
  targetUserId: string | null;
  sessionUserId: string | null;
  tokenUserId: string | null;
  hasActive: (userId: string) => Promise<boolean>;
  messages: SecondStepSetupMessages;
}): Promise<SecondStepSetupAccess> {
  const { targetUserId, sessionUserId, tokenUserId, messages } = input;
  if (!targetUserId) return { kind: "new-email" };

  if (sessionUserId && sessionUserId === targetUserId) {
    return { kind: "account", userId: targetUserId, via: "session" };
  }

  if (tokenUserId && tokenUserId === targetUserId) {
    if (await input.hasActive(targetUserId)) {
      return { kind: "refused", status: 403, error: messages.alreadySetUp };
    }
    return { kind: "account", userId: targetUserId, via: "setup-token" };
  }

  if (sessionUserId || tokenUserId) {
    return { kind: "refused", status: 403, error: messages.ownAccountOnly };
  }
  return { kind: "refused", status: 401, error: messages.signIn };
}
