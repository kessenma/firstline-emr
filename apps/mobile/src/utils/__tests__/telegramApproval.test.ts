import {
  firstTwoFactorMethod,
  readApprovalStatus,
  secondsUntil,
  waitingLabel,
} from '../telegramApproval';

describe('readApprovalStatus', () => {
  it('keeps waiting while pending', () => {
    expect(readApprovalStatus(true, { status: 'pending' })).toEqual({ kind: 'waiting' });
  });

  it('hands back the token once approved', () => {
    expect(readApprovalStatus(true, { status: 'approved', token: 't1' })).toEqual({ kind: 'approved', token: 't1' });
  });

  it('treats an approval without a token as over (already collected)', () => {
    expect(readApprovalStatus(true, { status: 'approved' }).kind).toBe('stopped');
    expect(readApprovalStatus(true, { status: 'used' }).kind).toBe('stopped');
  });

  it('says why it was denied', () => {
    expect(readApprovalStatus(true, { status: 'denied', reason: 'not_me' })).toEqual({
      kind: 'stopped',
      message: 'Denied in Telegram (Not me). Nobody was signed in.',
    });
    expect(readApprovalStatus(true, { status: 'denied', reason: 'wrong_number' })).toEqual({
      kind: 'stopped',
      message: 'Denied: a different number was tapped in Telegram.',
    });
  });

  it('offers a new request after expiry or cancellation', () => {
    for (const status of ['expired', 'cancelled'] as const) {
      expect(readApprovalStatus(true, { status })).toEqual({
        kind: 'stopped',
        message: 'The request expired. Send a new one.',
      });
    }
  });

  it('shows the server error, or a plain fallback, on failure', () => {
    expect(readApprovalStatus(false, { error: 'Unknown sign-in request.' })).toEqual({
      kind: 'stopped',
      message: 'Unknown sign-in request.',
    });
    expect(readApprovalStatus(false, null)).toEqual({
      kind: 'stopped',
      message: 'Sign-in expired. Go back and sign in again.',
    });
  });

  it('stops on a reply it does not understand', () => {
    expect(readApprovalStatus(true, {}).kind).toBe('stopped');
    expect(readApprovalStatus(true, null).kind).toBe('stopped');
  });
});

describe('countdown', () => {
  const now = Date.parse('2026-12-07T10:00:00Z');
  it('counts seconds left, never below zero', () => {
    expect(secondsUntil('2026-12-07T10:02:00Z', now)).toBe(120);
    expect(secondsUntil('2026-12-07T09:59:00Z', now)).toBe(0);
    expect(secondsUntil('not a date', now)).toBe(0);
    expect(secondsUntil(null, now)).toBe(0);
  });
  it('formats minutes and seconds', () => {
    expect(waitingLabel(120)).toBe('Waiting… 2:00');
    expect(waitingLabel(65)).toBe('Waiting… 1:05');
    expect(waitingLabel(0)).toBe('Checking…');
  });
});

describe('firstTwoFactorMethod', () => {
  it('prefers Telegram, then the code, then a passkey', () => {
    expect(firstTwoFactorMethod(['totp', 'telegram', 'passkey'])).toBe('telegram');
    expect(firstTwoFactorMethod(['passkey', 'totp'])).toBe('totp');
    expect(firstTwoFactorMethod(['passkey'])).toBe('passkey');
    expect(firstTwoFactorMethod([])).toBeNull();
  });

  it('puts a recovery code last, and alone after an administrator reset', () => {
    expect(firstTwoFactorMethod(['recovery', 'totp'])).toBe('totp');
    expect(firstTwoFactorMethod(['recovery', 'telegram'])).toBe('telegram');
    expect(firstTwoFactorMethod(['passkey', 'recovery'])).toBe('passkey');
    expect(firstTwoFactorMethod(['recovery'])).toBe('recovery');
  });

  it('skips methods it does not know', () => {
    expect(firstTwoFactorMethod(['something-new'])).toBeNull();
    expect(firstTwoFactorMethod(['something-new', 'recovery'])).toBe('recovery');
  });
});
