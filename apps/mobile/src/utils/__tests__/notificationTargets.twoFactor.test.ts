// A two-factor reset notice (system_notification whose link is the web admin's Password &
// 2FA Reset section) opens that section on the phone, on the person the link names (admin
// parity M1b). The tap is decided by targetFor (utils/notifications/target.ts).
import { parseNoticeLink } from '../notifications/linkParse';
import { targetActionText, targetFor } from '../notifications/target';
import { noticeLinks } from '@firstline/shared/notifications';

const resetLink = (email?: string) => noticeLinks.adminSection('password-reset', email ? { email } : undefined);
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

// (passwordResetLinkEmail's cases, now read by linkParse.)
describe('the person in a Password & 2FA Reset link', () => {
  const email = (link: string | null | undefined) => {
    const parsed = parseNoticeLink(link);
    return parsed?.kind === 'admin' && parsed.section === 'password-reset' ? (parsed.email ?? '') : null;
  };

  it('reads the email the web link names', () => {
    expect(email('/admin?section=password-reset&email=ana%40example.org')).toBe('ana@example.org');
    expect(email('/admin?email=a%2Bb%40example.org&section=password-reset')).toBe('a+b@example.org');
  });

  it("gives '' for the section with no person, null for anything else", () => {
    expect(email('/admin?section=password-reset')).toBe('');
    expect(email('/admin?section=password-reset&email=%E0%A4%A')).toBe('');
    expect(email('/admin?section=password-resets&email=a')).toBeNull();
    expect(email('/missions/abc')).toBeNull();
    expect(email(null)).toBeNull();
    expect(email(undefined)).toBeNull();
  });
});

describe('two-factor reset notices', () => {
  it('open Password & 2FA Reset on the person', () => {
    expect(
      targetFor(notice({ redirectTo: resetLink('ana@example.org') }), { isAdmin: true }),
    ).toEqual({ screen: 'AdminSection', params: { section: 'pwReset', email: 'ana@example.org' } });
  });

  it('open the section alone when the link names no one', () => {
    expect(targetFor(notice({ redirectTo: resetLink() }), { isAdmin: true })).toEqual({
      screen: 'AdminSection',
      params: { section: 'pwReset' },
    });
  });

  it('say where they go, for admins only', () => {
    const n = notice({ redirectTo: resetLink('a@b.org') });
    expect(targetActionText(targetFor(n, { isAdmin: true }), n)).toBe('Open in Password & 2FA Reset');
    expect(targetActionText(targetFor(n, { isAdmin: false }), n)).toBeNull();
  });

  it('reach a former admin as "admins only", never the Admin tab', () => {
    const n = notice({ redirectTo: resetLink('a@b.org') });
    expect(targetFor(n, { isAdmin: false })).toEqual({ sheet: 'adminOnly' });
  });
});
