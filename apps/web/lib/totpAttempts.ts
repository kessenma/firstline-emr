// apps/web/lib/totpAttempts.ts
// Wrong authenticator codes per account during sign-in, kept in memory. Web
// (/api/auth/totp/verify) and phone (/api/auth/mobile-login/verify-2fa) share
// the count, so a 6-digit code can't be guessed by retrying. It resets on
// restart, which is fine for codes that change every 30 seconds.

export const TOTP_MAX_FAILURES = 5;
export const TOTP_FAILURE_WINDOW_MS = 15 * 60 * 1000;
export const TOTP_TOO_MANY_ATTEMPTS_MESSAGE =
  "Too many wrong codes. Wait 15 minutes, then sign in again.";

const failures = new Map<string, { count: number; since: number }>();

export function totpAttemptsBlocked(userId: string, now = Date.now()): boolean {
  const f = failures.get(userId);
  if (!f) return false;
  if (now - f.since > TOTP_FAILURE_WINDOW_MS) {
    failures.delete(userId);
    return false;
  }
  return f.count >= TOTP_MAX_FAILURES;
}

export function recordTotpFailure(userId: string, now = Date.now()): void {
  const f = failures.get(userId);
  if (!f || now - f.since > TOTP_FAILURE_WINDOW_MS) {
    failures.set(userId, { count: 1, since: now });
  } else {
    f.count += 1;
  }
}

/** A right code clears the count. */
export function clearTotpFailures(userId: string): void {
  failures.delete(userId);
}

/** Test hook. */
export function _resetTotpFailures(): void {
  failures.clear();
}
