// The phone's drugs sheet screen, caller by caller (drugs-on-a-mission, phase DR3). The screen
// is drawn whole, with the real hook and the real statements; only the phone's database and
// the network are stand-ins:
//
//   the database   `mockRows`: the rows this phone holds, by table; `mockWritten`: every
//                  statement the screen ran
//   the server     `mockGet`: answers a read of the sheet, or nothing at all
//
// Made-up drugs, people and a made-up mission. Every number is a test value.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import { ANESTHESIA_LEAD_MARKER, SHEET_NUMBER_MESSAGE, SHEET_READ_ONLY } from '@firstline/shared/anesthesia';
import { ANESTHESIA_RECORD_FEATURE } from '@firstline/shared/beta-features';
import { CLINICIAN } from '@firstline/shared/user';
import { FEATURE_OFF_SCREEN } from '../../../utils/anesthesia/feature';
import { LEAVE_FORM_TITLE } from '../../../components/patient-chart/anesthesia/parts';
import { USER_SPECIALTIES_KEY } from '../../../db/specialtySql';

jest.setTimeout(30_000);

const M = 'made-up-mission';

// ── The phone's database ────────────────────────────────────────────────────────────────────
let mockRows: Record<string, Record<string, unknown>[]>;
const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => {
  if (options?.enabled === false) return { data: undefined, error: null };
  const table = /FROM\s+([a-z_]+)/i.exec(sql)?.[1] ?? '';
  return { data: mockRows[table] ?? [], error: null };
});
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
let mockConnected = false;
jest.mock('../../../hooks/powersync/useSyncStatus', () => ({
  useSyncConnection: () => ({ isConnected: mockConnected, isConnecting: false, connectionQuality: 'good' }),
}));
let mockWritten: { sql: string; params: unknown[] }[];
jest.mock('../../../services/powersync/PowerSyncService', () => ({
  PowerSyncService: {
    getInstance: () => ({
      getDatabase: () => ({
        writeTransaction: async (work: (tx: { execute: (sql: string, params: unknown[]) => Promise<void> }) => Promise<void>) =>
          work({
            execute: async (sql, params) => {
              mockWritten.push({ sql, params });
            },
          }),
      }),
    }),
  },
}));

// ── The organization's profile, the account, the server ────────────────────────────────────
let mockProfile: { betaFeatures: string[] } | null;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockProfile, displayName: 'Made-up clinic' }),
}));
let mockUser: { id: string; isAdmin: boolean; accountType: string; firstName: string; lastName: string } | null;
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
const mockGet = jest.fn(async (_path: string): Promise<{ status: number; data?: unknown; error?: string }> => ({ status: 0, error: 'Network request failed' }));
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({
  apiClient: { get: (path: string) => mockGet(path), put: (...args: unknown[]) => mockPut(...args), post: (...args: unknown[]) => mockPut(...args) },
}));

// ── The frame around the screen ─────────────────────────────────────────────────────────────
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ goBack: mockGoBack, canGoBack: () => true, navigate: jest.fn(), dispatch: jest.fn(), setOptions: mockSetOptions, addListener: () => () => undefined }),
  useRoute: () => ({ params: { missionId: 'made-up-mission' } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});

import MissionDrugsScreen from '../MissionDrugsScreen';
import { useMissionDrugSheet } from '../../../hooks/useMissionDrugSheet';

const sheetRow = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id,
  mission_id: M,
  scope_key: M,
  drug_key: null,
  name,
  strength: null,
  amount_unit: 'boxes',
  on_site: 'yes',
  amount: 20,
  amount_note: null,
  on_site_by_name: 'Test Sara',
  on_site_at: '2026-06-01 09:00:00.000Z',
  needed: 1,
  needed_amount: 40,
  needed_note: null,
  needed_by_name: 'Test Sara',
  needed_at: '2026-06-01 09:00:00.000Z',
  note: null,
  source: 'team',
  updated_by_name: 'Test Sara',
  updated_at: '2026-06-01 09:00:00.000Z',
  created_at: '2026-06-01 09:00:00.000Z',
  ...more,
});

const person = (id: string, isAdmin = false) => ({ id, isAdmin, accountType: CLINICIAN, firstName: 'Test', lastName: 'Keeper' });

beforeEach(() => {
  mockRows = {
    mission_drug_sheet_rows: [sheetRow('r1', 'Testdrug A'), sheetRow('r2', 'Testdrug B', { amount: 60 })],
    drug_sheet_typed: [],
    drug_sheet_said: [],
    mission_anesthesia_settings: [],
    missions: [{ id: M, name: 'Made-up mission', status: 'active' }],
    team_members: ['u-lead', 'u-nurse'].map((id) => ({ mission_id: M, user_id: id, kind: 'mission', left_at: null })),
    mission_roles: [{ mission_id: M, scope_key: M, user_id: 'u-lead', role: ANESTHESIA_LEAD_MARKER }],
    users: [{ id: 'u-lead', [USER_SPECIALTIES_KEY]: '["Anesthesia"]' }],
    drug_list: [],
  };
  mockWritten = [];
  mockConnected = false;
  mockProfile = { betaFeatures: [ANESTHESIA_RECORD_FEATURE] };
  mockUser = person('u-lead');
  mockQuery.mockClear();
  mockGet.mockClear();
  mockPut.mockClear();
  mockGoBack.mockClear();
});

describe('read by everyone on the mission, with no connection too', () => {
  it('a member who is not a keeper reads the sheet offline and has no edit control', async () => {
    mockUser = person('u-nurse');
    const view = render(<MissionDrugsScreen />);
    expect(view.getByText('Drugs on this mission')).toBeTruthy();
    expect(view.getByText('Made-up mission')).toBeTruthy();
    expect(view.getByText('Testdrug A')).toBeTruthy();
    expect(view.getByText('Yes · 20 boxes')).toBeTruthy();
    expect(view.getByText(/^short by 20 boxes · needed typed .+ ago, on site typed .+ ago$/)).toBeTruthy();
    expect(view.queryAllByText('Change')).toHaveLength(0);
    expect(view.getByText(SHEET_READ_ONLY)).toBeTruthy();
    // No connection: nothing is asked of the server, and nothing is written.
    await act(async () => undefined);
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockWritten).toEqual([]);
  });

  it('someone who is not on the mission is shown no row, whatever this phone holds', () => {
    mockUser = person('u-stranger');
    const view = render(<MissionDrugsScreen />);
    expect(view.queryByText('Testdrug A')).toBeNull();
    expect(view.getByText('Nothing is on this sheet yet.')).toBeTruthy();
  });

  it('the Short filter lists the rows the shared function answers for, in the same order', () => {
    const view = render(<MissionDrugsScreen />);
    fireEvent.press(view.getByLabelText('Show: Short'));
    expect(view.getByText('Testdrug A')).toBeTruthy();
    expect(view.queryByText('Testdrug B')).toBeNull();
    fireEvent.press(view.getByLabelText('Show: Needed'));
    expect(view.getByText('Testdrug B')).toBeTruthy();
  });
});

describe('changed by a keeper, with no connection too', () => {
  it('a save is written on this phone at once, part by part, and sends nothing itself', async () => {
    const view = render(<MissionDrugsScreen />);
    fireEvent.press(view.getByLabelText('Change Testdrug A'));
    fireEvent.changeText(view.getByTestId('drug-sheet-number-on-site'), '12');
    fireEvent.press(view.getByTestId('drug-sheet-save'));
    await waitFor(() => expect(mockWritten.length).toBeGreaterThan(0), { timeout: 5000 });
    expect(mockWritten[0].sql).toBe(
      'UPDATE mission_drug_sheet_rows SET on_site = ?, amount = ?, amount_note = ?, on_site_by_name = ?, on_site_at = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ?',
    );
    expect(mockWritten[0].params.slice(0, 4)).toEqual(['yes', 12, null, 'Test Keeper']);
    expect(mockWritten[1]).toMatchObject({ sql: expect.stringContaining('INSERT INTO drug_sheet_typed'), params: expect.arrayContaining(['r1', 'on_site', JSON.stringify({ onSite: 'yes', amount: 20, amountNote: null }), 'boxes']) });
    // The screen asks the server for nothing and sends nothing: the upload queue does, later.
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
    // The form closes once the change is written.
    await waitFor(() => expect(view.queryByTestId('drug-sheet-form-r1')).toBeNull(), { timeout: 5000 });
  });

  it('a number that is not a whole number is refused where it was typed: nothing is written and the typed text stays', async () => {
    const view = render(<MissionDrugsScreen />);
    fireEvent.press(view.getByLabelText('Change Testdrug A'));
    fireEvent.changeText(view.getByTestId('drug-sheet-number-on-site'), '12.5');
    fireEvent.press(view.getByTestId('drug-sheet-save'));
    expect(view.getByText(SHEET_NUMBER_MESSAGE)).toBeTruthy();
    expect(view.getByTestId('drug-sheet-number-on-site').props.value).toBe('12.5');
    await act(async () => undefined);
    expect(mockWritten).toEqual([]);
  });

  it('a save with nothing changed writes nothing and closes the form', async () => {
    const view = render(<MissionDrugsScreen />);
    fireEvent.press(view.getByLabelText('Change Testdrug A'));
    fireEvent.press(view.getByTestId('drug-sheet-save'));
    await waitFor(() => expect(view.queryByTestId('drug-sheet-form-r1')).toBeNull(), { timeout: 5000 });
    expect(mockWritten).toEqual([]);
  });

  it('leaving with a changed form asks first; with nothing changed Back leaves at once', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<MissionDrugsScreen />);
    fireEvent.press(view.getByTestId('drug-sheet-back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByLabelText('Change Testdrug A'));
    fireEvent.changeText(view.getByTestId('drug-sheet-note'), 'a made-up note');
    fireEvent.press(view.getByTestId('drug-sheet-back'));
    expect(alert.mock.calls[0][0]).toBe(LEAVE_FORM_TITLE);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });
});

describe('with a connection', () => {
  it("asks the server for the sheet and keeps the day's clash lines it lists", async () => {
    mockConnected = true;
    const line = { id: 'c1', rowId: 'r1', part: 'on_site', before: null, after: { onSite: 'yes', amount: 12 }, byName: 'Test Omar', typedAt: null, at: '2027-01-02T11:30:00.000Z', via: 'web', kept: false };
    mockGet.mockResolvedValueOnce({ status: 200, data: { mission: { id: M, name: 'Made-up mission', completed: false }, keepers: 'lead', may: [], rows: [{ id: 'r1', clashes: [line] }, { id: 'r2', clashes: [] }] } });
    render(<MissionDrugsScreen />);
    await waitFor(() => expect(mockWritten.length).toBe(2), { timeout: 5000 });
    expect(mockGet).toHaveBeenCalledWith('/api/anesthesia/drug-sheet?missionId=made-up-mission');
    expect(mockWritten[0]).toEqual({ sql: "DELETE FROM drug_sheet_said WHERE scope_key = ? AND kind = 'clashes'", params: [M] });
    expect(mockWritten[1].params).toEqual(expect.arrayContaining(['r1:clashes', 'r1', M, 'clashes', JSON.stringify([line])]));
    // What the server says a caller may do is not kept: the door stays the shared rule's.
    expect(JSON.stringify(mockWritten)).not.toContain('"may"');
  });

  it('a server that refuses the read changes nothing on the phone', async () => {
    mockConnected = true;
    mockGet.mockResolvedValueOnce({ status: 404, error: 'Not found' });
    const view = render(<MissionDrugsScreen />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(mockWritten).toEqual([]);
    expect(view.getByText('Testdrug A')).toBeTruthy();
  });
});

describe('the hook behind the screen keeps the door shut too', () => {
  it('opens no form for someone who is not a keeper, and saves nothing once the door has closed on an open form', async () => {
    mockUser = person('u-nurse');
    const closed = renderHook(() => useMissionDrugSheet(M));
    act(() => closed.result.current.on.edit('r1'));
    expect(closed.result.current.draft).toBeNull();

    // A keeper opens a form and types; then the mark is taken away while the form is open.
    mockUser = person('u-lead');
    const open = renderHook(() => useMissionDrugSheet(M));
    act(() => open.result.current.on.edit('r1'));
    act(() => void open.result.current.on.change({ amountNote: 'a made-up note' }));
    expect(open.result.current.draft).toMatchObject({ amountNote: 'a made-up note' });
    mockRows.mission_roles = [];
    open.rerender({});
    expect(open.result.current.doors.keep).toBe(false);
    act(() => open.result.current.on.save());
    await act(async () => undefined);
    expect(mockWritten).toEqual([]);
    // What was typed is still held.
    expect(open.result.current.draft).toMatchObject({ amountNote: 'a made-up note' });
  });
});

describe('with the record switched off', () => {
  it('draws its sentence and a way back, runs no query and sends no request', async () => {
    mockProfile = { betaFeatures: [] };
    mockConnected = true;
    const view = render(<MissionDrugsScreen />);
    expect(view.getByText(FEATURE_OFF_SCREEN)).toBeTruthy();
    expect(view.queryByText('Testdrug A')).toBeNull();
    await act(async () => undefined);
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
  });
});
