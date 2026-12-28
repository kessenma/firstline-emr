// apps/web/lib/signInAnswers.ts
// What a password sign-in answers before the password is known to be right:
// the same words, and the same password-hash work, for every email address,
// with an account or without one. What the account's state is (not approved
// yet) is said only after the right password. Used by web sign-in
// (lib/auth.ts), phone sign-in (app/api/auth/mobile-login) and admin sign-in
// (lib/oidc-provider.ts).
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

/** Web sign-in's answer to a wrong password, and to an email with no account or no password. */
export const WRONG_EMAIL_OR_PASSWORD = "Invalid email or password";

/** Web sign-in's answer to the right password of an account not approved (yet). */
export const NOT_APPROVED_YET = "Your account has not been approved yet.";

/** The cost new password hashes are made with (sign-up, reset, change). */
const PASSWORD_HASH_ROUNDS = 10;

// A hash of a random password nobody knows, made once per process.
let standInHash: Promise<string> | null = null;
function standIn(): Promise<string> {
  standInHash ??= bcrypt.hash(randomBytes(24).toString("base64url"), PASSWORD_HASH_ROUNDS);
  return standInHash;
}

/**
 * The password-hash work of checking a password, where there is no stored
 * password to check it against (no account with that email, or an account
 * without a password). Never true.
 */
export async function checkPasswordWithoutAccount(password: unknown): Promise<false> {
  await bcrypt.compare(typeof password === "string" ? password : "", await standIn());
  return false;
}

// Made at start-up, so the first such try takes no longer than the next ones.
void standIn().catch(() => {
  standInHash = null;
});
