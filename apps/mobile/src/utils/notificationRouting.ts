// apps/mobile/src/utils/notificationRouting.ts
// What a tap opens is decided by utils/notifications/target.ts (targetFor). Left here: the
// push tap's two-factor reset link reader, until push taps go through targetFor too.

/**
 * The person's email in a link to the web admin's Password & 2FA Reset section: '' when the
 * link names no one, null when it is not such a link. RN's URL has no searchParams: read it
 * with a regex.
 */
export function passwordResetLinkEmail(redirectTo: string | null | undefined): string | null {
  if (!redirectTo || !/^\/admin\?(?:.*&)?section=password-reset(?:&|$)/.test(redirectTo)) return null;
  const match = /[?&]email=([^&#]*)/.exec(redirectTo);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1].replace(/\+/g, ' ')).trim();
  } catch {
    return '';
  }
}
