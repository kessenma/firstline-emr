// Chart Access Record on the phone (admin parity M6b): the running looks and the record from
// the server with the admin's token, ending a look with a reason (the look leaves the list),
// a filter sent the web's way, "Load more", the CSV handed to the share path, a shorter
// retention asked first (D10), a demo shown and not changed, and no connection said plainly
// (D6) instead of an empty list.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('../../../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('../../../../../utils/admin/shareCsvFile', () => ({ shareCsvFile: jest.fn(async () => undefined) }));
// The date picker needs the native module; a stand-in that sets a day when pressed.
jest.mock('../../../../form/DatePickerField', () => {
  const { Pressable, Text } = require('react-native');
  return {
    DatePickerField: (p: { label: string; onChange: (d: Date) => void }) => (
      <Pressable testID={`date-${p.label}`} onPress={() => p.onChange(new Date(2026, 11, 1))}>
        <Text>{p.label}</Text>
      </Pressable>
    ),
  };
});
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
          <Text>Keep</Text>
        </Pressable>
      </View>
    ),
  };
});

import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import ChartAccessRecordView from '../ChartAccessRecordView';

const { shareCsvFile } = jest.requireMock('../../../../../utils/admin/shareCsvFile') as { shareCsvFile: jest.Mock };

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (node: React.ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>{node}</ThemeProvider>
    </SafeAreaProvider>,
  );

const LOOK = {
  id: '11111111-1111-4111-8111-111111111111',
  patientId: 'p-1',
  reason: 'Covering the night shift on ward 3',
  startedAt: '2026-12-30T01:00:00.000Z',
  endsAt: new Date(Date.now() + 5 * 3600_000).toISOString(),
  user: { id: 'u-2', name: 'Omar Said', email: 'omar@example.test' },
  patient: { id: 'p-1', displayName: 'Samir Awad' },
};

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  occurredAt: '2026-12-20T09:15:00.000Z',
  recordedAt: '2026-12-20T09:15:00.000Z',
  action: 'open',
  source: 'web',
  reason: null,
  user: { id: 'u-1', name: 'Sara Haddad', email: 'sara@example.test' },
  patient: { id: 'p-2', displayName: 'Rania Barakat' },
  ...over,
});

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}
const calls: Call[] = [];
let looks: unknown[] = [];
let pages: Record<number, { rows: unknown[]; total: number }> = {};
let offline = false;

const answer = (status: number, body: unknown, text?: string) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => text ?? JSON.stringify(body),
});

const fetchMock = jest.fn(async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
  calls.push({
    url,
    method: init.method ?? 'GET',
    headers: init.headers ?? {},
    body: init.body ? JSON.parse(init.body) : undefined,
  });
  if (offline) throw new TypeError('Network request failed');
  const path = url.replace('https://clinic.example.test/api', '');
  if (path.startsWith('/admin/GET/chart-looks')) return answer(200, { looks });
  if (path.startsWith('/admin/GET/chart-access') && path.includes('format=csv')) {
    return answer(200, null, 'When,Person\n2026-12-20,Sara Haddad\n');
  }
  if (path.startsWith('/admin/GET/chart-access')) {
    const page = Number(/[?&]page=(\d+)/.exec(path)?.[1] ?? 1);
    const p = pages[page] ?? { rows: [], total: 0 };
    return answer(200, { ...p, page, limit: 50, retentionDays: 2190, people: [{ id: 'u-1', name: 'Sara Haddad', email: 'sara@example.test' }] });
  }
  if (path === '/admin/POST/end-chart-look') {
    looks = [];
    return answer(200, { look: { ...LOOK, endedAt: new Date().toISOString() } });
  }
  if (path === '/admin/POST/chart-access-retention') return answer(200, { retentionDays: 365, removed: 3 });
  return answer(404, { error: 'Not found' });
});

beforeEach(() => {
  calls.length = 0;
  looks = [LOOK];
  pages = { 1: { rows: [row('r1'), row('r2', { action: 'look', source: 'phone', reason: 'Night cover' })], total: 2 } };
  offline = false;
  fetchMock.mockClear();
  shareCsvFile.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
});

const gets = (part: string) => calls.filter(c => c.url.includes(part));

describe('ChartAccessRecordView', () => {
  it('shows the running looks and the record, read with the admin token', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByText('Covering the night shift on ward 3')).toBeTruthy());
    await waitFor(() => expect(view.getByText('2 entries')).toBeTruthy());
    expect(view.getByText('Omar Said')).toBeTruthy();
    expect(view.getAllByText('Sara Haddad').length).toBeGreaterThan(0);
    expect(view.getByText('Started a 24-hour look')).toBeTruthy();
    expect(view.getByText('Reason: Night cover')).toBeTruthy();
    const first = gets('/admin/GET/chart-access?')[0];
    expect(first.headers.Authorization).toBe('Bearer tok');
    expect(first.url).toContain('page=1&limit=50&people=1');
    // The retention choice shows the server's period.
    expect(view.getByLabelText('How long the record is kept: 6 years').props.accessibilityState).toEqual({ selected: true });
  });

  it('ends a look with a reason, and the look leaves the list', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByTestId(`end-look-${LOOK.id}`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`end-look-${LOOK.id}`));
    expect(view.getByTestId('end-look-sheet')).toBeTruthy();
    fireEvent.changeText(view.getByTestId('end-look-reason'), '  Shift is over  ');
    await act(async () => {
      fireEvent.press(view.getByTestId('end-look-confirm'));
    });
    const post = gets('/admin/POST/end-chart-look')[0];
    expect(post.method).toBe('POST');
    expect(post.body).toEqual({ lookId: LOOK.id, reason: 'Shift is over' });
    await waitFor(() =>
      expect(view.getByText('Nobody is looking at a chart outside their care team right now.')).toBeTruthy(),
    );
    expect(view.queryByTestId('end-look-sheet')).toBeNull();
  });

  it('keeps the sheet open with the server words when the look already ended', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByTestId(`end-look-${LOOK.id}`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`end-look-${LOOK.id}`));
    fetchMock.mockImplementationOnce(async () => answer(409, { error: 'This look has already ended' }));
    await act(async () => {
      fireEvent.press(view.getByTestId('end-look-confirm'));
    });
    await waitFor(() => expect(view.getByText('This look has already ended')).toBeTruthy());
    expect(view.getByTestId('end-look-sheet')).toBeTruthy();
  });

  it('sends a filter the web way and starts again from page 1', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByText('2 entries')).toBeTruthy());
    fireEvent.press(view.getByTestId('chart-access-filters'));
    await act(async () => {
      fireEvent.press(view.getByLabelText('What: Exported the chart'));
    });
    await act(async () => {
      fireEvent.press(view.getByTestId('date-From'));
    });
    const last = gets('/admin/GET/chart-access?').pop()!;
    expect(last.url).toContain('page=1');
    expect(last.url).toContain('action=export');
    expect(last.url).toContain(`from=${encodeURIComponent(new Date(2026, 11, 1).toISOString())}`);
    await waitFor(() => expect(view.getByText('Clear')).toBeTruthy());
    // A tap on a row's person filters by that person.
    await act(async () => {
      fireEvent.press(view.getAllByText('Sara Haddad')[0]);
    });
    expect(gets('/admin/GET/chart-access?').pop()!.url).toContain('userId=u-1');
  });

  it('loads more pages', async () => {
    pages = {
      1: { rows: [row('a'), row('b')], total: 3 },
      2: { rows: [row('c')], total: 3 },
    };
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByText('2 of 3 entries')).toBeTruthy());
    await act(async () => {
      fireEvent.press(view.getByText('Load more'));
    });
    await waitFor(() => expect(view.getByText('3 entries')).toBeTruthy());
    expect(gets('page=2').length).toBe(1);
    expect(view.queryByText('Load more')).toBeNull();
  });

  it('hands the CSV of the filtered record to the share path', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByText('2 entries')).toBeTruthy());
    await act(async () => {
      fireEvent.press(view.getByTestId('chart-access-export'));
    });
    const csv = gets('format=csv')[0];
    expect(csv.headers.Authorization).toBe('Bearer tok');
    expect(shareCsvFile).toHaveBeenCalledTimes(1);
    expect(shareCsvFile.mock.calls[0][0]).toMatch(/^chart-access-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(shareCsvFile.mock.calls[0][1]).toBe('When,Person\n2026-12-20,Sara Haddad\n');
  });

  it('asks before a shorter retention, then saves it', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByLabelText('How long the record is kept: 1 year')).toBeTruthy());
    fireEvent.press(view.getByLabelText('How long the record is kept: 1 year'));
    expect(gets('chart-access-retention')).toHaveLength(0);
    expect(view.getByText('Keep the record for less time?')).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByText('Save'));
    });
    expect(gets('chart-access-retention')[0].body).toEqual({ days: 365 });
    await waitFor(() => expect(view.getByText('Saved. 3 older entries were removed.')).toBeTruthy());
  });

  it('saves a longer retention without asking', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByLabelText('How long the record is kept: 10 years')).toBeTruthy());
    await act(async () => {
      fireEvent.press(view.getByLabelText('How long the record is kept: 10 years'));
    });
    expect(gets('chart-access-retention')[0].body).toEqual({ days: 3650 });
    expect(view.queryByText('Keep the record for less time?')).toBeNull();
  });

  it('shows the retention and does not offer a change on a demo', async () => {
    const view = wrap(<ChartAccessRecordView demo />);
    await waitFor(() => expect(view.getByText(/^6 years\. .*shown, not changed\.$/)).toBeTruthy());
    expect(view.queryByLabelText('How long the record is kept: 1 year')).toBeNull();
  });

  it('says there is no connection instead of showing an empty record', async () => {
    offline = true;
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getAllByText(/^No connection\./).length).toBe(2));
    expect(view.queryByText('No chart has been opened since the record started.')).toBeNull();
    expect(view.queryByText('Nobody is looking at a chart outside their care team right now.')).toBeNull();
  });

  it('keeps the looks it has and says a refresh got no answer', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByTestId(`end-look-${LOOK.id}`)).toBeTruthy());
    offline = true;
    await act(async () => {
      fireEvent.press(view.getByLabelText('Refresh the 24-hour looks'));
    });
    await waitFor(() => expect(view.getByText(/^No connection\./)).toBeTruthy());
    expect(view.getByTestId(`end-look-${LOOK.id}`)).toBeTruthy();
  });

  it('puts the keyboard away on Return in the end sheet, so its buttons show', async () => {
    const view = wrap(<ChartAccessRecordView />);
    await waitFor(() => expect(view.getByTestId(`end-look-${LOOK.id}`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`end-look-${LOOK.id}`));
    const field = view.getByTestId('end-look-reason');
    expect(field.props.submitBehavior).toBe('blurAndSubmit');
    expect(field.props.returnKeyType).toBe('done');
  });
});
