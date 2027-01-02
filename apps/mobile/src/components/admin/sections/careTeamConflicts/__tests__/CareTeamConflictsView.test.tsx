// Care Team Conflicts on the phone (admin parity M6a): the open conflicts from the synced
// table with names, the resolve sheet (pick the lead, optional note), the route's body, the
// conflict leaving the list once the server takes it and staying with the server's words when
// it refuses. The chart banner's Resolve opens the same sheet for its own conflict.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import type { CareTeamConflict } from '@firstline/shared/patient';
import { SafeAreaProvider } from 'react-native-safe-area-context';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };
const mockDb: { current: Db | null } = { current: null };

jest.mock('../../../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: (sql: string, params: unknown[] = [], options: { enabled?: boolean } = {}) => ({
    data: options.enabled === false ? undefined : mockDb.current!.prepare(sql).all(...params),
    error: null,
    loading: false,
    isLoading: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
}));
jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
// The real schema needs @powersync/react-native (untransformed ESM under jest).
jest.mock('../../../../../db/powerSyncSchema', () => ({ TABLES: { CARE_TEAM_CONFLICTS: 'care_team_conflicts' } }));
// The shared form layout pulls in the bottom sheet and reanimated; a plain stand-in keeps what
// this test reads (body, error line, the submit button).
jest.mock('../../../../form/FormLayout', () => {
  const { View, Text, Pressable } = require('react-native');
  return {
    FormLayout: (p: { children: React.ReactNode; footer?: React.ReactNode; error?: string | null }) => (
      <View>
        {p.children}
        {p.error ? <Text>{p.error}</Text> : null}
        {p.footer}
      </View>
    ),
    FormFooter: (p: { onSubmit: () => void; onCancel: () => void; submitLabel?: string; submitTestID?: string }) => (
      <View>
        <Pressable testID={p.submitTestID} onPress={p.onSubmit}>
          <Text>{p.submitLabel}</Text>
        </Pressable>
        <Pressable onPress={p.onCancel}>
          <Text>Cancel</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock('@shopify/flash-list', () => {
  const { View } = require('react-native');
  const part = (c: unknown) => (typeof c === 'function' ? (c as () => unknown)() : c);
  return {
    FlashList: (props: {
      data: unknown[];
      renderItem: (a: { item: unknown; index: number }) => unknown;
      ListEmptyComponent?: unknown;
    }) => (
      <View>
        {props.data.length === 0
          ? part(props.ListEmptyComponent)
          : props.data.map((item, index) => <View key={index}>{props.renderItem({ item, index }) as React.ReactNode}</View>)}
      </View>
    ),
  };
});

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import CareTeamConflictsView from '../CareTeamConflictsView';
import { ChartConflictResolve } from '../../../../patient-chart/ChartConflictResolve';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (node: React.ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>{node}</ThemeProvider>
    </SafeAreaProvider>,
  );

const fetchMock = jest.fn();

function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE care_team_conflicts (id TEXT PRIMARY KEY, patient_id TEXT, conflicting_user_ids TEXT,
    status TEXT, resolved_by TEXT, resolved_at TEXT, resolution_notes TEXT, created_at TEXT)`);
  db.exec('CREATE TABLE patients (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT)');
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, email TEXT, account_type TEXT)');
  const c = db.prepare('INSERT INTO care_team_conflicts VALUES (?, ?, ?, ?, NULL, NULL, NULL, ?)');
  c.run('c1', 'p1', '{u1,u2}', 'unresolved', '2026-12-20 09:15:00Z');
  c.run('c2', 'p2', '["u1","u3"]', 'resolved', '2026-12-21 09:15:00Z');
  const p = db.prepare('INSERT INTO patients VALUES (?, ?, ?)');
  p.run('p1', 'Samir', 'Awad');
  p.run('p2', 'Rania', 'Barakat');
  const u = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)');
  u.run('u1', 'James', 'Lead', 'james@example.test', CLINICIAN);
  u.run('u2', 'Sara', 'Other', 'sara@example.test', TRIAGE);
  return db;
}

beforeEach(() => {
  mockDb.current = seed();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

const ok = () => ({ ok: true, status: 200, json: async () => ({ success: true }) });

describe('CareTeamConflictsView', () => {
  it('lists the open conflicts with the patient and the clinicians', () => {
    const view = wrap(<CareTeamConflictsView />);
    expect(view.getByText('1 open conflict. Each patient keeps one lead clinician; pick who keeps it.')).toBeTruthy();
    expect(view.getByText('Samir Awad')).toBeTruthy();
    expect(view.getByText(/James Lead/)).toBeTruthy();
    expect(view.getByText(/Sara Other/)).toBeTruthy();
    // The resolved one is not listed.
    expect(view.queryByText('Rania Barakat')).toBeNull();
  });

  it('asks for a choice, then sends it with the note and drops the conflict', async () => {
    fetchMock.mockResolvedValueOnce(ok());
    const view = wrap(<CareTeamConflictsView />);
    fireEvent.press(view.getByLabelText('Resolve conflict for Samir Awad'));
    expect(view.getByTestId('resolve-conflict-sheet')).toBeTruthy();
    fireEvent.press(view.getByTestId('resolve-conflict-confirm'));
    expect(view.getByText('Choose the lead clinician first.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.press(view.getByLabelText('James Lead'));
    fireEvent.changeText(view.getByLabelText('Resolution notes'), 'Operated first');
    fireEvent.press(view.getByTestId('resolve-conflict-confirm'));
    await waitFor(() => expect(view.queryByTestId('resolve-conflict-sheet')).toBeNull(), { timeout: 5000 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://clinic.example.test/api/patient/care-team/resolve-conflict');
    expect(JSON.parse(init.body)).toEqual({ conflictId: 'c1', winnerUserId: 'u1', resolutionNotes: 'Operated first' });
    expect(view.getByText('No unresolved care team conflicts.')).toBeTruthy();
  }, 15000);

  it("keeps the sheet open with the server's words when it refuses", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ error: 'Only an admin or a lead can settle this.' }),
    });
    const view = wrap(<CareTeamConflictsView />);
    fireEvent.press(view.getByLabelText('Resolve conflict for Samir Awad'));
    fireEvent.press(view.getByLabelText('Sara Other'));
    fireEvent.press(view.getByTestId('resolve-conflict-confirm'));
    await view.findByText('Only an admin or a lead can settle this.');
    expect(view.getByTestId('resolve-conflict-sheet')).toBeTruthy();
    expect(view.getAllByText('Samir Awad').length).toBeGreaterThan(0);
  });

  it('says so when there is no open conflict', () => {
    mockDb.current!.exec("UPDATE care_team_conflicts SET status = 'resolved'");
    const view = wrap(<CareTeamConflictsView />);
    expect(view.getByText('No unresolved care team conflicts.')).toBeTruthy();
    expect(view.queryByText(/open conflicts?\./)).toBeNull();
  });
});

describe('ChartConflictResolve', () => {
  const chartConflict: CareTeamConflict = {
    id: 'c1',
    patientId: 'p1',
    conflictingUserIds: ['u1', 'u2'],
    status: 'unresolved',
    createdAt: '2026-12-20 09:15:00Z',
  };

  it("opens the sheet for the chart's conflict and sends the choice", async () => {
    fetchMock.mockResolvedValueOnce(ok());
    const view = wrap(<ChartConflictResolve conflicts={[chartConflict]} />);
    fireEvent.press(view.getByTestId('chart-conflict-resolve'));
    expect(view.getByText('Samir Awad')).toBeTruthy();
    fireEvent.press(view.getByLabelText('Sara Other'));
    fireEvent.press(view.getByTestId('resolve-conflict-confirm'));
    await waitFor(() => expect(view.queryByTestId('resolve-conflict-sheet')).toBeNull(), { timeout: 5000 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ conflictId: 'c1', winnerUserId: 'u2' });
    // The wait above may take its full 5 s on a slow CI runner: the test needs more than jest's 5 s.
  }, 15000);

  it('shows nothing without a conflict', () => {
    const view = wrap(<ChartConflictResolve conflicts={[]} />);
    expect(view.queryByTestId('chart-conflict-resolve')).toBeNull();
  });
});
