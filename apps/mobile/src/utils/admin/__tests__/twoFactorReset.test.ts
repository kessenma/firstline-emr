import { DemoBlockedError } from '../../demoBlocked';
import {
  NO_SECOND_STEP_HINT,
  RESET_CONFIRM_LABEL,
  RESET_GIVE_CODE_LINE,
  RESET_SELF_NOTE,
  adminErrorText,
  approveExplanation,
  askExplanation,
  hasNoSecondStep,
  isTwoFactorSummary,
  signInLimitLine,
  twoFactorResetMode,
  resetExplanation,
  twoFactorSummaryLines,
} from '../twoFactorReset';

const summary = {
  hasAuthenticator: true,
  passkeyCount: 2,
  telegramSignIn: false,
  backupCodesLeft: 6,
  pendingReset: null,
  isSelf: false,
};

// Admin parity M1b: the web card's sign-in tries line and its "nothing set up" hint.
describe('signInLimitLine', () => {
  const at = (iso: string) => `T(${iso})`;
  it('says nothing with no wrong tries', () => {
    expect(signInLimitLine(undefined, at)).toBeNull();
    expect(signInLimitLine({ failures: 0, waitUntil: null, locked: false }, at)).toBeNull();
  });
  it('uses the web card words for a lock, a wait and plain tries', () => {
    expect(signInLimitLine({ failures: 6, waitUntil: null, locked: true }, at)).toBe(
      'Sign-in is locked after 6 wrong password or code tries in a row.',
    );
    expect(signInLimitLine({ failures: 3, waitUntil: '2026-12-01T10:00:00Z', locked: false }, at)).toBe(
      'Sign-in tries wait until T(2026-12-01T10:00:00Z) after 3 wrong password or code tries in a row.',
    );
    expect(signInLimitLine({ failures: 1, waitUntil: null, locked: false }, at)).toBe(
      '1 wrong password or code try in a row since the last sign-in.',
    );
  });
});

describe('hasNoSecondStep', () => {
  it('is true only with nothing set up and no code waiting', () => {
    const none = { ...summary, hasAuthenticator: false, passkeyCount: 0, backupCodesLeft: 0 };
    expect(hasNoSecondStep(none)).toBe(true);
    expect(hasNoSecondStep(summary)).toBe(false);
    expect(hasNoSecondStep({ ...none, pendingReset: { expiresAt: 'x', createdAt: 'y' } })).toBe(false);
    expect(NO_SECOND_STEP_HINT).toBe(
      'This account has no second step set up. A reset still makes a temporary code.',
    );
  });
});

describe('twoFactorSummaryLines', () => {
  it('says what the person has in a few short lines', () => {
    expect(twoFactorSummaryLines(summary, (iso) => iso)).toEqual([
      'Authenticator app: yes',
      'Passkeys: 2',
      'Telegram sign-in: no',
      'Backup codes left: 6',
    ]);
  });

  it('adds the waiting temporary code with its local end time', () => {
    const lines = twoFactorSummaryLines(
      {
        ...summary,
        hasAuthenticator: false,
        passkeyCount: 0,
        backupCodesLeft: 0,
        pendingReset: { expiresAt: '2026-12-17T10:00:00Z', createdAt: '2026-12-16T10:00:00Z' },
      },
      () => 'Dec 17, 10:00 AM',
    );
    expect(lines[0]).toBe('Authenticator app: no');
    expect(lines[lines.length - 1]).toBe('Temporary code waiting until Dec 17, 10:00 AM');
  });
});

describe('isTwoFactorSummary', () => {
  it('accepts the server answer and refuses others', () => {
    expect(isTwoFactorSummary(summary)).toBe(true);
    expect(isTwoFactorSummary({ ...summary, isSelf: undefined })).toBe(false);
    expect(isTwoFactorSummary(null)).toBe(false);
  });
});

describe('reset wording', () => {
  it('explains what happens, with the 24 hours', () => {
    const text = resetExplanation('Ana Haddad');
    expect(text).toContain("Ana Haddad's authenticator app, passkeys and backup codes stop working");
    expect(text).toContain('signed out everywhere');
    expect(text).toContain('24 hours');
    expect(resetExplanation('  ')).toMatch(/^This person's/);
  });

  it('keeps the fixed lines as agreed', () => {
    expect(RESET_CONFIRM_LABEL).toBe(
      'I confirmed who this person is, in person, on a video call, or on a phone number already on file.',
    );
    expect(RESET_GIVE_CODE_LINE).toBe('Give this code to the person. It is shown only once.');
    expect(RESET_SELF_NOTE).toBe('Ask another administrator to reset your own.');
  });
});

describe('adminErrorText', () => {
  it("takes the server's error out of the raw body adminApi throws", () => {
    const err = new Error(JSON.stringify({ error: "You can't reset your own two-factor sign-in. Ask another administrator." }));
    expect(adminErrorText(err, 'x')).toBe("You can't reset your own two-factor sign-in. Ask another administrator.");
    expect(adminErrorText(new Error('{"message":"Unauthorized access"}'), 'x')).toBe('Unauthorized access');
  });

  it("shows the demo's plain text, or the fallback", () => {
    expect(adminErrorText(new DemoBlockedError(), 'x')).toBe('Not available in the demo');
    expect(adminErrorText(new Error('<html>oops</html>'), 'Try again.')).toBe('Try again.');
    expect(adminErrorText('nope', 'Try again.')).toBe('Try again.');
  });
});

describe('twoFactorResetMode', () => {
  const request = (over: Record<string, unknown>) => ({
    id: 'r',
    status: 'pending' as const,
    requestedBy: { id: 'a', name: 'Omar' },
    decidedBy: null,
    createdAt: '2026-12-16T10:00:00Z',
    decidedAt: null,
    expiresAt: '2026-12-17T10:00:00Z',
    canDecide: false,
    canMakeCode: false,
    ...over,
  });

  it('follows the organization setting', () => {
    expect(twoFactorResetMode(summary)).toBe('reset'); // older server: no policy
    expect(twoFactorResetMode({ ...summary, policy: 'any_admin' })).toBe('reset');
    expect(twoFactorResetMode({ ...summary, policy: 'off' })).toBe('off');
    expect(twoFactorResetMode({ ...summary, policy: 'off', isSelf: true })).toBe('off');
    expect(twoFactorResetMode({ ...summary, isSelf: true })).toBe('self');
    expect(twoFactorResetMode({ ...summary, policy: 'two_admins', request: null })).toBe('ask');
  });

  it('with two administrators, what this administrator can do with the request', () => {
    const two = { ...summary, policy: 'two_admins' as const };
    expect(twoFactorResetMode({ ...two, request: request({ canDecide: true }) })).toBe('decide');
    expect(twoFactorResetMode({ ...two, request: request({}) })).toBe('waiting');
    expect(
      twoFactorResetMode({ ...two, request: request({ status: 'approved', canMakeCode: true }) }),
    ).toBe('makeCode');
    expect(twoFactorResetMode({ ...two, request: request({ status: 'approved' }) })).toBe('waiting');
    for (const status of ['declined', 'expired', 'used'] as const) {
      expect(twoFactorResetMode({ ...two, request: request({ status }) })).toBe('ask');
    }
  });

  it('explains asking and approving, with the 24 hours', () => {
    expect(askExplanation('Ana Haddad')).toContain("Ana Haddad's authenticator app");
    expect(askExplanation('Ana Haddad')).toContain('24 hours');
    expect(approveExplanation('Omar Khalil')).toMatch(/^Omar Khalil confirmed who this person is/);
    expect(approveExplanation(null)).toMatch(/^Another administrator/);
  });
});
