// Statistics: the numbers come from what the server and the local rows really hold.
// - New signups are accounts with `authorized` NULL: sign-up writes NULL
//   (apps/web/app/api/auth/signup/route.ts), a denial writes false with a denial date. The
//   phone counted `authorized = 0`, so "New" was always 0 on an organization's server.
// - Last week / last month signups are counted from the local rows' created_at (they were a
//   fixed 0).
// - The server path reads the counts the routes give (with limit=1 a list route's totalPages is
//   the count) instead of totalPages * 10, and says "unknown" for what no route gives.
// - Text in the local SQL is in single quotes (`denial_date = ''`).
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };

const mockDb: { current: Db | null; sql: string[] } = { current: null, sql: [] };

jest.mock('../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: (sql: string) => {
    mockDb.sql.push(sql);
    try {
      return { data: mockDb.current!.prepare(sql).all(), error: null, isLoading: false };
    } catch (error) {
      return { data: undefined, error, isLoading: false };
    }
  },
}));

const mockGetStatistics = jest.fn();
const mockGetActivityCounts = jest.fn();
jest.mock('../../../utils/admin/adminApi', () => ({
  adminApi: {
    getStatistics: (...args: unknown[]) => mockGetStatistics(...args),
    getActivityCounts: (...args: unknown[]) => mockGetActivityCounts(...args),
    getPatientSpecialtyBreakdown: jest.fn(),
  },
}));

import { useStatisticsViewModel } from '../useStatisticsViewModel';

jest.setTimeout(30_000);

const DAY = 24 * 60 * 60 * 1000;
/** A synced timestamp `days` ago, as PowerSync writes it (space, not T). */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY).toISOString().replace('T', ' ');
}

function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, authorized INTEGER, denial_date TEXT,
    account_type TEXT, doctor_specialty TEXT, created_at TEXT)`);
  db.exec('CREATE TABLE admins (id TEXT PRIMARY KEY, user_id TEXT)');
  db.exec('CREATE TABLE patients (id TEXT PRIMARY KEY, specialties TEXT)');
  const add = db.prepare(
    'INSERT INTO users (id, authorized, denial_date, account_type, doctor_specialty, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  // Two pending sign-ups (NULL), one this week and one three weeks ago.
  add.run('p1', null, null, CLINICIAN, null, daysAgo(2));
  add.run('p2', null, null, TRIAGE, null, daysAgo(21));
  // A denied account: false with a denial date.
  add.run('d1', 0, daysAgo(1), TRIAGE, null, daysAgo(40));
  // Approved accounts, one made this week.
  add.run('a1', 1, null, CLINICIAN, '["Spine"]', daysAgo(3));
  add.run('a2', 1, null, TRIAGE, null, daysAgo(90));
  db.prepare('INSERT INTO admins (id, user_id) VALUES (?, ?)').run('ad1', 'a1');
  return db;
}

describe('useStatisticsViewModel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDb.current = seed();
    mockDb.sql = [];
    mockGetStatistics.mockResolvedValue({
      userCounts: {},
      specialtyBreakdown: [],
      activityMetrics: { medicalOrdersCount: 4, notificationsCount: 9, lastWeekSignups: null, lastMonthSignups: null },
      lastUpdated: new Date().toISOString(),
    });
    mockGetActivityCounts.mockResolvedValue({ medicalOrdersCount: 4, notificationsCount: 9 });
  });

  it('counts pending sign-ups (authorized NULL) as new, and denied ones apart', async () => {
    const { result } = renderHook(() => useStatisticsViewModel());
    await waitFor(() => expect(result.current.userCounts).not.toBeNull());
    expect(result.current.userCounts).toMatchObject({
      totalUsers: 2,
      newSignups: 2,
      deniedUsers: 1,
      adminUsers: 1,
      doctorCount: 1,
      triageCount: 1,
    });
  });

  it('counts last week and last month signups from the local rows', async () => {
    const { result } = renderHook(() => useStatisticsViewModel());
    await waitFor(() => expect(result.current.activityMetrics?.medicalOrdersCount).toBe(4));
    expect(result.current.activityMetrics).toMatchObject({
      medicalOrdersCount: 4,
      notificationsCount: 9,
      lastWeekSignups: 2,
      lastMonthSignups: 3,
    });
    await act(async () => {});
  });

  it('writes text in single quotes in its local SQL', async () => {
    renderHook(() => useStatisticsViewModel());
    await waitFor(() => expect(mockDb.sql.length).toBeGreaterThan(0));
    for (const sql of mockDb.sql) expect(sql).not.toMatch(/"/);
  });

  it('with the local rows ready, asks the server only for the two counts it alone has', async () => {
    const { result } = renderHook(() => useStatisticsViewModel());
    await waitFor(() => expect(result.current.activityMetrics?.notificationsCount).toBe(9));
    expect(mockGetActivityCounts).toHaveBeenCalledTimes(1);
    // getStatistics makes seven calls (every user list, admins, orders, notifications).
    expect(mockGetStatistics).not.toHaveBeenCalled();
    await act(async () => {});
  });
});
