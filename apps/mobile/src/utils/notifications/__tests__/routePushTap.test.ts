// A tapped push loads its notice, marks it read and routes it like a list tap; when it can't
// (no id, offline, deleted, 404) it routes from the push data (notification taps D4, Phase 3).
import { NOTICE_KIND_IDS, SAMPLE_IDS, buildSample, noticeKind, noticeLinks, type NoticeKindId } from '@firstline/shared/notifications';
import {
  isSamePushServer,
  pushIsForThisServer,
  mergeRowAndPush,
  pushServerHost,
  routePushTap,
  type LoadedNotice,
  type RoutePushTapDeps,
} from '../routePushTap';
import { targetFor, type Target } from '../target';
import type { PushTap } from '../pushTapQueue';

const ID = '6f1d2c3b-0000-4000-8000-0000000000aa';
const SERVER = 'https://clinic.example.org';

function deps(overrides: Partial<RoutePushTapDeps> = {}) {
  const calls: string[] = [];
  const opened: LoadedNotice[] = [];
  const d: RoutePushTapDeps = {
    loadNotice: jest.fn(async () => {
      calls.push('load');
      return { ok: false as const, status: 404 };
    }),
    markRead: jest.fn(async () => {
      calls.push('markRead');
    }),
    openNotice: jest.fn((input: LoadedNotice) => {
      calls.push('open');
      opened.push(input);
    }),
    currentServer: () => SERVER,
    isSameServer: isSamePushServer,
    ...overrides,
  };
  return { d, calls, opened };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

const pushTap = (data: Record<string, string>, body = 'Alert text'): PushTap => ({
  id: 'push:1',
  data,
  body,
  at: 1,
  source: 'push',
});

describe('routePushTap', () => {
  it('loads the notice, marks it read, then opens the row', async () => {
    const row: LoadedNotice = { _id: ID, notificationId: ID, type: 'alert', redirectTo: noticeLinks.myProfile(), message: 'Row text', read: false };
    const { d, calls, opened } = deps({
      loadNotice: jest.fn(async () => {
        calls.push('load');
        return { ok: true as const, notice: row };
      }),
    });
    const outcome = await routePushTap(pushTap({ type: 'mission_updated', notificationId: ID, redirectTo: noticeLinks.myProfile() }), d);
    await flush();
    expect(outcome).toBe('row');
    expect(d.loadNotice).toHaveBeenCalledWith(ID);
    expect(d.markRead).toHaveBeenCalledWith(ID);
    expect(calls[0]).toBe('load');
    expect(calls.indexOf('load')).toBeLessThan(calls.indexOf('open'));
    // The row decides: its type and text, not the push's.
    expect(opened[0]).toMatchObject({ type: 'alert', message: 'Row text', redirectTo: noticeLinks.myProfile(), _id: ID });
  });

  it('a row with no link does not take one from the push', () => {
    const merged = mergeRowAndPush({ type: 'system_notification', message: 'Approved' }, { type: 'account_approved', redirectTo: noticeLinks.admin() });
    expect(merged.redirectTo).toBeUndefined();
    expect(merged.type).toBe('system_notification');
  });

  it("the push's case-list fields fill what the row lacks (planners open the Theatre list)", async () => {
    const row: LoadedNotice = { _id: ID, type: 'patient_update', redirectTo: noticeLinks.myCases(), message: 'm' };
    const { d, opened } = deps({ loadNotice: async () => ({ ok: true as const, notice: row }) });
    await routePushTap(pushTap({ type: 'case_list', notificationId: ID, redirectTo: noticeLinks.myCases(), kind: 'asked', missionId: 'm-1' }), d);
    expect(opened[0]).toMatchObject({ type: 'patient_update', kind: 'asked', missionId: 'm-1' });
    expect(targetFor(opened[0], { isAdmin: false })).toEqual({ screen: 'TheatreList', params: { missionId: 'm-1' } });
  });

  it.each([
    ['404 (deleted, or not this account’s)', async () => ({ ok: false as const, status: 404 })],
    ['offline', async () => ({ ok: false as const, status: 0 })],
    ['a throwing load', async () => Promise.reject(new Error('network'))],
  ])('routes from the push data when the load fails: %s', async (_label, loadNotice) => {
    const { d, opened } = deps({ loadNotice: jest.fn(loadNotice) });
    const outcome = await routePushTap(pushTap({ type: 'message', notificationId: ID, redirectTo: noticeLinks.messagesThread('t-1'), patientId: '' }), d);
    expect(outcome).toBe('push-data');
    expect(d.markRead).not.toHaveBeenCalled();
    expect(opened[0]).toEqual({ type: 'message', notificationId: ID, redirectTo: noticeLinks.messagesThread('t-1'), message: 'Alert text' });
    expect(targetFor(opened[0], { isAdmin: false })).toEqual({ screen: 'Messages', params: { openThreadId: 't-1' } });
  });

  it('push-only kinds (no id) route from the push data without a load', async () => {
    const { d, opened } = deps();
    const outcome = await routePushTap(pushTap({ type: 'patient_message', patientId: SAMPLE_IDS.patient }), d);
    expect(outcome).toBe('push-data');
    expect(d.loadNotice).not.toHaveBeenCalled();
    expect(targetFor(opened[0], { isAdmin: false })).toEqual({ screen: 'PatientChart', params: { patientId: SAMPLE_IDS.patient } });
  });

  it("an announcement push shows its sheet with the alert's text, without a load", async () => {
    const { d, opened } = deps();
    await routePushTap(pushTap({ type: 'admin_notification', notificationId: ID }, 'Lists are final'), d);
    // Its id is an admin_notifications row, which the item route doesn't answer.
    expect(d.loadNotice).not.toHaveBeenCalled();
    expect(opened[0].message).toBe('Lists are final');
    expect(targetFor(opened[0], { isAdmin: false })).toEqual({ sheet: 'announcement' });
  });

  it("the app's own alerts (transcription done) route from their data", async () => {
    const { d, opened } = deps();
    await routePushTap({ data: { type: 'transcription_complete', patientId: SAMPLE_IDS.patient }, at: 1, source: 'local' }, d);
    expect(d.loadNotice).not.toHaveBeenCalled();
    expect(targetFor(opened[0], { isAdmin: false })).toEqual({ screen: 'PatientChart', params: { patientId: SAMPLE_IDS.patient } });
  });

  it('a push naming another server opens the app and routes nothing', async () => {
    const { d, calls } = deps();
    const outcome = await routePushTap(pushTap({ type: 'alert', notificationId: ID, server: 'https://other.example.org' }), d);
    expect(outcome).toBe('other-server');
    expect(calls).toEqual([]);
  });

  it('a push naming this server routes as usual', async () => {
    const { d } = deps();
    const outcome = await routePushTap(pushTap({ type: 'alert', notificationId: ID, server: `${SERVER}/` }), d);
    expect(outcome).toBe('push-data');
    expect(d.openNotice).toHaveBeenCalledTimes(1);
  });

  it("the server's own form (its host only) routes as usual; another host routes nothing", async () => {
    const same = deps();
    expect(await routePushTap(pushTap({ type: 'alert', notificationId: ID, server: 'Clinic.Example.org' }), same.d)).toBe('push-data');
    const other = deps();
    expect(await routePushTap(pushTap({ type: 'alert', notificationId: ID, server: 'other.example.org' }), other.d)).toBe('other-server');
    expect(other.calls).toEqual([]);
  });

  it("an empty server (the server doesn't know its address) routes as usual", async () => {
    const { d } = deps();
    expect(await routePushTap(pushTap({ type: 'alert', notificationId: ID, server: '' }), d)).toBe('push-data');
  });
});

describe('isSamePushServer (push data names its server by host)', () => {
  it.each([
    ['clinic.example.org', 'https://clinic.example.org'],
    ['CLINIC.example.org', 'https://clinic.example.org/'],
    ['clinic.example.org/', 'https://Clinic.Example.Org/api'],
    ['clinic.example.org:443', 'https://clinic.example.org'],
    ['clinic.example.org', 'https://clinic.example.org:443'],
    ['clinic.example.org.', 'https://clinic.example.org'],
    ['https://clinic.example.org/', 'https://clinic.example.org'],
    ['localhost:3000', 'http://localhost:3000'],
    ['192.168.1.20:3300', 'http://192.168.1.20:3300/'],
    ['[::1]:3000', 'http://[::1]:3000'],
  ])('%s is %s', (push, current) => {
    expect(isSamePushServer(push, current)).toBe(true);
  });

  it.each([
    ['other.example.org', 'https://clinic.example.org'],
    ['clinic.example.org:8443', 'https://clinic.example.org'],
    ['localhost:3001', 'http://localhost:3000'],
    ['clinic.example.org', 'not an address'],
    ['ftp://clinic.example.org', 'https://clinic.example.org'],
    ['', 'https://clinic.example.org'],
  ])('%s is not %s', (push, current) => {
    expect(isSamePushServer(push, current)).toBe(false);
  });

  it('pushServerHost reads hosts and addresses alike', () => {
    expect(pushServerHost('https://Clinic.Example.org:443/path?x=1')).toBe('clinic.example.org');
    expect(pushServerHost('http://localhost:80')).toBe('localhost');
    expect(pushServerHost('localhost:03000')).toBe('localhost:3000');
    expect(pushServerHost('  ')).toBeNull();
    expect(pushServerHost(null)).toBeNull();
  });
});

// ── Every kind the server pushes: the loaded row opens what a list tap opens ────────────────

const REFS = { patientId: SAMPLE_IDS.patient, missionId: SAMPLE_IDS.mission, threadId: SAMPLE_IDS.thread, email: 'sara@demo.firstline.local' };

function rowAndPush(id: NoticeKindId): { row: LoadedNotice; data: Record<string, string> } | null {
  const k = noticeKind(id);
  if (!k.pushDataType || k.store !== 'notifications') return null;
  const s = buildSample(id, REFS);
  if (!s.ok) return null;
  const row: LoadedNotice = {
    _id: ID,
    notificationId: ID,
    type: k.rowType ?? undefined,
    redirectTo: s.link,
    patientId: s.patientId ?? undefined,
    category: k.category ?? undefined,
    sourceId: id === 'mission.updated' ? SAMPLE_IDS.mission : undefined,
    message: k.sample.message,
    read: false,
  };
  const data: Record<string, string> = { type: k.pushDataType, notificationId: ID, redirectTo: s.link ?? '' };
  if (s.patientId) data.patientId = s.patientId;
  return { row, data };
}

const PUSHED_WITH_ROW = NOTICE_KIND_IDS.filter((id) => rowAndPush(id) !== null);

describe.each([
  ['admin', true],
  ['non-admin', false],
])('every pushed kind, %s', (_who, isAdmin) => {
  it('has kinds to check', () => {
    expect(PUSHED_WITH_ROW.length).toBeGreaterThan(40);
  });

  it.each(PUSHED_WITH_ROW)('%s: a push tap opens what a list tap on its row opens', async (id) => {
    const { row, data } = rowAndPush(id)!;
    let target: Target | null = null;
    const { d } = deps({
      loadNotice: async () => ({ ok: true as const, notice: row }),
      openNotice: (input) => {
        target = targetFor(input, { isAdmin, serverBase: SERVER });
      },
    });
    expect(await routePushTap(pushTap(data, row.message ?? ''), d)).toBe('row');
    expect(target).toEqual(targetFor(row, { isAdmin, serverBase: SERVER }));
  });

  it.each(PUSHED_WITH_ROW)('%s: when the load fails, the push data still opens something', async (id) => {
    const { data } = rowAndPush(id)!;
    let target: Target | null = null;
    const { d } = deps({ openNotice: (input) => (target = targetFor(input, { isAdmin, serverBase: SERVER })) });
    expect(await routePushTap(pushTap(data), d)).toBe('push-data');
    expect(target).not.toBeNull();
  });
});

describe('pushIsForThisServer (only another server the phone knows holds a push back)', () => {
  const current = 'https://app.example.org';
  const known = ['https://app.example.org', 'https://other.example.net/'];

  test('the signed-in server routes', () => {
    expect(pushIsForThisServer('app.example.org', current, known)).toBe(true);
  });
  test('another server this phone has used is held back', () => {
    expect(pushIsForThisServer('other.example.net', current, known)).toBe(false);
  });
  test('a host the phone does not know still routes (public address differs)', () => {
    expect(pushIsForThisServer('internal.example.org', current, known)).toBe(true);
  });
  test('an empty or unreadable server routes', () => {
    expect(pushIsForThisServer('', current, known)).toBe(true);
    expect(pushIsForThisServer('ftp://x', current, known)).toBe(true);
  });
  test('the recent list holding the signed-in server does not hold it back', () => {
    expect(pushIsForThisServer('APP.example.org.', current, known)).toBe(true);
  });
});
