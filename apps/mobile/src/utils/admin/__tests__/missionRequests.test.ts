// Mission join requests on an admin's phone (admin parity M3): the local query, its rows in the
// web's shape, counts, the review body, and the decisions laid over the list until sync.
import { CLINICIAN } from '@firstline/shared/user';
import { filterMissionRequests } from '@firstline/shared/admin';
import {
  MISSION_REQUESTS_SQL,
  countByStatus,
  emptyListMessage,
  missionRequestFromRow,
  requestDay,
  reviewRequestBody,
  settledReviewIds,
  statusAfter,
  withPendingReviews,
  type MissionRequestSqlRow,
} from '../missionRequests';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };

function seeded(): Db {
  const db = new DatabaseSync(':memory:');
  // The columns the sync rules send an admin (admin bucket) for these three tables.
  db.exec(`CREATE TABLE mission_requests (id TEXT PRIMARY KEY, user_id TEXT, mission_id TEXT,
    status TEXT, reviewed_by TEXT, reviewed_at TEXT, review_notes TEXT, created_at TEXT, updated_at TEXT)`);
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, email TEXT, account_type TEXT)');
  db.exec('CREATE TABLE missions (id TEXT PRIMARY KEY, name TEXT, country TEXT)');
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run('u1', 'Sara', 'Khalil', 'sara@example.org', CLINICIAN);
  db.prepare('INSERT INTO missions VALUES (?, ?, ?)').run('m1', 'Amman Spring', 'Jordan');
  const add = db.prepare(
    'INSERT INTO mission_requests (id, user_id, mission_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  add.run('r1', 'u1', 'm1', 'pending', '2026-12-10 09:00:00.000Z');
  add.run('r2', 'gone', 'gone', 'denied', '2026-12-12 09:00:00Z');
  add.run('r3', 'u1', 'm1', 'approved', '2026-11-01 09:00:00Z');
  return db;
}

describe('MISSION_REQUESTS_SQL', () => {
  it('lists every request newest first, also when its user or mission is not on the phone', () => {
    const rows = seeded().prepare(MISSION_REQUESTS_SQL).all() as unknown as MissionRequestSqlRow[];
    expect(rows.map((r) => r.id)).toEqual(['r2', 'r1', 'r3']);
    expect(rows[1]).toMatchObject({
      user_first_name: 'Sara',
      user_email: 'sara@example.org',
      user_account_type: CLINICIAN,
      mission_name: 'Amman Spring',
      mission_country: 'Jordan',
    });
    expect(rows[0]).toMatchObject({ user_email: null, mission_name: null });
  });
});

describe('missionRequestFromRow', () => {
  const [missing, sara] = seeded().prepare(MISSION_REQUESTS_SQL).all() as unknown as MissionRequestSqlRow[];

  it('gives the web row shape, with timestamps Hermes can read', () => {
    expect(missionRequestFromRow(sara)).toEqual({
      id: 'r1',
      userId: 'u1',
      missionId: 'm1',
      status: 'pending',
      reviewedBy: null,
      reviewedAt: null,
      reviewNotes: null,
      createdAt: '2026-12-10T09:00:00.000Z',
      userFirstName: 'Sara',
      userLastName: 'Khalil',
      userEmail: 'sara@example.org',
      userAccountType: CLINICIAN,
      missionName: 'Amman Spring',
      missionCountry: 'Jordan',
    });
  });

  it('turns missing joins into empty text, so the shared search still works', () => {
    const row = missionRequestFromRow(missing);
    expect(row).toMatchObject({ userEmail: '', missionName: '', userFirstName: null });
    expect(filterMissionRequests([row, missionRequestFromRow(sara)], 'all', 'amman').map((r) => r.id)).toEqual(['r1']);
    expect(filterMissionRequests([row, missionRequestFromRow(sara)], 'denied', '').map((r) => r.id)).toEqual(['r2']);
  });
});

describe('countByStatus', () => {
  it('counts the three statuses and ignores others', () => {
    expect(
      countByStatus([{ status: 'pending' }, { status: 'pending' }, { status: 'denied' }, { status: 'withdrawn' }]),
    ).toEqual({ pending: 2, approved: 0, denied: 1 });
  });
});

describe('reviewRequestBody', () => {
  it('sends the notes trimmed, and leaves them out when empty', () => {
    expect(reviewRequestBody('r1', 'approve', '  welcome  ')).toEqual({
      requestId: 'r1',
      action: 'approve',
      reviewNotes: 'welcome',
    });
    expect(reviewRequestBody('r1', 'deny', '   ')).toEqual({ requestId: 'r1', action: 'deny' });
    expect(reviewRequestBody('r1', 'deny', undefined)).toEqual({ requestId: 'r1', action: 'deny' });
  });

  it('maps an action to the status the server sets', () => {
    expect(statusAfter('approve')).toBe('approved');
    expect(statusAfter('deny')).toBe('denied');
  });
});

describe('withPendingReviews and settledReviewIds', () => {
  const base = { userId: 'u', missionId: 'm', reviewedBy: null, reviewedAt: null, createdAt: '', userFirstName: null, userLastName: null, userEmail: '', userAccountType: null, missionName: '', missionCountry: null };
  const rows = [
    { ...base, id: 'a', status: 'pending', reviewNotes: null },
    { ...base, id: 'b', status: 'pending', reviewNotes: null },
  ];

  it('shows a sent decision until sync brings the reviewed row', () => {
    const pending = { a: { status: 'approved' as const, reviewNotes: 'ok' } };
    const shown = withPendingReviews(rows, pending);
    expect(shown[0]).toMatchObject({ id: 'a', status: 'approved', reviewNotes: 'ok', waitingForSync: true });
    expect(shown[1]).toMatchObject({ id: 'b', status: 'pending', waitingForSync: false });
    expect(settledReviewIds(rows, pending)).toEqual([]);

    const synced = [{ ...rows[0], status: 'approved', reviewNotes: 'ok' }, rows[1]];
    expect(withPendingReviews(synced, pending)[0].waitingForSync).toBe(false);
    expect(settledReviewIds(synced, pending)).toEqual(['a']);
  });
});

describe('requestDay and emptyListMessage', () => {
  it('writes the day in English, or nothing', () => {
    expect(requestDay('2026-12-10T12:00:00.000Z')).toMatch(/^1[01] Dec 2026$/); // the clinical date (Q12)
    expect(requestDay('')).toBe('');
    expect(requestDay('not a date')).toBe('');
  });

  it("says the web's sentences", () => {
    expect(emptyListMessage('all', false)).toBe('There are no mission join requests to display.');
    expect(emptyListMessage('pending', false)).toBe('No pending requests at this time.');
    expect(emptyListMessage('pending', true)).toBe('No request matches the search.');
  });
});
