// apps/mobile/src/utils/telegramApproval.ts
//
// Second sign-in step through the staff Telegram bot (organization sign-in plan, D6): the
// screen shows a number, the person taps the same number in Telegram, and the app polls the
// server until it decides. Kept pure so the wording matches the web and can be tested.

import type { TelegramApprovalStatus, TwoFactorMethod } from '@firstline/shared/2fa';

export const TELEGRAM_POLL_MS = 2000;

export type ApprovalOutcome =
  | { kind: 'waiting' }
  | { kind: 'approved'; token: string }
  | { kind: 'stopped'; message: string };

/** What a status reply means for the screen. `ok` is the HTTP response's ok flag. */
export function readApprovalStatus(
  ok: boolean,
  data: (Partial<TelegramApprovalStatus> & { error?: string }) | null | undefined,
): ApprovalOutcome {
  if (!ok) {
    return { kind: 'stopped', message: data?.error || 'Sign-in expired. Go back and sign in again.' };
  }
  if (!data || typeof data.status !== 'string') {
    return { kind: 'stopped', message: 'The server gave an answer the app doesn\'t understand.' };
  }
  if (data.status === 'approved' && typeof data.token === 'string' && data.token) {
    return { kind: 'approved', token: data.token };
  }
  if (data.status === 'pending') return { kind: 'waiting' };
  if (data.status === 'denied') {
    return {
      kind: 'stopped',
      message:
        data.reason === 'not_me'
          ? 'Denied in Telegram (Not me). Nobody was signed in.'
          : 'Denied: a different number was tapped in Telegram.',
    };
  }
  // expired, cancelled, used, or approved without a token (already collected).
  return { kind: 'stopped', message: 'The request expired. Send a new one.' };
}

/** Seconds left until `expiresAt` (ISO), never negative; 0 when unparseable. */
export function secondsUntil(expiresAt: string | null | undefined, now: number = Date.now()): number {
  const t = expiresAt ? Date.parse(expiresAt) : NaN;
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.round((t - now) / 1000));
}

/** "Waiting… 1:05", or "Checking…" once the time is up. */
export function waitingLabel(seconds: number): string {
  if (seconds <= 0) return 'Checking…';
  return `Waiting… ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Which second step to show first: Telegram when offered, else the code, else a passkey, else
 * a recovery code (a backup code, or an administrator's temporary code after a reset).
 * Unknown methods from a newer server are skipped.
 */
export function firstTwoFactorMethod(methods: readonly string[]): TwoFactorMethod | null {
  if (methods.includes('telegram')) return 'telegram';
  if (methods.includes('totp')) return 'totp';
  if (methods.includes('passkey')) return 'passkey';
  if (methods.includes('recovery')) return 'recovery';
  return null;
}
