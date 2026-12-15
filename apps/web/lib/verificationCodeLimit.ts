// apps/web/lib/verificationCodeLimit.ts
// Accounts an admin creates are confirmed with the six-character code from
// the invitation email (app/api/admin/verify-user-code). Wrong codes are
// counted per account: after VERIFICATION_CODE_MAX_WRONG wrong tries the
// account waits VERIFICATION_CODE_WAIT_MINUTES before a code is looked at
// again, and the right code clears the count. Kept in memory, like the setup
// code limit (lib/setup/setupCode.ts).
import crypto from "crypto";

export const VERIFICATION_CODE_MAX_WRONG = 5;
export const VERIFICATION_CODE_WAIT_MINUTES = 15;

const WINDOW_MS = VERIFICATION_CODE_WAIT_MINUTES * 60 * 1000;

/** Wrong codes per account in the current window. */
const wrong = new Map<string, { count: number; since: number }>();

/** One key per account, however the email was typed. */
export function verificationCodeKey(email: string): string {
  return email.trim().toLowerCase();
}

/** Too many wrong codes for this account in the last window. */
export function tooManyWrongCodes(key: string, now = Date.now()): boolean {
  const w = wrong.get(key);
  if (!w) return false;
  if (now - w.since > WINDOW_MS) {
    wrong.delete(key);
    return false;
  }
  return w.count >= VERIFICATION_CODE_MAX_WRONG;
}

export function recordWrongCode(key: string, now = Date.now()): void {
  const w = wrong.get(key);
  if (!w || now - w.since > WINDOW_MS) wrong.set(key, { count: 1, since: now });
  else w.count += 1;
}

export function clearWrongCodes(key: string): void {
  wrong.delete(key);
}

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

/** Test hook. */
export function _resetWrongCodes(): void {
  wrong.clear();
}
