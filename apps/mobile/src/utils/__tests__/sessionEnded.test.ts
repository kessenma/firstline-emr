import { SESSION_ENDED_TITLE, sessionEndedMessage } from '../sessionEnded';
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

  it('keeps the title', () => {
    expect(SESSION_ENDED_TITLE).toBe('Signed out');
  });
});
