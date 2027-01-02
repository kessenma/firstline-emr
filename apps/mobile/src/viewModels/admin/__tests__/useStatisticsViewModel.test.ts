// Statistics: the numbers come from what the server and the local rows really hold.
// - New signups are accounts with `authorized` NULL: sign-up writes NULL
//   (apps/web/app/api/auth/signup/route.ts), a denial writes false with a denial date. The
//   phone counted `authorized = 0`, so "New" was always 0 on an organization's server.
// - Last week / last month signups are counted from the local rows' created_at (they were a
//   fixed 0).
// - The server path reads the counts the routes give (with limit=1 a list route's totalPages is
//   the count) instead of totalPages * 10, and says "unknown" for what no route gives.
// - Text in the local SQL is in single quotes (`denial_date = ''`).
import { SPECIALTY_TABLES_SQL, giveSpecialties, namesOf } from '../../../testing/specialtyTables';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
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
// The PDF maker's jest stand-in: __mocks__/react-native-html-to-pdf.js.
import { generatePDF } from 'react-native-html-to-pdf';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  TemporaryDirectoryPath: '/tmp/app',
  writeFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: { MediaCollection: { copyToMediaStore: jest.fn(() => Promise.resolve('content://x')) } },
}));

jest.setTimeout(30_000);

const DAY = 24 * 60 * 60 * 1000;
/** A synced timestamp `days` ago, as PowerSync writes it (space, not T). */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY).toISOString().replace('T', ' ');
}

function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, authorized INTEGER, denial_date TEXT,
    account_type TEXT, created_at TEXT)`);
  db.exec(SPECIALTY_TABLES_SQL);
  db.exec('CREATE TABLE admins (id TEXT PRIMARY KEY, user_id TEXT)');
  db.exec('CREATE TABLE patients (id TEXT PRIMARY KEY, specialties_pick TEXT)');
  const addUser = db.prepare(
    'INSERT INTO users (id, authorized, denial_date, account_type, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  // A person's specialties are rows of their own (the fifth value: the names as JSON text).
  const add = {
    run: (id: string, authorized: number | null, denied: string | null, type: string, names: string | null, created: string) => {
      addUser.run(id, authorized, denied, type, created);
      giveSpecialties(db, 'user', id, namesOf(names));
    },
  };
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

  it('exports the numbers of each chart as a PDF', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const make = generatePDF as unknown as jest.Mock;
    make.mockClear();
    try {
      const { result } = renderHook(() => useStatisticsViewModel());
      await waitFor(() => expect(result.current.activityMetrics?.notificationsCount).toBe(9));
      await act(async () => {
        await result.current.exportPdf();
      });
      expect(make).toHaveBeenCalledTimes(1);
      const { html, fileName, width, height } = make.mock.calls[0][0];
      expect(fileName).toMatch(/^statistics-\d{4}-\d{2}-\d{2}$/);
      expect({ width, height }).toEqual({ width: 612, height: 792 });
      expect(html).toContain('<h2>User Distribution</h2>');
      expect(html).toContain('<td dir="auto">New</td><td dir="auto" class="num">2</td>');
      expect(html).toContain('<td dir="auto">Spine</td><td dir="auto" class="num">1</td>');
      expect(html).toContain('<td dir="auto">Notifications Sent</td><td dir="auto" class="num">9</td>');
      expect(share).toHaveBeenCalledTimes(1);
      expect(result.current.isExporting).toBe(false);
    } finally {
      share.mockRestore();
    }
  });

  it('has a busy flag of its own for the PDF, so the spinner shows on PDF, not on Export', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const make = generatePDF as unknown as jest.Mock;
    let finish: (v: { filePath: string; numberOfPages: number }) => void = () => {};
    make.mockImplementationOnce(() => new Promise(resolve => (finish = resolve)));
    try {
      const { result } = renderHook(() => useStatisticsViewModel());
      await waitFor(() => expect(result.current.activityMetrics?.notificationsCount).toBe(9));
      let pdf: Promise<void> = Promise.resolve();
      act(() => {
        pdf = result.current.exportPdf();
      });
      await waitFor(() => expect(result.current.isExportingPdf).toBe(true));
      expect(result.current.isExporting).toBe(false);
      await act(async () => {
        finish({ filePath: '/tmp/app/tmp/statistics.pdf', numberOfPages: 1 });
        await pdf;
      });
      expect(result.current.isExportingPdf).toBe(false);

      // The text export has its own flag, and leaves the PDF's alone.
      let release: (v: unknown) => void = () => {};
      share.mockImplementationOnce(() => new Promise(resolve => (release = resolve)) as never);
      let text: Promise<void> = Promise.resolve();
      act(() => {
        text = result.current.exportData();
      });
      await waitFor(() => expect(result.current.isExporting).toBe(true));
      expect(result.current.isExportingPdf).toBe(false);
      await act(async () => {
        release({ action: 'sharedAction' });
        await text;
      });
      expect(result.current.isExporting).toBe(false);
    } finally {
      share.mockRestore();
    }
  });
});
