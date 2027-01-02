// Denied Users' account-type tabs (admin parity follow-up to W2): All, Clinicians and Triage
// with their counts, as Existing Users and the web's Denied users have them. The phone counts
// and filters its own synced rows, so a clinician under either stored word is a clinician.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from '@firstline/shared/user';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };
const mockDb: { current: Db | null } = { current: null };

// The phone's local queries run as written, in Node's own SQLite.
jest.mock('../../../../../hooks/powersync', () => {
  const run = (sql: string, params: unknown[]) => mockDb.current!.prepare(sql).all(...params);
  return {
    usePowerSync: () => ({ isInitialized: true }),
    usePowerSyncQuery: (sql: string, params: unknown[] = []) => ({ data: run(sql, params), error: null, loading: false }),
    usePowerSyncPagedList: (o: { listSql: string; countSql: string; mapRow: (r: Row) => unknown }) => ({
      items: run(o.listSql, [50]).map(o.mapRow),
      isLoading: false,
      isRefreshing: false,
      isLoadingMore: false,
      currentPage: 1,
      totalPages: 1,
      hasMore: false,
      error: null,
      hideRows: jest.fn(),
      refresh: jest.fn(async () => {}),
      loadMore: jest.fn(async () => {}),
      totalCount: Number(run(o.countSql, [])[0]?.count ?? 0),
    }),
  };
});
jest.mock('../../../../../utils/admin/adminApi', () => ({ adminApi: { reApproveUsers: jest.fn() } }));
// The ui barrel loads the clipboard and reanimated, which this jest setup can't; the view uses
// three plain parts of it.
jest.mock('../../../../ui', () => {
  const { View, Pressable } = require('react-native');
  return {
    Card: (p: { children: React.ReactNode }) => <View>{p.children}</View>,
    CardContent: (p: { children: React.ReactNode }) => <View>{p.children}</View>,
    Button: (p: { children: React.ReactNode; onPress?: () => void }) => <Pressable onPress={p.onPress}>{p.children}</Pressable>,
  };
});

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import DeniedUsersView from '../DeniedUsersView';
import { SPECIALTY_TABLES_SQL } from '../../../../../testing/specialtyTables';
import { accountTabCounts, accountTabLabel, emptyAccountTabText } from '../../../../../utils/admin/accountTabs';

function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec(SPECIALTY_TABLES_SQL);
  db.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, email TEXT,
    account_type TEXT, countries TEXT, created_at TEXT, authorized INTEGER,
    approval_date TEXT, denial_date TEXT)`);
  const add = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, NULL, ?)');
  // Denied: two clinicians (today's word and the word after the rename) and one triage.
  add.run('d1', 'Dana', 'Old', 'd1@example.test', CLINICIAN_WORDS[0], 0, '2026-12-01');
  add.run('d2', 'Dima', 'New', 'd2@example.test', CLINICIAN_WORDS[1], 0, '2026-12-02');
  add.run('d3', 'Tala', 'Triage', 'd3@example.test', TRIAGE, 0, '2026-12-03');
  // Not denied: approved, and waiting.
  add.run('a1', 'Amal', 'Approved', 'a1@example.test', CLINICIAN, 1, null);
  add.run('w1', 'Wafa', 'Waiting', 'w1@example.test', TRIAGE, null, null);
  return db;
}

const show = () =>
  render(
    <ThemeProvider>
      <DeniedUsersView />
    </ThemeProvider>,
  );

beforeEach(() => {
  mockDb.current = seed();
});

describe('accountTabs', () => {
  it('labels the tabs as Existing Users does, and reads the counts', () => {
    expect(['all', 'clinicians', 'triage'].map(t => accountTabLabel(t as never))).toEqual(['All', 'Clinicians', 'Triage']);
    expect(accountTabCounts([{ tab: 'all', count: 3 }, { tab: 'triage', count: '1' }, { tab: 'other', count: 9 }])).toEqual({
      all: 3,
      clinicians: 0,
      triage: 1,
    });
    expect(accountTabCounts(undefined)).toEqual({ all: 0, clinicians: 0, triage: 0 });
    expect(emptyAccountTabText('triage', 'x')).toBe('No triage accounts in this list.');
    expect(emptyAccountTabText('all', 'x')).toBe('x');
  });
});

describe('DeniedUsersView tabs', () => {
  it("shows every tab's count, a clinician under either word counted once", () => {
    const view = show();
    expect(view.getByLabelText('All, 3')).toBeTruthy();
    expect(view.getByLabelText('Clinicians, 2')).toBeTruthy();
    expect(view.getByLabelText('Triage, 1')).toBeTruthy();
    expect(view.getByLabelText('All, 3').props.accessibilityState.selected).toBe(true);
    for (const name of ['Dana Old', 'Dima New', 'Tala Triage']) expect(view.getAllByText(new RegExp(name)).length).toBeGreaterThan(0);
    expect(view.queryByText(/Amal Approved/)).toBeNull();
    expect(view.queryByText(/Wafa Waiting/)).toBeNull();
  });

  it('lists only the people of the tab picked, and keeps the counts', () => {
    const view = show();
    act(() => {
      fireEvent.press(view.getByTestId('denied-tab-clinicians'));
    });
    expect(view.getByLabelText('Clinicians, 2').props.accessibilityState.selected).toBe(true);
    expect(view.getAllByText(/Dana Old/).length).toBeGreaterThan(0);
    expect(view.getAllByText(/Dima New/).length).toBeGreaterThan(0);
    expect(view.queryByText(/Tala Triage/)).toBeNull();
    act(() => {
      fireEvent.press(view.getByTestId('denied-tab-triage'));
    });
    expect(view.queryByText(/Dana Old/)).toBeNull();
    expect(view.getAllByText(/Tala Triage/).length).toBeGreaterThan(0);
    expect(view.getByLabelText('All, 3')).toBeTruthy();
  });

  it("says so on an empty tab and keeps the tabs to go back", () => {
    mockDb.current!.exec(`DELETE FROM users WHERE account_type = '${TRIAGE}'`);
    const view = show();
    act(() => {
      fireEvent.press(view.getByTestId('denied-tab-triage'));
    });
    expect(view.getByText('No triage accounts in this list.')).toBeTruthy();
    expect(view.getByTestId('denied-tab-all')).toBeTruthy();
  });
});
