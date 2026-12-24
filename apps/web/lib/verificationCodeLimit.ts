// apps/web/lib/verificationCodeLimit.ts
// Accounts an admin creates are confirmed with the six-character code from
// the invitation email (app/api/admin/verify-user-code). Wrong codes count per
// email address on the one limit on tries (lib/signInLimits.ts,
// "invite-code"), the same however the email is typed; the right code clears
// the count.
import crypto from "crypto";

/**
 * Whether the typed code is the stored one. Both are hashed first, so the
 * comparison takes the same time wherever they differ. An account with no
 * stored code matches nothing.
 */
export function verificationCodeMatches(
  stored: string | null | undefined,
  provided: unknown,
): boolean {
  if (!stored || typeof provided !== "string" || provided === "") return false;
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(stored).digest();
  return crypto.timingSafeEqual(a, b);
}
