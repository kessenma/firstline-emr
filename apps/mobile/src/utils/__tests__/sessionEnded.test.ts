import { SESSION_END_CODES } from '@firstline/shared/user';
import { SESSION_ENDED_TITLE, sessionEndHasOwnScreen, sessionEndedMessage } from '../sessionEnded';
import type { SignOutReason } from '../sessionUser';

const EXPIRED = 'Your session has ended. Sign in again to continue.';

describe('sessionEndedMessage', () => {
  it('says why for each reason the server can name', () => {
    expect(sessionEndedMessage('expired')).toBe(EXPIRED);
    expect(sessionEndedMessage('signed_out_elsewhere')).toBe(
      'You were signed out because your password changed or you signed out on all devices. ' +
        'Sign in again to continue.',
    );
    expect(sessionEndedMessage('not_approved')).toBe(
      'Your account is no longer approved. Ask an admin if you think this is a mistake.',
    );
    expect(sessionEndedMessage('removed')).toBe('This account no longer exists on this server.');
  });

  it('falls back to the plain message when the reason is unknown', () => {
    expect(sessionEndedMessage('unknown')).toBe(EXPIRED);
    expect(sessionEndedMessage(null)).toBe(EXPIRED);
    expect(sessionEndedMessage(undefined)).toBe(EXPIRED);
    expect(sessionEndedMessage('toString' as SignOutReason)).toBe(EXPIRED);
  });

  it('has the sentence for an app that is too old for the server', () => {
    expect(sessionEndedMessage('too_old')).toBe('This app is too old for this server. Update the app.');
  });

  it('has a message of its own for every reason the server can name', () => {
    for (const reason of Object.keys(SESSION_END_CODES) as SignOutReason[]) {
      expect(sessionEndedMessage(reason).length).toBeGreaterThan(20);
    }
    const said = (Object.keys(SESSION_END_CODES) as SignOutReason[]).map(sessionEndedMessage);
    expect(new Set(said).size).toBe(said.length);
  });

  it('only "too old" is said on a full screen instead of the alert', () => {
    expect(sessionEndHasOwnScreen('too_old')).toBe(true);
    for (const reason of ['expired', 'removed', 'not_approved', 'signed_out_elsewhere', 'unknown', null, undefined] as const) {
      expect(sessionEndHasOwnScreen(reason)).toBe(false);
    }
  });

  it('keeps the title', () => {
    expect(SESSION_ENDED_TITLE).toBe('Signed out');
  });
});
