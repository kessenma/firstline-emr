// apps/mobile/src/utils/sessionEnded.ts
//
// What the phone says when the server ended its session (AuthContext.refreshRights).
// The reason comes from the server's 401 `code` (utils/sessionUser.decideRightsRefresh).

import type { SignOutReason } from './sessionUser';

export const SESSION_ENDED_TITLE = 'Signed out';

const EXPIRED = 'Your session has ended. Sign in again to continue.';

const MESSAGES: Record<SignOutReason, string> = {
  expired: EXPIRED,
  signed_out_elsewhere:
    'You were signed out because your password changed or you signed out on all devices. ' +
    'Sign in again to continue.',
  not_approved: 'Your account is no longer approved. Ask an admin if you think this is a mistake.',
  removed: 'This account no longer exists on this server.',
  unknown: EXPIRED,
};

/** The message for a session the server ended; the plain "session has ended" when unsure. */
export function sessionEndedMessage(reason: SignOutReason | null | undefined): string {
  return reason && Object.prototype.hasOwnProperty.call(MESSAGES, reason)
    ? MESSAGES[reason]
    : EXPIRED;
}
