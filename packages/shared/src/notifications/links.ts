// packages/shared/src/notifications/links.ts
// Where a notice leads: the web path a sender stores in `notifications.redirectTo` (and the staff
// bot's button). Every sender builds its link here (docs/features/notification-taps/plan.md, D1);
// a guard test in apps/web fails on a `redirectTo:` string written anywhere else. The phone reads
// the same paths (plan D2), so a path changes here or nowhere.
//
// No encoding is added where senders added none before: ids are uuids. Values that can hold
// anything (an email) go through encodeURIComponent, as they always did.
import type { AdminSectionId } from '../admin/constants';
import { anesthesiaSettingsPath } from '../anesthesia/settingsPage';

/** Chart sections a link may open (`?section=`), as the web chart reads them. */
export type PatientLinkSection = 'medications';

export const noticeLinks = {
  /** A patient's chart. */
  patient: (patientId: string): string => `/patient/${patientId}`,
  /** A patient's chart, opened at one section. */
  patientSection: (patientId: string, section: PatientLinkSection): string =>
    `/patient/${patientId}?section=${section}`,
  /** The patient list (a patient message whose chat has no patient yet). */
  patientDashboard: (): string => '/patient-dashboard',
  /** My cases. */
  myCases: (): string => '/my-cases',
  /** Staff chat. */
  messages: (): string => '/messages',
  /** One staff chat thread. */
  messagesThread: (threadId: string): string => `/messages/${threadId}`,
  /** The admin announcements list. */
  adminNotifications: (): string => '/messages/admin-notifications',
  /** The signed-in person's profile. */
  myProfile: (): string => '/my-profile',
  /** Profile, asking the person to set up two-factor sign-in again. */
  myProfileTwoFactorAgain: (): string => '/my-profile?twoFactor=again',
  /** The admin dashboard, no section open. */
  admin: (): string => '/admin',
  /**
   * One admin section by its web id (packages/shared/src/admin/constants.ts), with optional
   * extra query values the section reads (password-reset reads `email`).
   */
  adminSection: (webId: AdminSectionId, extra?: Readonly<Record<string, string>>): string => {
    const rest = Object.entries(extra ?? {})
      .map(([k, v]) => `&${k}=${encodeURIComponent(v)}`)
      .join('');
    return `/admin?section=${webId}${rest}`;
  },
  /** A mission's anesthesia settings page (`org` when there are no missions). */
  anesthesiaSettings: (missionId: string | null | undefined): string => anesthesiaSettingsPath(missionId),
  /** The notifications list. */
  notifications: (): string => '/notifications',
} as const;

export type NoticeLinkName = keyof typeof noticeLinks;

/**
 * Links older servers wrote that the web never served. Rows with them stay in databases for
 * good (plan D2), so the web redirects each one and the phone keeps reading them.
 */
export const LEGACY_NOTICE_LINKS = [
  { form: '/admin/new-signups', now: '/admin?section=new-signups' },
  { form: '/admin/user-feedback', now: '/admin?section=user-feedback' },
  {
    form: '/admin-dashboard?section=profileUpdateRequests&requestId=<id>',
    now: '/admin?section=profile-update-requests',
  },
  { form: '/missions/<missionId>', now: '/my-profile' },
] as const;

/**
 * Where an old link form goes now, or null when the path is not one of them. `search` is the
 * query string with or without its `?`.
 */
export function legacyNoticeRedirect(pathname: string, search = ''): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin/new-signups') return noticeLinks.adminSection('new-signups');
  if (path === '/admin/user-feedback') return noticeLinks.adminSection('user-feedback');
  if (path === '/admin-dashboard') {
    const section = new URLSearchParams(search.replace(/^\?/, '')).get('section');
    return section === 'profileUpdateRequests' ? noticeLinks.adminSection('profile-update-requests') : noticeLinks.admin();
  }
  if (/^\/missions\/[^/]+$/.test(path)) return noticeLinks.myProfile();
  return null;
}
