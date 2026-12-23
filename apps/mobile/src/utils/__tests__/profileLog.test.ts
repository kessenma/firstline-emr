// The Profile screen's history section (follow-up to edge audit Phase 6): pages from
// GET /api/user-profile-logs/{userId}, readable lines, and the deny confirmation sentence.
import {
  fetchProfileLogPage,
  initialLogState,
  logRows,
  profileLogReducer,
} from '../profileLog';
import { denyConfirmMessage, DENY_CONSEQUENCES_NOTE } from '../admin/denyConfirm';
import { CLINICIAN, type ProfileLogEntry } from '@firstline/shared/user';

const reply = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

const entry = (id: string, extra: Partial<ProfileLogEntry> = {}): ProfileLogEntry => ({
  id,
  userId: 'u1',
  changedBy: 'admin',
  changedByName: 'Ada Admin',
  changedAt: '2026-12-20T10:00:00.000Z',
  isAdminAction: true,
  changes: [{ field: 'accountType', oldValue: 'Triage', newValue: CLINICIAN }],
  ...extra,
});

describe('fetchProfileLogPage', () => {
  it('asks for one page with the Bearer token and reads the cursor', async () => {
    const fetchImpl = jest.fn(async () => reply(200, { logs: [entry('a')], nextCursor: 'a' }));
    const result = await fetchProfileLogPage('https://x.test/api/', 'tok', 'u1', null, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith('https://x.test/api/user-profile-logs/u1?limit=20', {
      headers: { Authorization: 'Bearer tok' },
    });
    expect(result).toEqual({ ok: true, page: { logs: [entry('a')], nextCursor: 'a' } });
  });

  it('passes the cursor for older entries', async () => {
    const fetchImpl = jest.fn(async () => reply(200, { logs: [], nextCursor: null }));
    await fetchProfileLogPage('https://x.test/api', 'tok', 'u1', 'c1', { fetchImpl });
    expect((fetchImpl.mock.calls[0] as unknown[])[0]).toBe('https://x.test/api/user-profile-logs/u1?limit=20&cursor=c1');
  });

  it('an older server (page answer, no cursor) still shows its first page', async () => {
    const fetchImpl = jest.fn(async () => reply(200, { logs: [entry('a')], pagination: { page: 1 } }));
    const result = await fetchProfileLogPage('https://x.test/api', 'tok', 'u1', null, { fetchImpl });
    expect(result).toEqual({ ok: true, page: { logs: [entry('a')], nextCursor: null } });
  });

  it('no connection or a refusal is an error message, not a throw', async () => {
    const offline = jest.fn(async () => {
      throw new Error('Network request failed');
    });
    expect((await fetchProfileLogPage('https://x.test/api', 'tok', 'u1', null, { fetchImpl: offline })).ok).toBe(false);
    const refused = jest.fn(async () => reply(403, { error: 'Unauthorized' }));
    expect(await fetchProfileLogPage('https://x.test/api', 'tok', 'u1', null, { fetchImpl: refused })).toEqual({
      ok: false,
      message: 'Could not load the history. Try again.',
    });
  });
});

describe('profileLogReducer', () => {
  it('first page replaces, later pages append without repeats', () => {
    let s = profileLogReducer(initialLogState, { type: 'start' });
    expect(s.loading).toBe(true);
    s = profileLogReducer(s, { type: 'page', page: { logs: [entry('a'), entry('b')], nextCursor: 'b' }, first: true });
    expect(s).toMatchObject({ loaded: true, loading: false, nextCursor: 'b' });
    s = profileLogReducer(s, { type: 'page', page: { logs: [entry('b'), entry('c')], nextCursor: null }, first: false });
    expect(s.entries.map((e) => e.id)).toEqual(['a', 'b', 'c']);
    expect(s.nextCursor).toBeNull();
  });

  it('an error keeps what was shown; reset starts over', () => {
    let s = profileLogReducer(initialLogState, { type: 'page', page: { logs: [entry('a')], nextCursor: 'a' }, first: true });
    s = profileLogReducer(s, { type: 'error', message: 'offline' });
    expect(s.entries).toHaveLength(1);
    expect(s.error).toBe('offline');
    expect(profileLogReducer(s, { type: 'reset' })).toEqual(initialLogState);
  });
});

describe('logRows', () => {
  it('readable lines, "by you" for the viewer, empty entries left out', () => {
    const rows = logRows(
      [
        entry('a'),
        entry('b', {
          changedBy: 'u1',
          isAdminAction: false,
          changes: [{ field: 'doctorSpecialty', oldValue: ['Spine', 'Foot & Ankle'], newValue: ['Spine'] }],
        }),
        entry('c', { changes: [{ field: 'careTeams', oldValue: [], newValue: [] }] }),
      ],
      'u1',
    );
    expect(rows.map((r) => r.lines)).toEqual([
      ['Account type changed from Triage to Clinician by Ada Admin'],
      ['Specialty Foot & Ankle removed by you'],
    ]);
    expect(rows[0].when).toMatch(/^2026-12-2\d \d\d:\d\d$/);
  });
});

describe('deny confirmation', () => {
  it('names the person or the count, then the one sentence', () => {
    expect(denyConfirmMessage({ name: 'Sara Ali' })).toBe(`Deny Sara Ali? ${DENY_CONSEQUENCES_NOTE}`);
    expect(denyConfirmMessage({ count: 3 })).toBe(`Deny 3 people? ${DENY_CONSEQUENCES_NOTE}`);
    expect(denyConfirmMessage({ name: ' ', count: 1 })).toBe(`Deny 1 person? ${DENY_CONSEQUENCES_NOTE}`);
    expect(DENY_CONSEQUENCES_NOTE).toBe(
      "They'll be taken off care teams and conversations. Approving them again within 7 days puts them back.",
    );
  });
});
