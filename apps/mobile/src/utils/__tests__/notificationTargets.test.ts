// What a tap on each kind of notice opens (docs/features/notification-taps, D3), for an admin
// and a non-admin, from a notifications row and from push data (all strings, '' = absent).
// The kinds come from the shared catalog (@firstline/shared/notifications, plan D1): every
// kind's sample must open what its `opens` says, so a new kind can't ship without a phone answer.
// Old link forms (LEGACY_NOTICE_LINKS) and rows without a link are tested below it.
import {
  LEGACY_NOTICE_LINKS,
  NOTICE_KIND_IDS,
  SAMPLE_IDS,
  noticeKind,
  noticeLink,
  noticeLinks,
  type NoticeKindId,
  type NoticeOpens,
} from '@firstline/shared/notifications';
import { ADMIN_SECTIONS } from '@firstline/shared/admin';
import { SETTINGS_PAGE_TITLE } from '@firstline/shared/anesthesia';
import { modulesOn } from '@firstline/shared/modules';
import {
  noticeInputFromData,
  targetActionText,
  targetFor,
  isScreenTarget,
  isSheetTarget,
  isWebTarget,
  type AdminSectionOnPhoneRow,
  type NoticeInput,
  type Target,
} from '../notifications/target';

const P = SAMPLE_IDS.patient;
const M = SAMPLE_IDS.mission;
const ADMIN = { isAdmin: true };
const STAFF = { isAdmin: false };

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
const missionSheet = (extra: { missionId?: string; missionLinkId?: string; missionName?: string } = {}): Target => ({
  sheet: 'mission',
  ...extra,
  full: { screen: 'Profile', params: { open: 'missions' } },
});
const list: Target = { list: true };

// ── The catalog ─────────────────────────────────────────────────────────────────────────────

/** Kinds the tap router never sees: a call rings through CallKit, a stopped ring is silent. */
const NOT_TAPPED: NoticeOpens[] = ['screen:Call', 'none'];

/** What a non-admin gets for an admin's target: the admins-only sheet (plan D5). */
const ADMIN_ONLY_OPENS: NoticeOpens[] = ['screen:AdminSection', 'sheet:newSignups', 'sheet:feedback'];

/** What a kind opens for this person, as the catalog says it. */
function expectedOpens(id: NoticeKindId, isAdmin: boolean): NoticeOpens | 'sheet:adminOnly' {
  const k = noticeKind(id);
  if (isAdmin) return k.opensForAdmins ?? k.opens;
  return ADMIN_ONLY_OPENS.includes(k.opens) ? 'sheet:adminOnly' : k.opens;
}

/**
 * The catalog has no field for "the row carries a patient": a kind that opens the chart has
 * one (care_team.lead_conflict_resolved and the lead request answers store a patientId but no
 * link), so its sample gets the sample patient.
 */
function samplePatient(id: NoticeKindId): string | undefined {
  const k = noticeKind(id);
  const fromParams = (k.sample.params as { patientId?: string }).patientId;
  if (fromParams) return fromParams;
  return k.opens === 'screen:PatientChart' || k.opens === 'sheet:unassignedPatient' ? P : undefined;
}

/** The kind's sample as a notifications row (or an admin_notifications row). */
function rowOf(id: NoticeKindId): NoticeInput | null {
  const k = noticeKind(id);
  if (k.store === 'admin_notifications') return { type: 'announcement', isAdminNotification: true, message: k.sample.message };
  if (k.store !== 'notifications' || !k.rowType) return null;
  return {
    type: k.rowType,
    redirectTo: k.link ? k.link(k.sample.params) : undefined,
    patientId: samplePatient(id),
    category: k.category,
    message: k.sample.message,
  };
}

/** The kind's sample as push data (strings; the alert's text is read as `message`, as the tap does). */
function pushOf(id: NoticeKindId): Record<string, string> | null {
  const k = noticeKind(id);
  if (!k.pushDataType) return null;
  const link = k.link ? k.link(k.sample.params) : undefined;
  const data: Record<string, string> = {
    type: k.pushDataType,
    notificationId: 'n-1',
    redirectTo: link ?? '',
    patientId: samplePatient(id) ?? '',
    message: k.sample.message,
  };
  // My cases and anesthesia pushes carry pushData.kind (the part after the dot) and the mission.
  if (k.pushDataType === 'case_list') {
    data.kind = id.split('.')[1];
    data.missionId = M;
  }
  // Mission notices carry the mission (update-mission, assign-mission-members, delete-mission).
  if (id.startsWith('mission.')) data.missionId = M;
  return data;
}

/** Whether a target is what `opens` says. */
function matches(t: Target, opens: NoticeOpens | 'sheet:adminOnly', from: 'row' | 'push'): boolean {
  if (opens === 'list') return 'list' in t;
  if (opens === 'web') return isSheetTarget(t) && t.sheet === 'webOnly' && !!t.full && isWebTarget(t.full);
  const [what, name] = opens.split(':');
  if (what === 'sheet') return isSheetTarget(t) && t.sheet === name;
  if (!isScreenTarget(t)) return false;
  // A planner's My cases push opens that day's Theatre list (utils/myCases/noticeTarget.ts).
  if (name === 'MyCases' && from === 'push') return t.screen === 'MyCases' || t.screen === 'TheatreList';
  return t.screen === name;
}

/** The sheet's button: a sheet the catalog names must lead on to the screen its plan row says. */
const SHEET_BUTTONS: Partial<Record<string, (t: Target) => boolean>> = {
  newSignups: (t) => JSON.stringify(t) === JSON.stringify(admin('newSignups')),
  feedback: (t) => JSON.stringify(t) === JSON.stringify(admin('userFeedback')),
  unassignedPatient: (t) => isScreenTarget(t) && t.screen === 'PatientChart',
  mission: (t) => isScreenTarget(t) && t.screen === 'Profile' && t.params.open === 'missions',
  account: (t) => isScreenTarget(t) && t.screen === 'Profile',
};

const TAPPED = NOTICE_KIND_IDS.filter((id) => !NOT_TAPPED.includes(noticeKind(id).opens));

describe('targetFor: every kind in the notice catalog', () => {
  it('covers the catalog (sanity check)', () => {
    expect(NOTICE_KIND_IDS.length).toBeGreaterThanOrEqual(60);
    expect(TAPPED.length).toBe(NOTICE_KIND_IDS.length - 2);
  });

  describe.each(TAPPED)('%s', (id) => {
    const row = rowOf(id);
    const push = pushOf(id);
    for (const [who, ctx] of [['admin', ADMIN], ['non-admin', STAFF]] as const) {
      const opens = expectedOpens(id, ctx.isAdmin);
      if (row) {
        it(`from the row, ${who}: ${opens}`, () => {
          const t = targetFor(row, ctx);
          expect({ opens, target: t, ok: matches(t, opens, 'row') }).toMatchObject({ ok: true });
          const button = isSheetTarget(t) ? SHEET_BUTTONS[t.sheet] : undefined;
          if (button) expect(t).toHaveProperty('full', expect.anything());
          if (button && isSheetTarget(t) && t.full) expect(button(t.full)).toBe(true);
        });
      }
      if (push) {
        it(`from push strings, ${who}: ${opens}`, () => {
          const t = targetFor(noticeInputFromData(push), ctx);
          expect({ opens, target: t, ok: matches(t, opens, 'push') }).toMatchObject({ ok: true });
        });
      }
    }
  });

  // The exact answers for a few kinds whose details matter (section, thread, tab, 2FA, email).
  it.each<[NoticeKindId, Target, Target]>([
    ['admin.new_signup', { sheet: 'newSignups', full: admin('newSignups') }, adminOnly],
    ['admin.feedback', { sheet: 'feedback', full: admin('userFeedback') }, adminOnly],
    ['admin.profile_update_request', admin('profileUpdateRequests'), adminOnly],
    ['admin.two_factor_reset_request', admin('pwReset', 'sara@demo.firstline.local'), adminOnly],
    ['admin.two_factor_policy_changed', admin('organizationProfile'), adminOnly],
    ['admin.cli_key_expiry', admin(), adminOnly],
    ['anesthesia.list_changed', admin('betaFeatures'), adminOnly],
    [
      'anesthesia.lead_marked',
      admin('betaFeatures'),
      // The mission's Anesthesia settings screen on the phone (anesthesia round 2, phase 13).
      { screen: 'AnesthesiaSettings', params: { missionId: M } },
    ],
    ['patient.prescription_cancelled', chart('medications'), chart('medications')],
    ['patient.specialty_no_doctors', { sheet: 'unassignedPatient', patientId: P, full: chart() }, { sheet: 'unassignedPatient', patientId: P, full: chart() }],
    ['care_team.lead_request_accepted', chart(), chart()],
    [
      'messages.staff_message',
      { screen: 'Messages', params: { openThreadId: SAMPLE_IDS.thread } },
      { screen: 'Messages', params: { openThreadId: SAMPLE_IDS.thread } },
    ],
    ['call.missed', { screen: 'Messages', params: {} }, { screen: 'Messages', params: {} }],
    ['case_list.put_on', myCases, myCases],
    ['account.two_factor_again', account('twoFactor'), account('twoFactor')],
    ['account.profile_update_approved', account(), account()],
    ['account.profile_update_denied', account(), account()],
    ['account.approved', { sheet: 'onboarding' }, { sheet: 'onboarding' }],
    ['mission.updated', missionSheet({ missionName: 'Gaza Spring' }), missionSheet({ missionName: 'Gaza Spring' })],
    ['mission.member_added', account(), account()],
    ['admin.custom', list, list],
    ['admin.announcement', { sheet: 'announcement' }, { sheet: 'announcement' }],
  ])('%s from the row', (id, forAdmin, forStaff) => {
    const row = rowOf(id)!;
    expect(targetFor(row, ADMIN)).toEqual(forAdmin);
    expect(targetFor(row, STAFF)).toEqual(forStaff);
  });

  it('a mission update row finds its mission by sourceId first', () => {
    const row = { ...rowOf('mission.updated')!, sourceId: M };
    expect(targetFor(row, STAFF)).toEqual(missionSheet({ missionId: M, missionName: 'Gaza Spring' }));
  });

  it('a mission update push whose row could not be loaded finds the mission by its missionId', () => {
    const data: Record<string, string> = { ...pushOf('mission.updated')!, message: 'Mission "Gaza Spring" updated: dates' };
    expect(data).toMatchObject({ type: 'mission_updated', missionId: M });
    expect(targetFor(noticeInputFromData(data), STAFF)).toEqual(
      missionSheet({ missionId: M, missionName: 'Gaza Spring' }),
    );
    // Without the id (an older server's push) the name is still the fallback.
    const noId = { ...data };
    delete noId.missionId;
    expect(targetFor(noticeInputFromData(noId), STAFF)).toEqual(missionSheet({ missionName: 'Gaza Spring' }));
  });

  it("a mission row's sourceId wins over the push's missionId", () => {
    const row = { ...rowOf('mission.updated')!, sourceId: 'src-1', missionId: M };
    expect(targetFor(row, STAFF)).toEqual(missionSheet({ missionId: 'src-1', missionName: 'Gaza Spring' }));
  });

  it("a planner's My cases push opens the Theatre list on its day", () => {
    const data = { ...pushOf('case_list.asked')!, day: '2026-12-30' };
    expect(targetFor(noticeInputFromData(data), STAFF)).toEqual({
      screen: 'TheatreList',
      params: { missionId: M, day: '2026-12-30' },
    });
  });

  it('an admin announcement push without its text opens the list (nothing to show)', () => {
    const data = { ...pushOf('admin.announcement')!, message: '' };
    expect(targetFor(noticeInputFromData(data), STAFF)).toEqual(list);
  });
});

describe('targetFor: rules that hold for every kind', () => {
  const all: { name: string; input: NoticeInput }[] = TAPPED.flatMap((id) => [
    ...(rowOf(id) ? [{ name: `${id} (row)`, input: rowOf(id)! }] : []),
    ...(pushOf(id) ? [{ name: `${id} (push)`, input: noticeInputFromData(pushOf(id)!) }] : []),
  ]);
  const chain = (t: Target): Target[] => (isSheetTarget(t) && t.full ? [t, ...chain(t.full)] : [t]);

  it.each(all)('a non-admin is never sent to the Admin tab: $name', ({ input }) => {
    for (const t of chain(targetFor(input, STAFF))) expect(isScreenTarget(t) && t.screen === 'AdminSection').toBe(false);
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
      if (isSheetTarget(t) && t.sheet === 'webOnly') expect(t.full && isWebTarget(t.full)).toBe(true);
    }
  });
});

// ── Old link forms (plan D2: they stay in databases for good) ────────────────────────────────

describe('old link forms still open what they meant', () => {
  const form = (i: number) => LEGACY_NOTICE_LINKS[i].form.replace('<id>', 'r-1').replace('<missionId>', M);

  it('lists the four forms the catalog names', () => {
    expect(LEGACY_NOTICE_LINKS.map((l) => l.form)).toEqual([
      '/admin/new-signups',
      '/admin/user-feedback',
      '/admin-dashboard?section=profileUpdateRequests&requestId=<id>',
      '/missions/<missionId>',
    ]);
  });

  it.each<[number, NoticeInput, Target, Target]>([
    [0, { type: 'new_user_signup' }, { sheet: 'newSignups', full: admin('newSignups') }, adminOnly],
    [1, { type: 'alert' }, { sheet: 'feedback', full: admin('userFeedback') }, adminOnly],
    [2, { type: 'profile_update_request' }, admin('profileUpdateRequests'), adminOnly],
    [3, { type: 'alert', message: 'Mission "Gaza 2026" updated: dates' }, missionSheet({ missionLinkId: M, missionName: 'Gaza 2026' }), missionSheet({ missionLinkId: M, missionName: 'Gaza 2026' })],
  ])('form %i', (i, base, forAdmin, forStaff) => {
    const row = { ...base, redirectTo: form(i) };
    expect(targetFor(row, ADMIN)).toEqual(forAdmin);
    expect(targetFor(row, STAFF)).toEqual(forStaff);
    // The same from push strings (no message there: the name is the row's).
    const data = { type: String(base.type), notificationId: 'n', patientId: '', redirectTo: form(i) };
    const pushed = targetFor(noticeInputFromData(data), STAFF);
    expect(isSheetTarget(pushed) ? pushed.sheet : null).toBe((forStaff as { sheet: string }).sheet);
  });

  it('an old mission link with a sourceId looks the sourceId up first', () => {
    expect(targetFor({ type: 'alert', redirectTo: form(3), sourceId: 'src-1' }, STAFF)).toEqual(
      missionSheet({ missionId: 'src-1', missionLinkId: M }),
    );
  });
});

// ── Rows with no redirectTo: type + patientId (D2), except where the plan changed it ────────

const LEGACY_NO_LINK: { name: string; row: NoticeInput; admin: Target; staff: Target }[] = [
  { name: 'alert with a patient', row: { type: 'alert', patientId: P }, admin: chart(), staff: chart() },
  {
    name: 'alert without a patient (feedback before links)',
    row: { type: 'alert' },
    admin: { sheet: 'feedback', full: admin('userFeedback') },
    staff: list,
  },
  { name: 'specialty case alert without a patient', row: { type: 'alert', category: 'patient_action' }, admin: list, staff: list },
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
  // The two rows above carry the name stored before the cutover (a row a phone still holds);
  // these carry the name stored since. Both open the same things.
  {
    name: 'specialty with no clinicians, as stored since the cutover',
    row: { type: 'specialty_no_clinicians', patientId: P },
    admin: { sheet: 'unassignedPatient', patientId: P, full: chart() },
    staff: { sheet: 'unassignedPatient', patientId: P, full: chart() },
  },
  { name: 'specialty with no clinicians, as stored since the cutover, no patient', row: { type: 'specialty_no_clinicians' }, admin: list, staff: list },
  // Changed: a non-admin used to be sent to the Admin tab they don't have (nothing happened).
  { name: 'new signup', row: { type: 'new_user_signup' }, admin: { sheet: 'newSignups', full: admin('newSignups') }, staff: adminOnly },
  { name: 'profile change request', row: { type: 'profile_update_request' }, admin: admin('profileUpdateRequests'), staff: adminOnly },
  // Changed (Phase 1 catalog): profile changes open the account sheet.
  { name: 'profile change approved', row: { type: 'profile_update_approved' }, admin: account(), staff: account() },
  { name: 'profile change denied', row: { type: 'profile_update_denied' }, admin: account(), staff: account() },
  {
    name: 'staff chat message',
    row: { type: 'message', category: 'internal_message' },
    admin: { screen: 'Messages', params: {} },
    staff: { screen: 'Messages', params: {} },
  },
  // Changed (catalog admin.custom): a message row with no link and no chat is an admin tool's.
  { name: 'message without a chat', row: { type: 'message' }, admin: list, staff: list },
  { name: 'missed call', row: { type: 'missed_call' }, admin: { screen: 'Messages', params: {} }, staff: { screen: 'Messages', params: {} } },
  // Changed: a system notice without a link is the approval (welcome sheet); it opened nothing.
  { name: 'system notice', row: { type: 'system_notification' }, admin: { sheet: 'onboarding' }, staff: { sheet: 'onboarding' } },
  { name: 'announcement', row: { type: 'announcement', isAdminNotification: true }, admin: { sheet: 'announcement' }, staff: { sheet: 'announcement' } },
  { name: 'reminder', row: { type: 'reminder', isAdminNotification: true }, admin: { sheet: 'announcement' }, staff: { sheet: 'announcement' } },
];

describe.each(LEGACY_NO_LINK)('row without a link: $name', (f) => {
  it('admin', () => expect(targetFor(f.row, ADMIN)).toEqual(f.admin));
  it('non-admin', () => expect(targetFor(f.row, STAFF)).toEqual(f.staff));
  it("the same from push strings (redirectTo '')", () => {
    if (f.row.message || f.row.isAdminNotification || f.row.category) return; // pushes carry none of these
    const data = { type: String(f.row.type), notificationId: 'n', patientId: (f.row.patientId as string) ?? '', redirectTo: '' };
    expect(targetFor(noticeInputFromData(data), ADMIN)).toEqual(f.admin);
    expect(targetFor(noticeInputFromData(data), STAFF)).toEqual(f.staff);
  });
});

// ── Admin sections follow onPhone (D6) ──────────────────────────────────────────────────────

describe('admin sections follow onPhone (D6)', () => {
  const policy = { type: 'system_notification', redirectTo: noticeLink('admin.two_factor_policy_changed') };

  it('a section the phone has opens there', () => {
    expect(targetFor(policy, ADMIN)).toEqual(admin('organizationProfile'));
  });

  it('a section only the web has opens the web sheet, named', () => {
    const sections: AdminSectionOnPhoneRow[] = ADMIN_SECTIONS.map((s) =>
      s.id === 'organization-profile' ? { ...s, onPhone: 'none' } : s,
    );
    expect(targetFor(policy, { isAdmin: true, adminSectionsOnPhone: sections })).toEqual({
      sheet: 'webOnly',
      webTitle: 'Organization Profile',
      full: { web: noticeLinks.adminSection('organization-profile') },
    });
  });

  it.each(ADMIN_SECTIONS.map((s) => [s.id, s.onPhone, s.title] as const))(
    'every admin section by its onPhone: %s (%s)',
    (id, onPhone, title) => {
      const t = targetFor({ type: 'system_notification', redirectTo: noticeLinks.adminSection(id) }, ADMIN);
      // New sign-ups and feedback open their quick sheet first (Q4), its button the section.
      const screen = isSheetTarget(t) && t.full ? t.full : t;
      if (onPhone === 'section') expect(isScreenTarget(screen) && screen.screen === 'AdminSection').toBe(true);
      else expect(t).toEqual({ sheet: 'webOnly', webTitle: title, full: { web: noticeLinks.adminSection(id) } });
    },
  );

  it('a section id nobody knows opens the web admin at it, never nothing', () => {
    const unknown = `${noticeLinks.admin()}?section=no-such-thing`;
    expect(targetFor({ type: 'system_notification', redirectTo: unknown }, ADMIN)).toEqual({
      sheet: 'webOnly',
      full: { web: unknown },
    });
  });

  it("the notice to a newly marked lead opens the mission's settings screen when the admin's section leaves the phone", () => {
    const noBeta = ADMIN_SECTIONS.map((s) => (s.id === 'beta-features' ? { ...s, onPhone: 'none' as const } : s));
    const t = targetFor(rowOf('anesthesia.lead_marked')!, { isAdmin: true, adminSectionsOnPhone: noBeta });
    expect(t).toEqual({ screen: 'AnesthesiaSettings', params: { missionId: M } });
  });

  it('the notice to a newly marked lead never opens the web-only sheet: from the row and from the push', () => {
    const kind = noticeKind('anesthesia.lead_marked');
    const fromRow = targetFor(rowOf('anesthesia.lead_marked')!, STAFF);
    const fromPush = targetFor(noticeInputFromData(pushOf('anesthesia.lead_marked')!), STAFF);
    for (const t of [fromRow, fromPush]) {
      expect(isSheetTarget(t)).toBe(false);
      expect(t).toEqual({ screen: 'AnesthesiaSettings', params: { missionId: M } });
    }
    expect(kind.opens).toBe('screen:AnesthesiaSettings');
  });

  it('for an organization that keeps no missions the screen opens with no mission', () => {
    const t = targetFor({ type: 'system_notification', redirectTo: noticeLinks.anesthesiaSettings(null) }, STAFF);
    expect(t).toEqual({ screen: 'AnesthesiaSettings', params: { missionId: null } });
  });

  it('with the surgery module off the notice opens the switched-off screen, with no Open line', () => {
    const off = { isAdmin: false, modules: modulesOn({ modules: [] }) };
    const t = targetFor(rowOf('anesthesia.lead_marked')!, off);
    expect(t).toEqual({ screen: 'ModuleOff', params: { module: 'surgery' } });
    expect(targetActionText(t)).toBeNull();
  });
});

// ── Admin notices: their button goes through the router ─────────────────────────────────────

describe('admin notices: their button goes through the router', () => {
  const notice = (actionUrl?: string): NoticeInput => ({ type: 'announcement', isAdminNotification: true, actionUrl });

  it.each([
    [noticeLinks.myCases(), myCases],
    [noticeLinks.patient(P), chart()],
    [noticeLinks.messagesThread('thread-9'), { screen: 'Messages', params: { openThreadId: 'thread-9' } }],
    ['/profile', { screen: 'Profile', params: {} }],
    ['/profile?section=security', { screen: 'Profile', params: { open: 'twoFactor' } }],
    [noticeLinks.myProfile(), { screen: 'Profile', params: {} }],
    [noticeLinks.adminSection('beta-features'), admin('betaFeatures')],
    [noticeLinks.adminSection('new-signups'), admin('newSignups')],
    [`/missions/${M}`, { screen: 'Profile', params: { open: 'missions' } }],
    ['https://example.org/agenda', { web: 'https://example.org/agenda' }],
    ['/some/web/page', { web: '/some/web/page' }],
    [noticeLinks.notifications(), list],
  ] as [string, Target][])('%s', (url, full) => {
    expect(targetFor(notice(url), ADMIN)).toEqual({ sheet: 'announcement', full });
  });

  it('an admin link for a non-admin: the button says admins only', () => {
    expect(targetFor(notice(noticeLinks.adminSection('beta-features')), STAFF)).toEqual({ sheet: 'announcement', full: adminOnly });
  });

  it('no link: no button', () => {
    expect(targetFor(notice(undefined), STAFF)).toEqual({ sheet: 'announcement' });
    expect(targetFor({ type: 'alert', isAdminNotification: true, actionUrl: '' }, STAFF)).toEqual({ sheet: 'announcement' });
  });
});

// ── Telegram go-links (kind + path from /api/staff-bot/go) ─────────────────────────────────

describe('telegram go-links', () => {
  it('a patient message with only a patient-list path falls back on its type', () => {
    expect(targetFor({ type: 'patient_message', redirectTo: noticeLinks.patientDashboard() }, STAFF)).toEqual({
      screen: 'Messages',
      params: {},
    });
  });
  it('an admin announcement link without the text opens the list', () => {
    expect(targetFor({ type: 'admin_notification', redirectTo: noticeLinks.adminNotifications() }, STAFF)).toEqual(list);
  });
  it('the default path /notifications lets the type decide', () => {
    expect(targetFor({ type: 'patient_update', patientId: P, redirectTo: noticeLinks.notifications() }, STAFF)).toEqual(chart());
  });
  it("an absolute link to this server's own page routes like its path", () => {
    expect(
      targetFor(
        { type: 'alert', redirectTo: 'https://clinic.example.org'.concat(noticeLinks.patient(P)) },
        { isAdmin: false, serverBase: 'https://clinic.example.org/' },
      ),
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
  const row = (id: NoticeKindId) => rowOf(id)!;
  it.each([
    [row('admin.two_factor_reset_request'), true, 'Open in Password & 2FA Reset'],
    [row('admin.two_factor_reset_request'), false, null],
    [row('admin.new_signup'), true, 'Review signups'],
    [row('patient.specialty_no_doctors'), false, 'View unassigned patient'],
    [row('account.approved'), false, 'Get started'],
    [row('account.profile_update_denied'), false, 'View profile'],
    [row('admin.profile_update_request'), true, 'Open in Profile Update Requests'],
    [row('patient.created'), false, 'View patient'],
    [row('case_list.moved'), false, 'Open My cases'],
    [row('messages.staff_message'), false, 'Open the chat'],
    [{ type: 'message', category: 'internal_message' }, false, 'View messages'],
    [row('call.missed'), false, 'Call back'],
    [row('admin.feedback'), true, 'View feedback'],
    [row('mission.updated'), false, 'View mission'],
    [row('account.two_factor_again'), false, 'Set up two-factor sign-in'],
    [row('mission.member_added'), false, 'View profile'],
    [row('anesthesia.lead_marked'), false, `Open ${SETTINGS_PAGE_TITLE}`],
    [row('anesthesia.lead_marked'), true, 'Open in Beta Features'],
    [row('admin.cli_key_expiry'), true, 'Open the admin dashboard'],
    [row('admin.announcement'), false, null],
    [{ type: 'announcement', isAdminNotification: true, actionUrl: noticeLinks.myCases() }, false, 'View details'],
    [row('admin.custom'), false, null],
  ] as [NoticeInput, boolean, string | null][])('%j (admin: %s) -> %s', (input, isAdmin, text) => {
    expect(targetActionText(targetFor(input, { isAdmin }), input)).toBe(text);
  });
});
