// MissionRequestsView (admin parity M3): the card list, the counts as filters, and the review
// sheet: Approve opens it, the note goes with the decision, and a refusal stays in the sheet.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { CLINICIAN } from '@firstline/shared/user';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import { MissionRequestsView } from '../MissionRequestsView';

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
  usePowerSyncQuery: (sql: string) => ({
    data: mockDb.current!.prepare(sql).all(),
    error: null,
    loading: false,
    isRefetching: false,
    refetch: jest.fn(),
  }),
}));
jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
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
    FormFooter: (p: { onSubmit: () => void; submitLabel?: string; submitTestID?: string }) => (
      <Pressable testID={p.submitTestID} onPress={p.onSubmit}>
        <Text>{p.submitLabel}</Text>
      </Pressable>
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
        {props.data.length === 0 ? part(props.ListEmptyComponent) : props.data.map((item, index) => (
          <View key={index}>{props.renderItem({ item, index }) as React.ReactNode}</View>
        ))}
      </View>
    ),
  };
});

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const show = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider><MissionRequestsView /></ThemeProvider>
    </SafeAreaProvider>,
  );

function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE mission_requests (id TEXT PRIMARY KEY, user_id TEXT, mission_id TEXT,
    status TEXT, reviewed_by TEXT, reviewed_at TEXT, review_notes TEXT, created_at TEXT, updated_at TEXT)`);
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, email TEXT, account_type TEXT)');
  db.exec('CREATE TABLE missions (id TEXT PRIMARY KEY, name TEXT, country TEXT)');
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run('u1', 'Sara', 'Khalil', 'sara@example.org', CLINICIAN);
  db.prepare('INSERT INTO missions VALUES (?, ?, ?)').run('m1', 'Amman Spring', 'Jordan');
  const add = db.prepare(
    'INSERT INTO mission_requests (id, user_id, mission_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  add.run('r1', 'u1', 'm1', 'pending', '2026-12-10 09:00:00Z');
  add.run('r2', 'u1', 'm1', 'denied', '2026-11-10 09:00:00Z');
  return db;
}

describe('MissionRequestsView', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    mockDb.current = seed();
    fetchMock.mockReset();
    (global as unknown as { fetch: unknown }).fetch = fetchMock;
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('shows the pending requests with counts, and the denied ones from their count', () => {
    const screen = show();
    expect(screen.getByLabelText('Pending: 1')).toBeTruthy();
    expect(screen.getByLabelText('Denied: 1')).toBeTruthy();
    expect(screen.getByText('Sara Khalil')).toBeTruthy();
    expect(screen.getByText('Amman Spring')).toBeTruthy();
    expect(screen.getAllByLabelText('Approve the request from Sara Khalil')).toHaveLength(1);

    fireEvent.press(screen.getByLabelText('Denied: 1'));
    expect(screen.queryByLabelText('Approve the request from Sara Khalil')).toBeNull();
    expect(screen.getByTestId('mission-request-r2')).toBeTruthy();
    expect(screen.queryByTestId('mission-request-r1')).toBeNull();
  });

  it('sends the note with the approval and closes the sheet', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, text: () => Promise.resolve('{}') });
    const screen = show();
    fireEvent.press(screen.getByLabelText('Approve the request from Sara Khalil'));
    expect(screen.getByText('Approve Mission Join Request')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Notes'), 'Welcome aboard');
    await act(async () => {
      fireEvent.press(screen.getByTestId('mission-request-confirm'));
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      requestId: 'r1',
      action: 'approve',
      reviewNotes: 'Welcome aboard',
    });
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Done', 'Request approved.'));
    expect(screen.getByLabelText('Pending: 0')).toBeTruthy();
  });

  it("keeps the sheet open with the route's sentence when it refuses", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: () => Promise.resolve(JSON.stringify({ message: 'Request has already been reviewed' })),
    });
    const screen = show();
    fireEvent.press(screen.getByLabelText('Deny the request from Sara Khalil'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('mission-request-confirm'));
    });
    expect(await screen.findByText('Request has already been reviewed')).toBeTruthy();
    expect(screen.getByText('Deny Mission Join Request')).toBeTruthy();
    expect(Alert.alert).not.toHaveBeenCalled();
  });
});
