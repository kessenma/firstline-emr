// What a tap on each kind of notice opens (docs/features/notification-taps, D3), for an admin
// and a non-admin, from a notifications row and from push data (all strings, '' = absent).
//
// TODO(notification-taps Phase 1): once packages/shared/src/notifications (the notice
// catalog, feat/notice-catalog) is on main, iterate the catalog's kinds and samples here
// instead of this fixture list, so a new kind can't ship without a phone answer.
import {
  noticeInputFromData,
  targetActionText,
  targetFor,
  isScreenTarget,
  isSheetTarget,
  type AdminSectionOnPhoneRow,
  type NoticeInput,
  type Target,
} from '../notifications/target';
import { ADMIN_SECTIONS } from '@firstline/shared/admin';

const P = '6f1d2c3b-0000-4000-8000-000000000001';
const M = 'b2a1c0d9-0000-4000-8000-0000000000aa';

const chart = (initialTab?: string): Target =>
  ({ screen: 'PatientChart', params: initialTab ? { patientId: P, initialTab } : { patientId: P } }) as Target;
const myCases: Target = { screen: 'MyCases', params: {} };
const admin = (section?: string, email?: string): Target => ({
  screen: 'AdminSection',
  params: { ...(section ? { section } : {}), ...(email ? { email } : {}) },
});
const adminOnly: Target = { sheet: 'adminOnly' };
const account = (open?: 'twoFactor'): Target => ({
  sheet: 'account',
  full: { screen: 'Profile', params: open ? { open } : {} },
});
const missionSheet = (extra: { missionId?: string; missionName?: string } = {}): Target => ({
  sheet: 'mission',
  ...extra,
  full: { screen: 'Profile', params: { open: 'missions' } },
});
const list: Target = { list: true };

interface Fixture {
  /** The producer (apps/web, producers.md in docs/audits/notifications). */
  name: string;
  row: NoticeInput;
  /** Push data.type when it differs from the row type; null = the kind sends no push. */
  pushType?: string | null;
  /** Extra push data (case-list kind, missionId, day). */
  pushExtra?: Record<string, string>;
  admin: Target;
  staff: Target;
  /** When the push opens something else than the row (push data carries less). */
  pushAdmin?: Target;
  pushStaff?: Target;
}

// Every redirectTo form the server writes (producers.md), old and new.
const FIXTURES: Fixture[] = [
  // alert
  {
    name: 'update-mission (old link /missions/<id>)',
    row: { type: 'alert', redirectTo: `/missions/${M}`, message: 'Mission "Gaza 2026" updated: dates' },
    pushType: 'mission_updated',
    admin: missionSheet({ missionId: M }),
    staff: missionSheet({ missionId: M }),
  },
  {
    name: 'update-mission (new link /my-profile, id in sourceId)',
    row: { type: 'alert', redirectTo: '/my-profile', sourceId: M, message: 'Mission "Gaza 2026" updated: dates' },
    pushType: 'mission_updated',
    admin: missionSheet({ missionId: M, missionName: 'Gaza 2026' }),
    staff: missionSheet({ missionId: M, missionName: 'Gaza 2026' }),
    pushAdmin: missionSheet({ missionId: M }),
    pushStaff: missionSheet({ missionId: M }),
  },
  {
    name: 'feedback (old link /admin/user-feedback)',
    row: { type: 'alert', redirectTo: '/admin/user-feedback' },
    admin: { sheet: 'feedback', full: admin('userFeedback') },
    staff: adminOnly,
  },
  {
    name: 'feedback (new link /admin?section=user-feedback)',
    row: { type: 'alert', redirectTo: '/admin?section=user-feedback' },
    admin: { sheet: 'feedback', full: admin('userFeedback') },
    staff: adminOnly,
  },
  {
    name: 'telegram intake form',
    row: { type: 'alert', category: 'patient_action', patientId: P, redirectTo: `/patient/${P}` },
    admin: chart(),
    staff: chart(),
  },
  {
    name: 'specialty case alert with a patient',
    row: { type: 'alert', category: 'patient_action', patientId: P, redirectTo: `/patient/${P}` },
    pushType: 'notification',
    admin: chart(),
    staff: chart(),
  },
  {
    name: 'specialty case alert without a patient (category from Phase 1)',
    row: { type: 'alert', category: 'patient_action' },
    pushType: 'notification',
    admin: list,
    staff: list,
  },
  {
    name: 'care-team lead conflict',
    row: { type: 'alert', patientId: P, redirectTo: `/patient/${P}` },
    admin: chart(),
    staff: chart(),
  },
  {
    name: 'lead conflict resolved / lead request accepted / declined (no link)',
    row: { type: 'alert', patientId: P },
    admin: chart(),
    staff: chart(),
  },
  {
    name: 'admin POST notification with an outside link',
    row: { type: 'alert', redirectTo: 'https://example.org/page' },
    pushType: null,
    admin: { sheet: 'webOnly', full: { web: 'https://example.org/page' } },
    staff: { sheet: 'webOnly', full: { web: 'https://example.org/page' } },
  },
  // message, missed_call
  {
    name: 'telegram link-patient (message with a patient link)',
    row: { type: 'message', patientId: P, redirectTo: `/patient/${P}` },
    pushType: null,
    admin: chart(),
    staff: chart(),
  },
  {
    name: 'staff chat message',
    row: { type: 'message', category: 'internal_message', redirectTo: '/messages/thread-1', sourceId: 'thread-1' },
    admin: { screen: 'Messages', params: { openThreadId: 'thread-1' } },
    staff: { screen: 'Messages', params: { openThreadId: 'thread-1' } },
  },
  {
    name: 'missed call',
    row: { type: 'missed_call', category: 'missed_call', redirectTo: '/messages' },
    admin: { screen: 'Messages', params: {} },
    staff: { screen: 'Messages', params: {} },
  },
  // new_user_signup
  {
    name: 'signup (old link /admin/new-signups)',
    row: { type: 'new_user_signup', redirectTo: '/admin/new-signups' },
    admin: { sheet: 'newSignups', full: admin('newSignups') },
    staff: adminOnly,
  },
  {
    name: 'signup (new link /admin?section=new-signups)',
    row: { type: 'new_user_signup', redirectTo: '/admin?section=new-signups' },
    admin: { sheet: 'newSignups', full: admin('newSignups') },
    staff: adminOnly,
  },
  {
    name: 'demo seed signup (no link)',
    row: { type: 'new_user_signup' },
    pushType: null,
    admin: { sheet: 'newSignups', full: admin('newSignups') },
    staff: adminOnly,
  },
  // patient_update
  {
    name: 'patient created',
    row: { type: 'patient_update', category: 'patient_action', patientId: P, redirectTo: `/patient/${P}` },
    admin: chart(),
    staff: chart(),
  },
  {
    name: 'prescription cancelled (?section=medications)',
    row: {
      type: 'patient_update',
      category: 'patient_action',
      patientId: P,
      redirectTo: `/patient/${P}?section=medications`,
    },
    admin: chart('medications'),
    staff: chart('medications'),
  },
  {
    name: 'My cases notice with a patient (assigned, moved, cancelled, calls, anesthesia requests)',
    row: { type: 'patient_update', category: 'case_list', patientId: P, redirectTo: '/my-cases' },
    pushType: 'case_list',
    pushExtra: { kind: 'assigned', missionId: M },
    admin: myCases,
    staff: myCases,
  },
  {
    name: 'My cases planner notice (someone asked onto a case): push opens the Theatre list',
    row: { type: 'patient_update', category: 'case_list', patientId: P, redirectTo: '/my-cases' },
    pushType: 'case_list',
    pushExtra: { kind: 'asked', missionId: M, day: '2026-12-30' },
    admin: myCases,
    staff: myCases,
    pushAdmin: { screen: 'TheatreList', params: { missionId: M, day: '2026-12-30' } },
    pushStaff: { screen: 'TheatreList', params: { missionId: M, day: '2026-12-30' } },
  },
  {
    name: 'My cases notice without a patient (room team, day list, sweeps)',
    row: { type: 'patient_update', category: 'case_list', redirectTo: '/my-cases' },
    pushType: 'case_list',
    admin: myCases,
    staff: myCases,
  },
  {
    name: "'now' anesthesia request reached nobody (push type patient_update)",
    row: { type: 'patient_update', category: 'case_list', patientId: P, redirectTo: '/my-cases' },
    admin: myCases,
    staff: myCases,
  },
  {
    name: 'anesthesia lead marked (mission)',
    row: { type: 'patient_update', category: 'case_list', redirectTo: `/anesthesia-settings/${M}` },
    pushType: 'case_list',
    admin: admin('betaFeatures'),
    staff: {
      sheet: 'webOnly',
      webTitle: 'Anesthesia settings',
      webPart: 'missions-management/anesthesia-settings',
      full: { web: `/anesthesia-settings/${M}` },
    },
  },
  {
    name: 'anesthesia lead marked (organization without missions)',
    row: { type: 'patient_update', category: 'case_list', redirectTo: '/anesthesia-settings/org' },
    pushType: 'case_list',
    admin: admin('betaFeatures'),
    staff: {
      sheet: 'webOnly',
      webTitle: 'Anesthesia settings',
      webPart: 'missions-management/anesthesia-settings',
      full: { web: '/anesthesia-settings/org' },
    },
  },
  {
    name: 'demo seed patient notice',
    row: { type: 'patient_update', patientId: P, redirectTo: `/patient/${P}` },
    pushType: null,
    admin: chart(),
    staff: chart(),
  },
  // profile_update_*
  {
    name: 'profile change approved',
    row: { type: 'profile_update_approved', redirectTo: '/my-profile' },
    pushType: null,
    admin: { sheet: 'onboarding' },
    staff: { sheet: 'onboarding' },
  },
  {
    name: 'profile change denied',
    row: { type: 'profile_update_denied', redirectTo: '/my-profile' },
    pushType: null,
    admin: account(),
    staff: account(),
  },
  {
    name: 'profile change request (old link /admin-dashboard?section=profileUpdateRequests)',
    row: {
      type: 'profile_update_request',
      redirectTo: '/admin-dashboard?section=profileUpdateRequests&requestId=r-1',
    },
    pushType: null,
    admin: admin('profileUpdateRequests'),
    staff: adminOnly,
  },
  {
    name: 'profile change request (new link /admin?section=profile-update-requests)',
    row: { type: 'profile_update_request', redirectTo: '/admin?section=profile-update-requests' },
    pushType: null,
    admin: admin('profileUpdateRequests'),
    staff: adminOnly,
  },
  // specialty_no_doctors
  {
    name: 'specialty with no clinicians',
    row: { type: 'specialty_no_doctors', category: 'patient_action', patientId: P, redirectTo: `/patient/${P}` },
    admin: { sheet: 'unassignedPatient', patientId: P, full: chart() },
    staff: { sheet: 'unassignedPatient', patientId: P, full: chart() },
  },
  // system_notification
  {
    name: 'account approved (no link)',
    row: { type: 'system_notification', message: 'Your Firstline account has been approved.' },
    pushType: 'account_approved',
    admin: { sheet: 'onboarding' },
    staff: { sheet: 'onboarding' },
  },
  {
    name: 'mission join request reviewed',
    row: { type: 'system_notification', redirectTo: '/my-profile' },
    pushType: 'mission_request_review',
    admin: account(),
    staff: account(),
  },
  {
    name: 'added to / removed from a mission',
    row: { type: 'system_notification', redirectTo: '/my-profile' },
    pushType: 'mission_member_added',
    admin: account(),
    staff: account(),
  },
  {
    name: 'mission deleted',
    row: { type: 'system_notification', redirectTo: '/my-profile' },
    pushType: 'mission_deleted',
    admin: account(),
    staff: account(),
  },
  {
    name: 'set up two-factor sign-in again',
    row: { type: 'system_notification', redirectTo: '/my-profile?twoFactor=again' },
    admin: account('twoFactor'),
    staff: account('twoFactor'),
  },
  {
    name: '2FA reset asked of a second admin',
    row: { type: 'system_notification', redirectTo: '/admin?section=password-reset&email=ana%40example.org' },
    pushType: 'two_factor_reset_request',
    admin: admin('pwReset', 'ana@example.org'),
    staff: adminOnly,
  },
  {
    name: '2FA reset decided',
    row: { type: 'system_notification', redirectTo: '/admin?section=password-reset&email=ana%40example.org' },
    pushType: 'two_factor_reset_decided',
    admin: admin('pwReset', 'ana@example.org'),
    staff: adminOnly,
  },
  {
    name: '2FA reset policy changed',
    row: { type: 'system_notification', redirectTo: '/admin?section=organization-profile' },
    admin: admin('organizationProfile'),
    staff: adminOnly,
  },
  {
    name: 'staff bot: remind / Telegram connected / /stop / sign-in "Not me"',
    row: { type: 'system_notification', redirectTo: '/my-profile' },
    pushType: null,
    admin: account(),
    staff: account(),
  },
  {
    name: 'command-line key expiring, FHIR handed over or finished, auto-send stuck',
    row: { type: 'system_notification', redirectTo: '/admin' },
    admin: admin(),
    staff: adminOnly,
  },
  {
    name: 'anesthesia drug list / templates changed',
    row: { type: 'system_notification', redirectTo: '/admin?section=beta-features' },
    admin: admin('betaFeatures'),
    staff: adminOnly,
  },
];

// Push-only kinds and phone-local alerts (no notifications row).
const PUSH_ONLY: { name: string; data: Record<string, string>; admin: Target; staff: Target }[] = [
  { name: 'patient message with a patient', data: { type: 'patient_message', patientId: P, redirectTo: '' }, admin: chart(), staff: chart() },
  {
    name: 'patient message without a patient',
    data: { type: 'patient_message', patientId: '', redirectTo: '' },
    admin: { screen: 'Messages', params: {} },
    staff: { screen: 'Messages', params: {} },
  },
  { name: 'admin announcement push', data: { type: 'admin_notification', notificationId: 'a-1' }, admin: list, staff: list },
  { name: 'admin test push', data: { type: 'test' }, admin: list, staff: list },
  { name: 'transcription done (local)', data: { type: 'transcription_complete', patientId: P }, admin: chart(), staff: chart() },
  {
    name: 'My cases draft reminder (local)',
    data: { type: 'case_list', kind: 'draft_unpublished', missionId: M },
    admin: { screen: 'TheatreList', params: { missionId: M } },
    staff: { screen: 'TheatreList', params: { missionId: M } },
  },
  { name: 'push fallback link /notifications', data: { type: 'unknown_kind', redirectTo: '/notifications' }, admin: list, staff: list },
];

// Rows with no redirectTo open what notificationRouting opened before (D2), except where the
// plan says otherwise (marked).
const LEGACY_NO_LINK: { name: string; row: NoticeInput; admin: Target; staff: Target }[] = [
  { name: 'alert with a patient', row: { type: 'alert', patientId: P }, admin: chart(), staff: chart() },
  {
    name: 'alert without a patient (feedback before links)',
    row: { type: 'alert' },
    admin: { sheet: 'feedback', full: admin('userFeedback') },
    staff: list,
  },
  {
    name: 'old mission update (name in the message)',
    row: { type: 'alert', message: 'Mission "Gaza 2025" updated: new hospital' },
    admin: missionSheet({ missionName: 'Gaza 2025' }),
    staff: missionSheet({ missionName: 'Gaza 2025' }),
  },
  { name: 'patient notice with a patient', row: { type: 'patient_update', patientId: P }, admin: chart(), staff: chart() },
  { name: 'patient notice without a patient', row: { type: 'patient_update' }, admin: list, staff: list },
  {
    name: 'specialty with no clinicians',
    row: { type: 'specialty_no_doctors', patientId: P },
    admin: { sheet: 'unassignedPatient', patientId: P, full: chart() },
    staff: { sheet: 'unassignedPatient', patientId: P, full: chart() },
  },
  { name: 'specialty with no clinicians, no patient', row: { type: 'specialty_no_doctors' }, admin: list, staff: list },
  {
    // Changed: a non-admin used to be sent to the Admin tab they don't have (nothing happened).
    name: 'new signup',
    row: { type: 'new_user_signup' },
    admin: { sheet: 'newSignups', full: admin('newSignups') },
    staff: adminOnly,
  },
  { name: 'profile change request', row: { type: 'profile_update_request' }, admin: admin('profileUpdateRequests'), staff: adminOnly },
  { name: 'profile change approved', row: { type: 'profile_update_approved' }, admin: { sheet: 'onboarding' }, staff: { sheet: 'onboarding' } },
  {
    name: 'profile change denied',
    row: { type: 'profile_update_denied' },
    admin: { screen: 'Profile', params: {} },
    staff: { screen: 'Profile', params: {} },
  },
  { name: 'message', row: { type: 'message' }, admin: { screen: 'Messages', params: {} }, staff: { screen: 'Messages', params: {} } },
  { name: 'missed call', row: { type: 'missed_call' }, admin: { screen: 'Messages', params: {} }, staff: { screen: 'Messages', params: {} } },
  // Changed: a system notice without a link is the approval (welcome sheet); it opened nothing.
  { name: 'system notice', row: { type: 'system_notification' }, admin: { sheet: 'onboarding' }, staff: { sheet: 'onboarding' } },
  {
    name: 'announcement',
    row: { type: 'announcement', isAdminNotification: true },
    admin: { sheet: 'announcement' },
    staff: { sheet: 'announcement' },
  },
  {
    name: 'reminder',
    row: { type: 'reminder', isAdminNotification: true },
    admin: { sheet: 'announcement' },
    staff: { sheet: 'announcement' },
  },
];

const ADMIN = { isAdmin: true };
const STAFF = { isAdmin: false };

/** A row as the push gateway sends it: every value a string, '' for a missing one (G2). */
function asPush(f: Fixture): Record<string, string> {
  return {
    type: f.pushType ?? f.row.type ?? '',
    notificationId: 'n-1',
    patientId: (f.row.patientId as string) ?? '',
    redirectTo: (f.row.redirectTo as string) ?? '',
    ...(f.row.sourceId ? { sourceId: f.row.sourceId as string } : {}),
    ...(f.pushExtra ?? {}),
  };
}

describe('targetFor: every kind the server sends', () => {
  describe.each(FIXTURES)('$name', (f) => {
    it('from the row, admin', () => expect(targetFor(f.row, ADMIN)).toEqual(f.admin));
    it('from the row, non-admin', () => expect(targetFor(f.row, STAFF)).toEqual(f.staff));
    if (f.pushType !== null) {
      it('from push strings, admin', () =>
        expect(targetFor(noticeInputFromData(asPush(f)), ADMIN)).toEqual(f.pushAdmin ?? f.admin));
      it('from push strings, non-admin', () =>
        expect(targetFor(noticeInputFromData(asPush(f)), STAFF)).toEqual(f.pushStaff ?? f.staff));
    }
  });

  describe.each(PUSH_ONLY)('push only: $name', (f) => {
    it('admin', () => expect(targetFor(noticeInputFromData(f.data), ADMIN)).toEqual(f.admin));
    it('non-admin', () => expect(targetFor(noticeInputFromData(f.data), STAFF)).toEqual(f.staff));
  });

  describe.each(LEGACY_NO_LINK)('row without a link: $name', (f) => {
    it('admin', () => expect(targetFor(f.row, ADMIN)).toEqual(f.admin));
    it('non-admin', () => expect(targetFor(f.row, STAFF)).toEqual(f.staff));
    it('the same from push strings', () => {
      const data = { type: String(f.row.type), patientId: (f.row.patientId as string) ?? '', redirectTo: '' };
      if (f.row.message || f.row.isAdminNotification) return; // pushes carry neither
      expect(targetFor(noticeInputFromData(data), ADMIN)).toEqual(f.admin);
      expect(targetFor(noticeInputFromData(data), STAFF)).toEqual(f.staff);
    });
  });
});

describe('targetFor: rules that hold for every kind', () => {
  const all: { name: string; input: NoticeInput }[] = [
    ...FIXTURES.flatMap((f) => [
      { name: `${f.name} (row)`, input: f.row },
      { name: `${f.name} (push)`, input: noticeInputFromData(asPush(f)) },
    ]),
    ...PUSH_ONLY.map((f) => ({ name: f.name, input: noticeInputFromData(f.data) })),
    ...LEGACY_NO_LINK.map((f) => ({ name: f.name, input: f.row })),
  ];

  const screensOf = (t: Target): Target[] => (isSheetTarget(t) && t.full ? [t, ...screensOf(t.full)] : [t]);

  it.each(all)('a non-admin is never sent to the Admin tab: $name', ({ input }) => {
    for (const t of screensOf(targetFor(input, STAFF))) {
      expect(isScreenTarget(t) && t.screen === 'AdminSection').toBe(false);
    }
  });

  it.each(all)("a sheet's button never opens another sheet: $name", ({ input }) => {
    for (const ctx of [ADMIN, STAFF]) {
      const t = targetFor(input, ctx);
      if (isSheetTarget(t) && t.full) expect(isSheetTarget(t.full)).toBe(false);
    }
  });

  it.each(all)('a webOnly sheet always has its Open on the web link: $name', ({ input }) => {
    for (const ctx of [ADMIN, STAFF]) {
      const t = targetFor(input, ctx);
      if (isSheetTarget(t) && t.sheet === 'webOnly') expect(t.full && 'web' in t.full).toBe(true);
    }
  });
});

describe('admin sections follow onPhone (D6)', () => {
  const withProfileOnWeb: AdminSectionOnPhoneRow[] = ADMIN_SECTIONS.map((s) =>
    s.id === 'organization-profile' ? { ...s, onPhone: 'none' } : s,
  );

  it('a section the phone has opens there', () => {
    expect(targetFor({ type: 'system_notification', redirectTo: '/admin?section=organization-profile' }, ADMIN)).toEqual(
      admin('organizationProfile'),
    );
  });

  it('a section only the web has opens the web sheet, named', () => {
    expect(
      targetFor(
        { type: 'system_notification', redirectTo: '/admin?section=organization-profile' },
        { isAdmin: true, adminSectionsOnPhone: withProfileOnWeb },
      ),
    ).toEqual({
      sheet: 'webOnly',
      webTitle: 'Organization Profile',
      full: { web: '/admin?section=organization-profile' },
    });
  });

  it('data exchange (not on the phone) opens the web sheet', () => {
    expect(targetFor({ type: 'system_notification', redirectTo: '/admin?section=data-exchange' }, ADMIN)).toEqual({
      sheet: 'webOnly',
      webTitle: 'Data Exchange',
      full: { web: '/admin?section=data-exchange' },
    });
  });

  it('a section id nobody knows opens the web admin at it, never nothing', () => {
    expect(targetFor({ type: 'system_notification', redirectTo: '/admin?section=no-such-thing' }, ADMIN)).toEqual({
      sheet: 'webOnly',
      full: { web: '/admin?section=no-such-thing' },
    });
  });

  it('the anesthesia lead notice goes to the web when Beta features leave the phone', () => {
    const noBeta = ADMIN_SECTIONS.map((s) => (s.id === 'beta-features' ? { ...s, onPhone: 'none' as const } : s));
    const t = targetFor(
      { type: 'patient_update', redirectTo: `/anesthesia-settings/${M}` },
      { isAdmin: true, adminSectionsOnPhone: noBeta },
    );
    expect(t).toMatchObject({ sheet: 'webOnly', full: { web: `/anesthesia-settings/${M}` } });
  });
});

describe('admin notices: their button goes through the router', () => {
  const notice = (actionUrl?: string): NoticeInput => ({ type: 'announcement', isAdminNotification: true, actionUrl });

  it.each([
    ['/my-cases', myCases],
    [`/patient/${P}`, chart()],
    ['/messages/thread-9', { screen: 'Messages', params: { openThreadId: 'thread-9' } }],
    ['/profile', { screen: 'Profile', params: {} }],
    ['/profile?section=security', { screen: 'Profile', params: { open: 'twoFactor' } }],
    ['/my-profile', { screen: 'Profile', params: {} }],
    ['/admin?section=beta-features', admin('betaFeatures')],
    ['/admin?section=new-signups', admin('newSignups')],
    [`/missions/${M}`, { screen: 'Profile', params: { open: 'missions' } }],
    ['https://example.org/agenda', { web: 'https://example.org/agenda' }],
    ['/some/web/page', { web: '/some/web/page' }],
    ['/notifications', list],
  ] as [string, Target][])('%s', (url, full) => {
    expect(targetFor(notice(url), ADMIN)).toEqual({ sheet: 'announcement', full });
  });

  it('an admin link for a non-admin: the button says admins only', () => {
    expect(targetFor(notice('/admin?section=beta-features'), STAFF)).toEqual({ sheet: 'announcement', full: adminOnly });
  });

  it('no link: no button', () => {
    expect(targetFor(notice(undefined), STAFF)).toEqual({ sheet: 'announcement' });
    expect(targetFor({ type: 'alert', isAdminNotification: true, actionUrl: '' }, STAFF)).toEqual({ sheet: 'announcement' });
  });
});

describe('telegram go-links (kind + path from /api/staff-bot/go)', () => {
  it('a patient message with only a patient-list path falls back on its type', () => {
    expect(targetFor({ type: 'patient_message', redirectTo: '/patient-dashboard' }, STAFF)).toEqual({
      screen: 'Messages',
      params: {},
    });
  });
  it('an admin announcement path opens the list', () => {
    expect(targetFor({ type: 'admin_notification', redirectTo: '/messages/admin-notifications' }, STAFF)).toEqual(list);
  });
  it('the default path /notifications lets the type decide', () => {
    expect(targetFor({ type: 'patient_update', patientId: P, redirectTo: '/notifications' }, STAFF)).toEqual(chart());
  });
  it("an absolute link to this server's own page routes like its path", () => {
    expect(
      targetFor({ type: 'alert', redirectTo: `https://clinic.example.org/patient/${P}` }, {
        isAdmin: false,
        serverBase: 'https://clinic.example.org/',
      }),
    ).toEqual(chart());
  });
});

describe('push strings', () => {
  it("'' counts as absent", () => {
    expect(targetFor(noticeInputFromData({ type: 'patient_update', patientId: '', redirectTo: '' }), STAFF)).toEqual(list);
    expect(targetFor(noticeInputFromData({ type: 'alert', patientId: '  ', redirectTo: '' }), ADMIN)).toEqual({
      sheet: 'feedback',
      full: admin('userFeedback'),
    });
  });
  it('values that are not strings are dropped', () => {
    expect(noticeInputFromData({ type: 'patient_update', patientId: { id: P } as unknown as string })).toEqual({
      type: 'patient_update',
    });
    expect(noticeInputFromData(null)).toEqual({});
  });
  it('an empty push opens the list', () => {
    expect(targetFor(noticeInputFromData({}), ADMIN)).toEqual(list);
  });
});

describe('targetActionText: the card says what a tap opens', () => {
  it.each([
    [{ type: 'system_notification', redirectTo: '/admin?section=password-reset&email=a%40b.org' }, true, 'Open in Password & 2FA Reset'],
    [{ type: 'system_notification', redirectTo: '/admin?section=password-reset&email=a%40b.org' }, false, null],
    [{ type: 'new_user_signup', redirectTo: '/admin/new-signups' }, true, 'Review signups'],
    [{ type: 'specialty_no_doctors', patientId: P }, false, 'View unassigned patient'],
    [{ type: 'profile_update_approved' }, false, 'Get started'],
    [{ type: 'profile_update_denied', redirectTo: '/my-profile' }, false, 'View profile'],
    [{ type: 'profile_update_request' }, true, 'Open in Profile Update Requests'],
    [{ type: 'patient_update', patientId: P, redirectTo: `/patient/${P}` }, false, 'View patient'],
    [{ type: 'patient_update', redirectTo: '/my-cases' }, false, 'Open My cases'],
    [{ type: 'message', redirectTo: '/messages/t' }, false, 'Open the chat'],
    [{ type: 'message' }, false, 'View messages'],
    [{ type: 'missed_call', redirectTo: '/messages' }, false, 'Call back'],
    [{ type: 'alert', redirectTo: '/admin/user-feedback' }, true, 'View feedback'],
    [{ type: 'alert', redirectTo: `/missions/${M}` }, false, 'View mission'],
    [{ type: 'system_notification', redirectTo: '/my-profile?twoFactor=again' }, false, 'Set up two-factor sign-in'],
    [{ type: 'system_notification', redirectTo: '/my-profile' }, false, 'View profile'],
    [{ type: 'patient_update', redirectTo: '/anesthesia-settings/org' }, false, 'Open on the web'],
    [{ type: 'patient_update', redirectTo: '/anesthesia-settings/org' }, true, 'Open in Beta Features'],
    [{ type: 'system_notification', redirectTo: '/admin' }, true, 'Open the admin dashboard'],
    [{ type: 'announcement', isAdminNotification: true }, false, null],
    [{ type: 'announcement', isAdminNotification: true, actionUrl: '/my-cases' }, false, 'View details'],
    [{ type: 'patient_update' }, false, null],
  ] as [NoticeInput, boolean, string | null][])('%j (admin: %s) -> %s', (input, isAdmin, text) => {
    expect(targetActionText(targetFor(input, { isAdmin }), input)).toBe(text);
  });
});
