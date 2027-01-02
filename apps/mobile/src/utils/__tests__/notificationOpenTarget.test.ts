// openTarget: how each target is opened (D7: screens remember they came from a notice).
import { openTarget, webAddress, type OpenTargetDeps } from '../notifications/openTarget';
import type { Target } from '../notifications/target';

function deps(over: Partial<OpenTargetDeps> = {}) {
  const calls: unknown[][] = [];
  const d: OpenTargetDeps = {
    navigate: (...a) => void calls.push(['navigate', ...a]),
    openWeb: (url) => void calls.push(['web', url]),
    serverBase: 'https://clinic.example.org/',
    now: () => 7,
    ...over,
  };
  return { d, calls };
}

describe('openTarget', () => {
  it.each<[Target, unknown[]]>([
    [
      { screen: 'PatientChart', params: { patientId: 'p', initialTab: 'medications' } },
      ['navigate', 'Dashboard', { screen: 'PatientChart', params: { patientId: 'p', initialTab: 'medications', fromNotification: true }, initial: false }],
    ],
    [
      { screen: 'MyCases', params: {} },
      ['navigate', 'Dashboard', { screen: 'MyCases', params: { fromNotification: true }, initial: false }],
    ],
    [
      { screen: 'TheatreList', params: { missionId: 'm', day: '2026-12-30' } },
      ['navigate', 'Dashboard', { screen: 'TheatreList', params: { missionId: 'm', day: '2026-12-30', fromNotification: true }, initial: false }],
    ],
    [
      { screen: 'AnesthesiaSettings', params: { missionId: 'm' } },
      ['navigate', 'Dashboard', { screen: 'AnesthesiaSettings', params: { missionId: 'm', fromNotification: true }, initial: false }],
    ],
    [
      { screen: 'Messages', params: { openThreadId: 't' } },
      ['navigate', 'Messages', { openThreadId: 't', fromNotification: true, at: 7 }],
    ],
    [
      { screen: 'AdminSection', params: { section: 'pwReset', email: 'a@b.org' } },
      ['navigate', 'Admin', { screen: 'AdminDashboard', params: { initialSection: 'pwReset', email: 'a@b.org', fromNotification: true, at: 7 } }],
    ],
    [
      { screen: 'AdminSection', params: {} },
      ['navigate', 'Admin', { screen: 'AdminDashboard', params: { fromNotification: true, at: 7 } }],
    ],
    [{ screen: 'Profile', params: { open: 'twoFactor' } }, ['navigate', 'Profile', { screen: 'ProfileMain', params: { open: 'twoFactor', at: 7 } }]],
    [{ list: true }, ['navigate', 'Notifications']],
    [{ web: '/anesthesia-settings/org' }, ['web', 'https://clinic.example.org/anesthesia-settings/org']],
    [{ web: 'https://example.org/x' }, ['web', 'https://example.org/x']],
  ])('%j', (target, call) => {
    const { d, calls } = deps();
    openTarget(target, d);
    expect(calls).toEqual([call]);
  });

  it('a sheet opens in the host when the Notifications tab asks', () => {
    const opened: unknown[] = [];
    const { d, calls } = deps({ openSheet: (t, n) => void opened.push([t, n]) });
    openTarget({ sheet: 'account' }, d, { message: 'hi' });
    expect(calls).toEqual([]);
    expect(opened).toEqual([[{ sheet: 'account' }, { message: 'hi' }]]);
  });

  it('a sheet from outside the tab (a push) opens the tab, which shows it', () => {
    const { d, calls } = deps();
    openTarget({ sheet: 'onboarding' }, d, { message: 'Approved', notificationId: 'n' });
    expect(calls).toEqual([
      ['navigate', 'Notifications', { noticeSheet: { target: { sheet: 'onboarding' }, notice: { message: 'Approved', notificationId: 'n' } }, at: 7 }],
    ]);
  });
});

describe('webAddress', () => {
  it('puts server paths on the server and keeps full addresses', () => {
    expect(webAddress('/admin?section=data-exchange', 'https://s.org/')).toBe('https://s.org/admin?section=data-exchange');
    expect(webAddress('page', 'https://s.org')).toBe('https://s.org/page');
    expect(webAddress('https://x.org/a', null)).toBe('https://x.org/a');
    expect(webAddress('/a', '')).toBeNull();
  });
});
