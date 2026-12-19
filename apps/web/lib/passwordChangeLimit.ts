// apps/web/lib/passwordChangeLimit.ts
// Signed-in password change: wrong current passwords are counted per account.
// After CHANGE_PASSWORD_MAX_WRONG wrong tries the account waits
// CHANGE_PASSWORD_WAIT_MINUTES before it may try again; a right password
// clears the count. Kept in memory, like the forgot-password code limit
// (lib/passwordResetProof.ts).
import {
  CHANGE_PASSWORD_MAX_WRONG,
  CHANGE_PASSWORD_WAIT_MINUTES,
} from "@firstline/shared/user";

const WINDOW_MS = CHANGE_PASSWORD_WAIT_MINUTES * 60 * 1000;

/** Wrong current passwords per account id in the current window. */
const wrong = new Map<string, { count: number; since: number }>();

/** Too many wrong current passwords for this account in the last window. */
export function tooManyWrongCurrentPasswords(userId: string, now = Date.now()): boolean {
  const w = wrong.get(userId);
  if (!w) return false;
  if (now - w.since > WINDOW_MS) {
    wrong.delete(userId);
    return false;
  }
  return w.count >= CHANGE_PASSWORD_MAX_WRONG;
}

export function recordWrongCurrentPassword(userId: string, now = Date.now()): void {
  const w = wrong.get(userId);
  if (!w || now - w.since > WINDOW_MS) wrong.set(userId, { count: 1, since: now });
  else w.count += 1;
}

export function clearWrongCurrentPasswords(userId: string): void {
  wrong.delete(userId);
}
