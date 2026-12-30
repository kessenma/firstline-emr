// notificationRouting: a two-factor reset notice (system_notification whose link is the web
// admin's Password & 2FA Reset section) opens that section on the phone, on the person the
// link names (admin parity M1b). Other system notices still open nothing.
import {
  getNotificationActionText,
  getNotificationRoute,
  passwordResetLinkEmail,
} from '../notificationRouting';
import type { Notification } from '../../viewModels/NotificationsViewModel';

const notice = (over: Partial<Notification>): Notification =>
  ({
    id: 'n1',
    type: 'system_notification',
    title: 'Two-factor reset',
    message: 'An administrator asks to reset two-factor sign-in for Ana Haddad.',
    isRead: false,
    createdAt: '2026-12-01T10:00:00Z',
    ...over,
  }) as Notification;

describe('passwordResetLinkEmail', () => {
  it('reads the email the web link names', () => {
    expect(passwordResetLinkEmail('/admin?section=password-reset&email=ana%40example.org')).toBe(
      'ana@example.org',
    );
    expect(passwordResetLinkEmail('/admin?email=a%2Bb%40example.org&section=password-reset')).toBe(
      'a+b@example.org',
    );
  });

  it("gives '' for the section with no person, null for anything else", () => {
    expect(passwordResetLinkEmail('/admin?section=password-reset')).toBe('');
    expect(passwordResetLinkEmail('/admin?section=password-reset&email=%E0%A4%A')).toBe('');
    expect(passwordResetLinkEmail('/admin?section=password-resets&email=a')).toBeNull();
    expect(passwordResetLinkEmail('/missions/abc')).toBeNull();
    expect(passwordResetLinkEmail(null)).toBeNull();
    expect(passwordResetLinkEmail(undefined)).toBeNull();
  });
});

describe('two-factor reset notices', () => {
  it('open Password & 2FA Reset on the person', () => {
    expect(
      getNotificationRoute(notice({ redirectTo: '/admin?section=password-reset&email=ana%40example.org' })),
    ).toEqual({
      tab: 'Admin',
      screen: 'AdminDashboard',
      params: { initialSection: 'pwReset', email: 'ana@example.org' },
    });
  });

  it('open the section alone when the link names no one', () => {
    expect(getNotificationRoute(notice({ redirectTo: '/admin?section=password-reset' }))).toEqual({
      tab: 'Admin',
      screen: 'AdminDashboard',
      params: { initialSection: 'pwReset' },
    });
  });

  it('say where they go, for admins only', () => {
    const n = notice({ redirectTo: '/admin?section=password-reset&email=a%40b.org' });
    expect(getNotificationActionText(n, true)).toBe('Open in Password & 2FA Reset');
    expect(getNotificationActionText(n, false)).toBeNull();
  });

  it('other system notices still open nothing', () => {
    expect(getNotificationRoute(notice({ redirectTo: undefined }))).toBeNull();
    expect(getNotificationRoute(notice({ redirectTo: '/profile' }))).toBeNull();
  });
});
