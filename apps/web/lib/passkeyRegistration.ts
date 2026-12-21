// apps/web/lib/passkeyRegistration.ts
// Which account a new passkey goes to (/api/auth/webauthn/register/options and
// /verify), on web and phone.
//
// - An existing account gets a passkey only from its own session: the web
//   session cookie or the phone's Bearer token (lib/dal.ts). The account comes
//   from the session or from the server's own challenge, never from the body.
// - Right after signup, and after a password sign-in that must set up a second
//   step, the server hands out a short-lived setup token bound to that account
//   (lib/secondStepSetup.ts). For passkeys it counts only while the account has
//   no active passkey, so it adds one passkey at most.
// - An email that has no account gets a temporary id: the passkey is checked
//   and handed back to the signup form, nothing is stored.
import jwt from "jsonwebtoken";
import {
  secondStepSetupAccess,
  secondStepSetupSecret,
  verifiedClaims,
  type SecondStepSetupAccess,
} from "@/lib/secondStepSetup";

const CHALLENGE_PURPOSE = "passkey_registration_challenge";
const CHALLENGE_MAX_AGE_SECONDS = 300;

/** The secret the challenge (like the setup token) is signed with (read per call). */
export const passkeyRegistrationSecret = secondStepSetupSecret;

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
  const claims = verifiedClaims(token, secret);
  if (!claims || claims.purpose !== CHALLENGE_PURPOSE) return null;
  const { challenge, userId, email, newAccount } = claims;
  if (typeof challenge !== "string" || !challenge) return null;
  if (typeof userId !== "string" || !userId) return null;
  if (typeof email !== "string") return null;
  return { challenge, userId, email, newAccount: newAccount === true };
}

export type RegistrationAccess = SecondStepSetupAccess;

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
 * @param tokenUserId the account a valid setup token names.
 */
export async function registrationAccess(input: {
  targetUserId: string | null;
  sessionUserId: string | null;
  tokenUserId: string | null;
  hasActivePasskey: (userId: string) => Promise<boolean>;
}): Promise<RegistrationAccess> {
  return secondStepSetupAccess({
    targetUserId: input.targetUserId,
    sessionUserId: input.sessionUserId,
    tokenUserId: input.tokenUserId,
    hasActive: input.hasActivePasskey,
    messages: {
      signIn: SIGN_IN_TO_ADD_PASSKEY,
      ownAccountOnly: OWN_ACCOUNT_ONLY,
      alreadySetUp: ALREADY_HAS_PASSKEY,
    },
  });
}
