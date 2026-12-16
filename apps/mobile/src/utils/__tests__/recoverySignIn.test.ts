import {
  ADMIN_CODE_PROMPT,
  LOST_PHONE_LINE,
  RECOVERY_CODE_PROMPT,
  backupCodesLeftText,
  recoverySignInNotice,
  recoveryStep,
  tidyRecoveryInput,
} from '../recoverySignIn';
import { looksLikeRecoveryCode, normalizeRecoveryCode } from '@firstline/shared/2fa';

describe('recoveryStep', () => {
  const passkeyUsable = true;

  it('is not offered when the account has no recovery code', () => {
    const step = recoveryStep(['totp', 'passkey'], { passkeyUsable });
    expect(step.offered).toBe(false);
    expect(step.openAtOnce).toBe(false);
  });

  it('opens the field at once after an administrator reset (only recovery)', () => {
    expect(recoveryStep(['recovery'], { passkeyUsable })).toEqual({
      offered: true,
      openAtOnce: true,
      prompt: ADMIN_CODE_PROMPT,
    });
  });

  it('is a link beside other second steps', () => {
    for (const methods of [['totp', 'recovery'], ['telegram', 'recovery'], ['passkey', 'recovery']]) {
      expect(recoveryStep(methods, { passkeyUsable })).toEqual({
        offered: true,
        openAtOnce: false,
        prompt: RECOVERY_CODE_PROMPT,
      });
    }
  });

  it('opens at once when the only other step is a passkey this phone cannot use', () => {
    const step = recoveryStep(['passkey', 'recovery'], { passkeyUsable: false });
    expect(step.openAtOnce).toBe(true);
    // Could be a backup code: not the administrator line.
    expect(step.prompt).toBe(RECOVERY_CODE_PROMPT);
  });

  it('keeps the lost-phone line short and plain', () => {
    expect(LOST_PHONE_LINE).toBe('Lost your phone? Ask an administrator to reset your two-factor sign-in.');
  });
});

describe('tidyRecoveryInput', () => {
  it('uppercases and keeps only code characters, dashes and spaces', () => {
    expect(tidyRecoveryInput('abcde-fghjk')).toBe('ABCDE-FGHJK');
    expect(tidyRecoveryInput('ab cd.e!')).toBe('AB CDE');
  });

  it('caps the length', () => {
    expect(tidyRecoveryInput('A'.repeat(40)).length).toBe(14);
  });

  it('gives the shared check what it expects', () => {
    const typed = tidyRecoveryInput('abcde fghjk');
    expect(looksLikeRecoveryCode(typed)).toBe(true);
    expect(normalizeRecoveryCode(typed)).toBe('ABCDEFGHJK');
    expect(looksLikeRecoveryCode(tidyRecoveryInput('abcde'))).toBe(false);
  });
});

describe('recoverySignInNotice', () => {
  it('asks to set up the authenticator again after a temporary code', () => {
    const notice = recoverySignInNotice({ kind: 'admin_reset', remaining: 0, setUpAgain: true });
    expect(notice?.title).toBe('Set up your authenticator app again.');
    expect(notice?.description).toContain('Authenticator App');
  });

  it('warns when two or fewer backup codes are left', () => {
    expect(recoverySignInNotice({ kind: 'backup', remaining: 2, setUpAgain: false })?.title).toBe(
      '2 backup codes left. Make a new set in your profile.',
    );
    expect(recoverySignInNotice({ kind: 'backup', remaining: 1, setUpAgain: false })?.title).toBe(
      '1 backup code left. Make a new set in your profile.',
    );
    expect(recoverySignInNotice({ kind: 'backup', remaining: 0, setUpAgain: false })?.title).toBe(
      'No backup codes left. Make a new set in your profile.',
    );
  });

  it('says nothing with plenty left, or for an answer it does not understand', () => {
    expect(recoverySignInNotice({ kind: 'backup', remaining: 7, setUpAgain: false })).toBeNull();
    expect(recoverySignInNotice(undefined)).toBeNull();
    expect(recoverySignInNotice({ kind: 'other', remaining: 0, setUpAgain: true })).toBeNull();
  });

  it('after a backup code names the day to set up again by (D10)', () => {
    const notice = recoverySignInNotice(
      { kind: 'backup', remaining: 9, setUpAgain: true, setUpBy: '2026-12-19T10:00:00.000Z' },
      () => 'Sat 19',
    );
    expect(notice?.title).toBe('Set up your authenticator app again by Sat 19.');
    expect(notice?.description).toBe('Profile → Security → Manage 2FA → Authenticator App.');
    expect(notice?.duration).toBe(12000);
    const few = recoverySignInNotice(
      { kind: 'backup', remaining: 1, setUpAgain: true, setUpBy: '2026-12-19T10:00:00.000Z' },
      () => 'Sat 19',
    );
    expect(few?.description).toMatch(/^1 backup code left\./);
  });

  it('after the days are over, asks for it now', () => {
    const notice = recoverySignInNotice({ kind: 'backup', remaining: 4, setUpAgain: true, setUpBy: null });
    expect(notice?.title).toBe('Set up your authenticator app again to go on.');
  });
});

describe('backupCodesLeftText', () => {
  it('counts plainly', () => {
    expect(backupCodesLeftText(10)).toBe('10 backup codes left');
    expect(backupCodesLeftText(1)).toBe('1 backup code left');
    expect(backupCodesLeftText(0)).toBe('No backup codes left');
  });
});
