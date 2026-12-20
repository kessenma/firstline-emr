// apps/web/lib/passkeyRegistration.ts
// Which account a new passkey goes to (/api/auth/webauthn/register/options and
// /verify), on web and phone.
//
// - An existing account gets a passkey only from its own session: the web
//   session cookie or the phone's Bearer token (lib/dal.ts). The account comes
//   from the session or from the server's own challenge, never from the body.
// - Right after signup, and after a password sign-in that must set up a second
//   step, the server hands out a short-lived registration token bound to that
//   account (`passkeyRegistrationToken`). It counts only while the account has
//   no active passkey, so it adds one passkey at most.
// - An email that has no account gets a temporary id: the passkey is checked
//   and handed back to the signup form, nothing is stored.
import jwt from "jsonwebtoken";

export const PASSKEY_REGISTRATION_PURPOSE = "passkey_registration";
export const PASSKEY_REGISTRATION_TOKEN_MAX_AGE_SECONDS = 600;

const CHALLENGE_PURPOSE = "passkey_registration_challenge";
const CHALLENGE_MAX_AGE_SECONDS = 300;

/** The secret both kinds of token are signed with (read per call). */
export function passkeyRegistrationSecret(env: NodeJS.ProcessEnv = process.env): string {
  return env.JWT_SECRET || env.NEXTAUTH_SECRET || "";
}

/**
 * A registration token for an account that was just created or just proved
 * its password. Null when the server has no secret (callers then leave it out).
 */
export function signPasskeyRegistrationToken(
  userId: string,
  secret: string = passkeyRegistrationSecret(),
): string | null {
  if (!secret || !userId) return null;
  return jwt.sign({ userId, purpose: PASSKEY_REGISTRATION_PURPOSE }, secret, {
    algorithm: "HS256",
    expiresIn: PASSKEY_REGISTRATION_TOKEN_MAX_AGE_SECONDS,
  });
}

function verifyClaims(token: unknown, secret: string): Record<string, unknown> | null {
  if (typeof token !== "string" || !token || token.length > 4000 || !secret) return null;
  try {
    const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
    return decoded && typeof decoded === "object" ? (decoded as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The account a valid registration token names, or null. */
export function readPasskeyRegistrationToken(
  token: unknown,
  secret: string = passkeyRegistrationSecret(),
): string | null {
  const claims = verifyClaims(token, secret);
  if (!claims || claims.purpose !== PASSKEY_REGISTRATION_PURPOSE) return null;
  return typeof claims.userId === "string" && claims.userId ? claims.userId : null;
}

/** What the options step stores for the verify step (signed, 5 minutes). */
export interface RegistrationChallenge {
  challenge: string;
  /** The account, or a temporary id when the email has no account. */
  userId: string;
  email: string;
  /** True for the temporary id of an email without an account. */
  newAccount: boolean;
}

export function signRegistrationChallenge(
  value: RegistrationChallenge,
  secret: string = passkeyRegistrationSecret(),
): string {
  return jwt.sign({ ...value, purpose: CHALLENGE_PURPOSE }, secret, {
    algorithm: "HS256",
    expiresIn: CHALLENGE_MAX_AGE_SECONDS,
  });
}

export function readRegistrationChallenge(
  token: unknown,
  secret: string = passkeyRegistrationSecret(),
): RegistrationChallenge | null {
  const claims = verifyClaims(token, secret);
  if (!claims || claims.purpose !== CHALLENGE_PURPOSE) return null;
  const { challenge, userId, email, newAccount } = claims;
  if (typeof challenge !== "string" || !challenge) return null;
  if (typeof userId !== "string" || !userId) return null;
  if (typeof email !== "string") return null;
  return { challenge, userId, email, newAccount: newAccount === true };
}

export type RegistrationAccess =
  /** The passkey may be stored on this account. */
  | { kind: "account"; userId: string; via: "session" | "registration-token" }
  /** No account is involved: temporary id, nothing stored. */
  | { kind: "new-email" }
  | { kind: "refused"; status: 401 | 403; error: string };

export const SIGN_IN_TO_ADD_PASSKEY = "Sign in to add a passkey to this account.";
export const OWN_ACCOUNT_ONLY = "You can only add a passkey to your own account.";
export const ALREADY_HAS_PASSKEY =
  "This account already has a passkey. Sign in to add another one.";

/**
 * May this request add a passkey to `targetUserId`?
 *
 * @param targetUserId the existing account the request is about (the account
 *   id it names, the account holding its email, or the account in the stored
 *   challenge); null when no account is involved.
 * @param sessionUserId the signed-in account (web cookie or Bearer token).
 * @param tokenUserId the account a valid registration token names.
 */
export async function registrationAccess(input: {
  targetUserId: string | null;
  sessionUserId: string | null;
  tokenUserId: string | null;
  hasActivePasskey: (userId: string) => Promise<boolean>;
}): Promise<RegistrationAccess> {
  const { targetUserId, sessionUserId, tokenUserId } = input;
  if (!targetUserId) return { kind: "new-email" };

  if (sessionUserId && sessionUserId === targetUserId) {
    return { kind: "account", userId: targetUserId, via: "session" };
  }

  if (tokenUserId && tokenUserId === targetUserId) {
    if (await input.hasActivePasskey(targetUserId)) {
      return { kind: "refused", status: 403, error: ALREADY_HAS_PASSKEY };
    }
    return { kind: "account", userId: targetUserId, via: "registration-token" };
  }

  if (sessionUserId || tokenUserId) {
    return { kind: "refused", status: 403, error: OWN_ACCOUNT_ONLY };
  }
  return { kind: "refused", status: 401, error: SIGN_IN_TO_ADD_PASSKEY };
}
