// apps/mobile/src/utils/notificationRouting.ts
// What a tap opens is decided by utils/notifications/target.ts (targetFor). Left here until
// the sheet host replaces NotificationSheetRouter: its route type and mission helpers.

import type { Notification } from '../viewModels/NotificationsViewModel';

export type NotificationRoute =
  | {
      tab: 'Dashboard';
      screen: 'PatientChart';
      params: { patientId: string; returnTo?: string };
    }
  | {
      tab: 'Admin';
      screen: 'AdminDashboard';
      params: { initialSection: string; email?: string };
    }
  | { tab: 'Profile' }
  | { tab: 'Messages'; params?: { openThreadId?: string } }
  | null;

/** Check if this alert notification is a mission update */
export function isMissionNotification(notification: Notification): boolean {
  if (notification.type !== 'alert') return false;
  // New notifications: redirectTo set by backend
  if (notification.redirectTo?.startsWith('/missions/')) return true;
  // Legacy notifications: message pattern from update-mission route
  if (notification.message?.startsWith('Mission "')) return true;
  return false;
}

/** Extract missionId from redirectTo like "/missions/abc-123" */
export function getMissionIdFromNotification(
  notification: Notification,
): string | null {
  if (
    notification.type === 'alert' &&
    notification.redirectTo?.startsWith('/missions/')
  ) {
    return notification.redirectTo.replace('/missions/', '');
  }
  return null;
}

/** Extract mission name from legacy message like 'Mission "Gaza 2025" updated: ...' */
export function getMissionNameFromNotification(
  notification: Notification,
): string | null {
  const match = notification.message?.match(/^Mission "([^"]+)"/);
  return match?.[1] ?? null;
}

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
