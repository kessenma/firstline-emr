// apps/web/lib/authenticatorSetup.ts
// Setting up an authenticator app (/api/auth/totp/setup and /verify-setup), on
// web and phone.
//
// - An existing account gets an authenticator only from its own session (web
//   cookie or Bearer token) or with the setup token handed out after signup or
//   after a password sign-in that must set up a second step; that token counts
//   only while the account has no authenticator (lib/secondStepSetup.ts).
// - The account is fixed when setup starts and carried in the signed setup
//   token; verify-setup never takes it from the request body.
// - An email without an account (signup): the checked secret is handed back to
//   the signup form, which sends it with the new account. Nothing is stored.
import { and, eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { db } from "@/db/connection";
import { totpCredentials, users } from "@/db/schema";
import { secondStepSetupAccess, verifiedClaims, type SecondStepSetupAccess } from "@/lib/secondStepSetup";

export const AUTHENTICATOR_SETUP_PURPOSE = "totp_setup";
export const AUTHENTICATOR_SETUP_TOKEN_MAX_AGE_SECONDS = 15 * 60;

export const SIGN_IN_TO_ADD_AUTHENTICATOR =
  "Sign in to set up an authenticator app for this account.";
export const OWN_ACCOUNT_ONLY_AUTHENTICATOR =
  "You can only set up an authenticator app for your own account.";
export const ALREADY_HAS_AUTHENTICATOR =
  "This account already has an authenticator. Sign in to change it.";
/** A setup token while an administrator's temporary code waits (lib/recoveryCodes.ts). */
export const SIGN_IN_FIRST_FOR_AUTHENTICATOR =
  "Sign in first, then set up your authenticator in your profile.";

/** What the setup step hands to verify-setup (signed, 15 minutes). */
export interface AuthenticatorSetupClaims {
  encryptedSecret: string;
  encryptionIv: string;
  encryptionTag: string;
  /** For checking the first code before anything is stored. */
  rawSecret: string;
  /** The label shown in the authenticator app. */
  email: string;
  /** The account it is for; null when the email has no account (signup). */
  userId: string | null;
}

export function signAuthenticatorSetupToken(
  claims: AuthenticatorSetupClaims,
  secret: string,
): string {
  return jwt.sign({ ...claims, purpose: AUTHENTICATOR_SETUP_PURPOSE }, secret, {
    algorithm: "HS256",
    expiresIn: AUTHENTICATOR_SETUP_TOKEN_MAX_AGE_SECONDS,
  });
}

/**
 * The claims of a valid setup token, or null. Tokens from before the account
 * was carried in them have no `userId`: the caller then looks the account up
 * by their email, and the same access rule applies.
 */
export function readAuthenticatorSetupToken(
  token: unknown,
  secret: string,
): AuthenticatorSetupClaims | null {
  const claims = verifiedClaims(token, secret);
  if (!claims || claims.purpose !== AUTHENTICATOR_SETUP_PURPOSE) return null;
  const { encryptedSecret, encryptionIv, encryptionTag, rawSecret, email, userId } = claims;
  if (
    typeof encryptedSecret !== "string" ||
    typeof encryptionIv !== "string" ||
    typeof encryptionTag !== "string" ||
    typeof rawSecret !== "string" ||
    !rawSecret
  ) {
    return null;
  }
  return {
    encryptedSecret,
    encryptionIv,
    encryptionTag,
    rawSecret,
    email: typeof email === "string" ? email : "",
    userId: typeof userId === "string" && userId ? userId : null,
  };
}

/** May this request set up an authenticator for `targetUserId`? */
export function authenticatorSetupAccess(input: {
  targetUserId: string | null;
  sessionUserId: string | null;
  tokenUserId: string | null;
  hasActiveAuthenticator: (userId: string) => Promise<boolean>;
}): Promise<SecondStepSetupAccess> {
  return secondStepSetupAccess({
    targetUserId: input.targetUserId,
    sessionUserId: input.sessionUserId,
    tokenUserId: input.tokenUserId,
    hasActive: input.hasActiveAuthenticator,
    messages: {
      signIn: SIGN_IN_TO_ADD_AUTHENTICATOR,
      ownAccountOnly: OWN_ACCOUNT_ONLY_AUTHENTICATOR,
      alreadySetUp: ALREADY_HAS_AUTHENTICATOR,
    },
  });
}

/** The account's active, verified authenticator, if any. */
export async function activeAuthenticatorOf(userId: string) {
  return db.query.totpCredentials.findFirst({
    where: and(
      eq(totpCredentials.userId, userId),
      eq(totpCredentials.isActive, true),
      eq(totpCredentials.isVerified, true),
    ),
  });
}

export async function hasActiveAuthenticator(userId: string): Promise<boolean> {
  return !!(await activeAuthenticatorOf(userId));
}

/** The id of the account holding this email, or null. */
export async function accountIdForEmail(email: string): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const owner = await db.query.users.findFirst({
    where: eq(users.email, normalized),
    columns: { id: true },
  });
  return owner?.id ?? null;
}
