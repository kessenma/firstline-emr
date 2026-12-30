// linkParse: every web path form the server writes, old and new (D2), read without `URL`.
import { parseNoticeLink, presentString, queryParam } from '../notifications/linkParse';

const P = '6f1d2c3b-0000-4000-8000-000000000001';

describe('parseNoticeLink', () => {
  it.each([
    [`/patient/${P}`, { kind: 'patient', patientId: P }],
    [`/patient/${P}?section=medications`, { kind: 'patient', patientId: P, section: 'medications' }],
    [`/patient/${P}/`, { kind: 'patient', patientId: P }],
    ['/messages', { kind: 'messages' }],
    ['/messages/thread-1', { kind: 'messages', threadId: 'thread-1' }],
    ['/messages/admin-notifications', { kind: 'adminNotices' }],
    ['/my-cases', { kind: 'myCases' }],
    ['/my-profile', { kind: 'profile', twoFactorAgain: false }],
    ['/my-profile?twoFactor=again', { kind: 'profile', twoFactorAgain: true }],
    ['/profile', { kind: 'profile', twoFactorAgain: false }],
    ['/profile?section=security', { kind: 'profile', twoFactorAgain: true }],
    ['/admin', { kind: 'admin' }],
    ['/admin?section=beta-features', { kind: 'admin', section: 'beta-features' }],
    [
      '/admin?section=password-reset&email=ana%40example.org',
      { kind: 'admin', section: 'password-reset', email: 'ana@example.org' },
    ],
    [
      '/admin?email=a%2Bb%40example.org&section=password-reset',
      { kind: 'admin', section: 'password-reset', email: 'a+b@example.org' },
    ],
    ['/admin?section=password-reset&email=%E0%A4%A', { kind: 'admin', section: 'password-reset' }],
    ['/admin/new-signups', { kind: 'admin', section: 'new-signups' }],
    ['/admin/user-feedback', { kind: 'admin', section: 'user-feedback' }],
    ['/admin?section=new-signups', { kind: 'admin', section: 'new-signups' }],
    [
      '/admin-dashboard?section=profileUpdateRequests&requestId=r-1',
      { kind: 'admin', section: 'profileUpdateRequests', requestId: 'r-1' },
    ],
    ['/missions/m-1', { kind: 'mission', missionId: 'm-1' }],
    ['/anesthesia-settings/m-1', { kind: 'anesthesiaSettings', scope: 'm-1', path: '/anesthesia-settings/m-1' }],
    ['/anesthesia-settings/org', { kind: 'anesthesiaSettings', scope: 'org', path: '/anesthesia-settings/org' }],
    ['/notifications', { kind: 'notifications' }],
    ['/patient-dashboard', { kind: 'patientDashboard' }],
    ['https://example.org/x', { kind: 'web', url: 'https://example.org/x' }],
    ['/some/page?x=1#top', { kind: 'unknown', path: '/some/page?x=1' }],
    ['/patient/', { kind: 'unknown', path: '/patient/' }],
    ['/patient/a/b', { kind: 'unknown', path: '/patient/a/b' }],
    ['/admin/a/b', { kind: 'unknown', path: '/admin/a/b' }],
    ['patient/x', { kind: 'unknown', path: '/patient/x' }],
  ])('%s', (raw, expected) => {
    expect(parseNoticeLink(raw)).toEqual(expected);
  });

  it('no link: null, empty, blank, not a string', () => {
    expect(parseNoticeLink(undefined)).toBeNull();
    expect(parseNoticeLink(null)).toBeNull();
    expect(parseNoticeLink('')).toBeNull();
    expect(parseNoticeLink('   ')).toBeNull();
    expect(parseNoticeLink(42)).toBeNull();
  });

  it("an absolute link to the signed-in server's own page reads as its path", () => {
    expect(parseNoticeLink('https://clinic.example.org/my-cases', 'https://clinic.example.org')).toEqual({
      kind: 'myCases',
    });
    expect(parseNoticeLink('https://CLINIC.example.org/messages/t', 'https://clinic.example.org/')).toEqual({
      kind: 'messages',
      threadId: 't',
    });
    // Another host stays a web link, also one that only starts like the server.
    expect(parseNoticeLink('https://clinic.example.org.evil.test/my-cases', 'https://clinic.example.org')).toEqual({
      kind: 'web',
      url: 'https://clinic.example.org.evil.test/my-cases',
    });
  });
});

describe('presentString / queryParam', () => {
  it("treat '' and blanks as absent", () => {
    expect(presentString('')).toBeUndefined();
    expect(presentString('  ')).toBeUndefined();
    expect(presentString(' a ')).toBe('a');
    expect(presentString(undefined)).toBeUndefined();
  });
  it('read one parameter, decoded', () => {
    expect(queryParam('a=1&section=x%20y', 'section')).toBe('x y');
    expect(queryParam('subsection=x', 'section')).toBeUndefined();
    expect(queryParam('section=', 'section')).toBeUndefined();
  });
});
