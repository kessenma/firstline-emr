// The phone's Anesthesia settings screen, caller by caller (round 2, phase 13). The screen is
// drawn whole, with the real hook and the real requests; only the phone's database and the
// network are stand-ins:
//
//   the database   `mockRows`: the rows this phone holds, by table
//   the server     `mockServer`: a made-up server that holds one mission's settings, says who
//                  may change them, and can be cut off or told to refuse
//
// The server decides who may change a setting. Every test below tells the server what to say
// and then reads what the screen does with it; nothing on the phone is told who the person is.
// Made-up people and a made-up mission. Every number is a test value.
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import {
  ANESTHESIA_LEAD_MARKER,
  ASKING_THE_SERVER,
  HELD_CHANGED_WHERE,
  LEVELS_NEED_A_CONNECTION,
  LEVEL_IS_A_LABEL,
  NEEDS_A_CONNECTION,
  READ_ONLY_COMPLETED,
  READ_ONLY_MEMBER,
  SAVE_FAILED,
  SAVE_REFUSED_KEPT,
  SETTINGS_ARE_DEFAULTS,
  SETTINGS_PAGE_TITLE,
  SETTINGS_SAVED,
  SETTING_WORDS,
  SWITCH_OFF,
  SWITCH_ON,
  adminHeldLines,
  builtInDestinations,
  levelLine,
  mergeMissionAnesthesiaSettings,
  missionAnesthesiaDefaults,
  type MissionAnesthesiaSettings,
  type MissionAnesthesiaSettingsRow,
} from '@firstline/shared/anesthesia';
import { ANESTHESIA_BETA_NOTE, ANESTHESIA_RECORD_FEATURE } from '@firstline/shared/beta-features';
import { MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import { FEATURE_OFF_SCREEN } from '../../../utils/anesthesia/feature';
import { LEAVE_FORM_LEAVE, LEAVE_FORM_MESSAGE, LEAVE_FORM_STAY, LEAVE_FORM_TITLE } from '../../../components/patient-chart/anesthesia/parts';
import { USER_SPECIALTIES_KEY } from '../../../db/specialtySql';

jest.setTimeout(30_000);

const M = 'made-up-mission';
const ON = { betaFeatures: [ANESTHESIA_RECORD_FEATURE] };

// ── The phone's database ────────────────────────────────────────────────────────────────────
let mockRows: Record<string, Record<string, unknown>[]>;
const mockQuery = jest.fn((sql: string, _params?: unknown[], options?: { enabled?: boolean }) => {
  if (options?.enabled === false) return { data: undefined, error: null };
  // The table the query reads: its last FROM (a person's specialties are a subquery before it).
  const table = [...sql.matchAll(/FROM\s+([a-z_]+)/gi)].pop()?.[1] ?? '';
  return { data: mockRows[table] ?? [], error: null };
});
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string, params?: unknown[], options?: { enabled?: boolean }) => mockQuery(sql, params, options),
}));
let mockConnected = true;
jest.mock('../../../hooks/powersync/useSyncStatus', () => ({
  useSyncConnection: () => ({ isConnected: mockConnected, isConnecting: false, connectionQuality: 'good' }),
}));
jest.mock('../../../hooks/useFacePhotos', () => ({ useFacePhotos: () => () => null }));

// ── The organization's profile: the one gate of the record ─────────────────────────────────
let mockProfile: { betaFeatures: string[] } | null;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockProfile, displayName: 'Made-up clinic' }),
}));

// ── The server ──────────────────────────────────────────────────────────────────────────────
interface Server {
  /** False: no answer at all, as without a connection. */
  reachable: boolean;
  /** What the server says of THIS caller. The phone is never told why. */
  canEdit: boolean;
  /** The caller's name, as the server writes it on a change. */
  callerName: string;
  row: MissionAnesthesiaSettingsRow | null;
  /** When set, the next change is refused with this. */
  refuse: { status: number; error: string } | null;
  levels: Record<string, string> | null;
}
let mockServer: Server;
const mockSettings = (): MissionAnesthesiaSettings => mockServer.row ?? missionAnesthesiaDefaults();
const mockAnswer = () => ({ status: 200, data: { settings: mockSettings(), row: mockServer.row, canEdit: mockServer.canEdit } });
const OFFLINE = { status: 0, error: 'Network request failed' };
let mockClock = 0;

const mockGet = jest.fn(async (path: string) => {
  if (!mockServer.reachable) return OFFLINE;
  if (path.startsWith('/api/anesthesia/mission-settings')) return mockAnswer();
  if (path.startsWith('/api/anesthesia-settings/team')) {
    if (!mockServer.levels) return { status: 403, error: 'No.' };
    const team = Object.entries(mockServer.levels).map(([id, level]) => ({ id, name: id, image: null, specialties: [], level, markers: [] }));
    return { status: 200, data: { team, localStaff: [] } };
  }
  if (path === '/api/anesthesia/clearance-setting') return { status: 200, data: { rule: 'triage', applied: true } };
  return { status: 404, error: 'Not Found' };
});
const mockPut = jest.fn(async (_path: string, body: Record<string, unknown>) => {
  if (!mockServer.reachable) return OFFLINE;
  if (mockServer.refuse) return mockServer.refuse;
  const { missionId: _missionId, ...input } = body;
  mockClock += 1;
  const stamp = `2027-01-01T10:0${mockClock}:00.000Z`;
  mockServer.row = {
    ...mergeMissionAnesthesiaSettings(mockServer.row, input),
    id: 'row-1',
    missionId: M,
    scopeKey: M,
    updatedById: 'u-caller',
    updatedByName: mockServer.callerName,
    updatedAt: stamp,
    createdAt: mockServer.row?.createdAt ?? stamp,
  };
  return { status: 200, data: { settings: mockSettings(), row: mockServer.row, canEdit: true } };
});
jest.mock('../../../services/api', () => ({
  apiClient: {
    get: (path: string) => mockGet(path),
    put: (path: string, body: Record<string, unknown>) => mockPut(path, body),
  },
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
// What removes the screen without the header's arrow (Android's Back, the iPhone's swipe) is
// heard as `beforeRemove`; a test sends one with `mockRemove()` and reads what was dispatched.
type RemoveEvent = { preventDefault: () => void; data: { action: { type: string } } };
let mockBeforeRemove: ((e: RemoveEvent) => void)[] = [];
const mockDispatch = jest.fn();
const mockSetOptions = jest.fn();
/** Whether the iPhone's swipe back is on, as the screen last set it. */
const mockSwipeOn = () => mockSetOptions.mock.calls[mockSetOptions.mock.calls.length - 1]?.[0]?.gestureEnabled;
const mockRemove = (type = 'GO_BACK') => {
  const e = { preventDefault: jest.fn(), data: { action: { type } } };
  [...mockBeforeRemove].forEach((heard) => heard(e));
  return e;
};
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({
    goBack: mockGoBack,
    canGoBack: () => true,
    navigate: jest.fn(),
    getParent: () => undefined,
    dispatch: mockDispatch,
    setOptions: mockSetOptions,
    addListener: (name: string, heard: (e: RemoveEvent) => void) => {
      if (name !== 'beforeRemove') return () => undefined;
      mockBeforeRemove.push(heard);
      return () => {
        mockBeforeRemove = mockBeforeRemove.filter((h) => h !== heard);
      };
    },
  }),
  useRoute: () => ({ params: { missionId: 'made-up-mission' } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});

import MissionAnesthesiaSettingsScreen from '../MissionAnesthesiaSettingsScreen';

// ── The rows of one made-up mission ─────────────────────────────────────────────────────────
const user = (id: string, first: string, last: string, specialties: string[]) => ({
  id,
  first_name: first,
  last_name: last,
  [USER_SPECIALTIES_KEY]: JSON.stringify(specialties),
  authorized: 1,
});

function rowsOfTheMission(): Record<string, Record<string, unknown>[]> {
  return {
    missions: [{ id: M, name: 'Made-up mission', status: 'active' }],
    users: [user('u-lead', 'Made-up', 'Lead', ['Anesthesia']), user('u-nurse', 'Made-up', 'Nurse', ['Anesthesia']), user('u-surgeon', 'Made-up', 'Surgeon', ['Spine'])],
    team_members: ['u-lead', 'u-nurse', 'u-surgeon'].map((id) => ({ mission_id: M, user_id: id, kind: 'mission', left_at: null })),
    mission_roles: [{ mission_id: M, scope_key: M, user_id: 'u-lead', role: ANESTHESIA_LEAD_MARKER }],
    mission_local_staff: [{ mission_id: M, scope_key: M, name: 'Made-up Local', role: 'Recovery nurse', active: 1 }],
    mission_anesthesia_settings: [],
  };
}

/** The settings row as it reaches the phone by sync: column names, 0/1, a spaced time. */
function syncedRow(row: MissionAnesthesiaSettingsRow): Record<string, unknown> {
  return {
    id: row.id,
    mission_id: row.missionId,
    scope_key: row.scopeKey,
    drip_figure: row.dripFigure ? 1 : 0,
    list_last_round: row.listLastRound ? 1 : 0,
    recovery_round_minutes: row.recoveryRoundMinutes,
    destinations: JSON.stringify(row.destinations),
    sheet_keepers: row.sheetKeepers,
    updated_by_name: row.updatedByName,
    updated_at: row.updatedAt.replace('T', ' '),
  };
}

/** The screen once the server has answered (or has been found out of reach). */
async function open() {
  const view = render(<MissionAnesthesiaSettingsScreen />);
  await waitFor(() => expect(view.queryByText(ASKING_THE_SERVER)).toBeNull(), { timeout: 5000 });
  return view;
}

const control = (view: ReturnType<typeof render>, id: string) => view.getByTestId(id);
const isLocked = (view: ReturnType<typeof render>) =>
  control(view, 'anesthesia-setting-dripFigure-switch').props.disabled === true &&
  control(view, 'anesthesia-setting-listLastRound-switch').props.disabled === true &&
  control(view, 'anesthesia-setting-minutes-input').props.editable === false &&
  view.queryByTestId('anesthesia-settings-save') === null &&
  view.queryByTestId('anesthesia-new-place') === null;
const stateOf = (view: ReturnType<typeof render>, id: 'dripFigure' | 'listLastRound') =>
  control(view, `anesthesia-setting-${id}-state`).props.children as string;

async function flip(view: ReturnType<typeof render>, id: 'dripFigure' | 'listLastRound', to: boolean) {
  await act(async () => {
    fireEvent(control(view, `anesthesia-setting-${id}-switch`), 'valueChange', to);
  });
}
async function save(view: ReturnType<typeof render>) {
  await act(async () => {
    fireEvent.press(control(view, 'anesthesia-settings-save'));
  });
}

beforeEach(() => {
  mockRows = rowsOfTheMission();
  mockProfile = ON;
  mockConnected = true;
  mockClock = 0;
  mockServer = {
    reachable: true,
    canEdit: true,
    callerName: 'Made-up Lead',
    row: null,
    refuse: null,
    levels: { 'u-lead': 'Anesthesiologist', 'u-nurse': 'Nurse anesthetist, in training', 'u-surgeon': 'Not stated' },
  };
  mockQuery.mockClear();
  mockGet.mockClear();
  mockPut.mockClear();
  mockGoBack.mockClear();
  mockDispatch.mockClear();
  mockSetOptions.mockClear();
  mockBeforeRemove = [];
});

describe("the mission's lead", () => {
  it('sees the page with the exact words of the record, the mission and the four settings as they are', async () => {
    const view = await open();
    expect(view.getByText(ANESTHESIA_BETA_NOTE)).toBeTruthy();
    expect(view.getByText(SETTINGS_PAGE_TITLE)).toBeTruthy();
    expect(view.getByText('Made-up mission')).toBeTruthy();
    expect(view.getByText(SETTINGS_ARE_DEFAULTS)).toBeTruthy();
    for (const words of Object.values(SETTING_WORDS)) {
      expect(view.getByText(words.label)).toBeTruthy();
      expect(view.getByText(words.help)).toBeTruthy();
    }
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_OFF);
    expect(stateOf(view, 'listLastRound')).toBe(SWITCH_ON);
    expect(control(view, 'anesthesia-setting-minutes-input').props.value).toBe(String(missionAnesthesiaDefaults().recoveryRoundMinutes));
  });

  it('can change the settings once the server said so: no control is locked and Save is there', async () => {
    const view = await open();
    expect(control(view, 'anesthesia-setting-dripFigure-switch').props.disabled).toBe(false);
    expect(control(view, 'anesthesia-setting-minutes-input').props.editable).toBe(true);
    expect(view.getByTestId('anesthesia-settings-save')).toBeTruthy();
    expect(view.queryByText(READ_ONLY_MEMBER)).toBeNull();
    expect(view.queryByText(NEEDS_A_CONNECTION)).toBeNull();
  });

  it('a setting saved is sent at once, alone, and read back with the name of who changed it', async () => {
    const view = await open();
    await flip(view, 'dripFigure', true);
    expect(mockPut).not.toHaveBeenCalled();
    await save(view);
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(mockPut).toHaveBeenCalledWith('/api/anesthesia/mission-settings', { missionId: M, dripFigure: true });
    expect(view.getByText(SETTINGS_SAVED)).toBeTruthy();
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_ON);
    expect(view.getByTestId('anesthesia-settings-last-changed').props.children).toMatch(/^Last changed by Made-up Lead, /);
    expect(view.queryByText(SETTINGS_ARE_DEFAULTS)).toBeNull();

    // Closed and opened again: the server still holds it, and the row that has synced says the same.
    view.unmount();
    mockRows.mission_anesthesia_settings = [syncedRow(mockServer.row!)];
    const again = await open();
    expect(stateOf(again, 'dripFigure')).toBe(SWITCH_ON);
    expect(again.getByTestId('anesthesia-settings-last-changed').props.children).toMatch(/^Last changed by Made-up Lead, \d{1,2} Jan 2027, \d\d:\d\d\.$/);
    expect(mockPut).toHaveBeenCalledTimes(1);
  });

  it('the minutes are sent as typed, and a value that is no whole number in range is never sent', async () => {
    const view = await open();
    await act(async () => {
      fireEvent.changeText(control(view, 'anesthesia-setting-minutes-input'), '20');
    });
    await save(view);
    expect(mockPut).toHaveBeenLastCalledWith('/api/anesthesia/mission-settings', { missionId: M, recoveryRoundMinutes: 20 });

    await act(async () => {
      fireEvent.changeText(control(view, 'anesthesia-setting-minutes-input'), '2.5');
    });
    await save(view);
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('anesthesia-settings-invalid')).toBeTruthy();
    // What was typed stays as typed: nothing rounds it.
    expect(control(view, 'anesthesia-setting-minutes-input').props.value).toBe('2.5');
  });

  it('a place switched off and a place added are sent as the list of this mission', async () => {
    const view = await open();
    const places = missionAnesthesiaDefaults();
    expect(places.destinations).toEqual([]);
    const builtIn = builtInDestinations();
    await act(async () => {
      fireEvent(control(view, `anesthesia-place-${builtIn[0].key}-switch`), 'valueChange', false);
    });
    await act(async () => {
      fireEvent.changeText(control(view, 'anesthesia-new-place'), 'Made-up guest house');
    });
    await act(async () => {
      fireEvent.press(control(view, 'anesthesia-add-place'));
    });
    expect(view.getByText('Made-up guest house')).toBeTruthy();
    // The same name twice is said, and not added.
    await act(async () => {
      fireEvent.changeText(control(view, 'anesthesia-new-place'), 'made-up guest house');
    });
    await act(async () => {
      fireEvent.press(control(view, 'anesthesia-add-place'));
    });
    expect(view.getByTestId('anesthesia-place-error')).toBeTruthy();
    await save(view);
    expect(mockPut).toHaveBeenCalledTimes(1);
    const sent = mockPut.mock.calls[0][1] as { destinations: { key: string; label: string }[] };
    expect(sent.destinations.map((d) => d.label)).toEqual([...builtIn.slice(1).map((d) => d.label), 'Made-up guest house']);
    expect(Object.keys(sent).sort()).toEqual(['destinations', 'missionId']);
  });
});

describe('an admin', () => {
  it('gets the same page: the server says an admin may change the settings, the phone does not work it out', async () => {
    mockServer.callerName = 'Made-up Admin';
    // No marker row on the phone for this person: the answer alone unlocks the controls.
    mockRows.mission_roles = [];
    const view = await open();
    expect(isLocked(view)).toBe(false);
    await flip(view, 'listLastRound', false);
    await save(view);
    expect(mockPut).toHaveBeenCalledWith('/api/anesthesia/mission-settings', { missionId: M, listLastRound: false });
    expect(view.getByTestId('anesthesia-settings-last-changed').props.children).toMatch(/^Last changed by Made-up Admin, /);
  });
});

describe('a member who is not the lead', () => {
  it('reads the page, with the shared sentence on who can change the settings, and can change nothing', async () => {
    mockServer.canEdit = false;
    const view = await open();
    expect(view.getByText(READ_ONLY_MEMBER)).toBeTruthy();
    expect(isLocked(view)).toBe(true);
    // A switch that is told to move does not: the server said no.
    await flip(view, 'dripFigure', true);
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_OFF);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('a marker row on the phone changes nothing: only the answer of the server counts', async () => {
    // The phone still holds a marker row for a person whose mark the server has since taken away.
    mockServer.canEdit = false;
    const view = await open();
    expect(mockRows.mission_roles).toHaveLength(1);
    expect(isLocked(view)).toBe(true);
  });

  it('on a completed mission the sentence is the one for a completed mission', async () => {
    mockServer.canEdit = false;
    mockRows.missions = [{ id: M, name: 'Made-up mission', status: 'completed' }];
    const view = await open();
    expect(view.getByText(READ_ONLY_COMPLETED)).toBeTruthy();
    expect(view.queryByText(READ_ONLY_MEMBER)).toBeNull();
  });

  it('a person the server does not let see the mission gets the same read-only page', async () => {
    mockGet.mockImplementationOnce(async () => ({ status: 404, error: 'Not Found' }));
    const view = await open();
    expect(view.getByText(READ_ONLY_MEMBER)).toBeTruthy();
    expect(isLocked(view)).toBe(true);
  });
});

describe('the record switched off for the organization', () => {
  it('draws none of the page, runs no query and sends no request', async () => {
    mockProfile = { betaFeatures: [] };
    const view = render(<MissionAnesthesiaSettingsScreen />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.getByText(FEATURE_OFF_SCREEN)).toBeTruthy();
    expect(view.queryByTestId('anesthesia-settings-page')).toBeNull();
    expect(view.queryByText(SETTINGS_PAGE_TITLE)).toBeNull();
    expect(view.queryByText(SETTING_WORDS.dripFigure.label)).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('a page left open stops reading and asking the moment the record is switched off', async () => {
    const view = await open();
    mockQuery.mockClear();
    mockGet.mockClear();
    mockProfile = { betaFeatures: [] };
    view.rerender(<MissionAnesthesiaSettingsScreen />);
    expect(view.queryByTestId('anesthesia-settings-page')).toBeNull();
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
  });
});

describe('no connection', () => {
  it('shows the settings this phone holds, locked, with the line that a connection is needed, and sends nothing', async () => {
    mockServer.reachable = false;
    mockRows.mission_anesthesia_settings = [
      syncedRow({
        ...missionAnesthesiaDefaults(),
        dripFigure: true,
        recoveryRoundMinutes: 25,
        id: 'row-1',
        missionId: M,
        scopeKey: M,
        updatedById: 'u-lead',
        updatedByName: 'Made-up Lead',
        updatedAt: '2027-01-01T09:00:00.000Z',
        createdAt: '2027-01-01T09:00:00.000Z',
      }),
    ];
    const view = await open();
    expect(view.getByText(NEEDS_A_CONNECTION)).toBeTruthy();
    // As they are: what the phone holds, not the defaults.
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_ON);
    expect(control(view, 'anesthesia-setting-minutes-input').props.value).toBe('25');
    expect(isLocked(view)).toBe(true);
    await flip(view, 'dripFigure', false);
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_ON);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('before the server has answered the controls are locked too', async () => {
    let answerNow: (value: unknown) => void = () => undefined;
    mockGet.mockImplementationOnce(() => new Promise((resolve) => (answerNow = resolve)) as never);
    const view = render(<MissionAnesthesiaSettingsScreen />);
    expect(view.getByText(ASKING_THE_SERVER)).toBeTruthy();
    expect(isLocked(view)).toBe(true);
    await act(async () => {
      answerNow(mockAnswer());
    });
    expect(view.queryByText(ASKING_THE_SERVER)).toBeNull();
    expect(isLocked(view)).toBe(false);
  });

  it('a change made just as the connection goes is not kept to send later: it stays on screen and is sent again by hand', async () => {
    const view = await open();
    await flip(view, 'dripFigure', true);
    mockServer.reachable = false;
    await save(view);
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(view.getByText(SAVE_FAILED)).toBeTruthy();
    expect(view.getByText(NEEDS_A_CONNECTION)).toBeTruthy();
    // What was set is still shown, locked; the server holds nothing of it.
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_ON);
    expect(isLocked(view)).toBe(true);
    expect(mockServer.row).toBeNull();

    // The connection is back. Nothing goes out by itself.
    mockServer.reachable = true;
    await act(async () => {
      fireEvent.press(control(view, 'anesthesia-settings-retry'));
    });
    await waitFor(() => expect(view.queryByText(NEEDS_A_CONNECTION)).toBeNull());
    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(mockServer.row).toBeNull();
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_ON);
    // The person sends it.
    await save(view);
    expect(mockPut).toHaveBeenCalledTimes(2);
    expect(mockServer.row?.dripFigure).toBe(true);
    expect(view.getByText(SETTINGS_SAVED)).toBeTruthy();
  });

  it('asks the server again when the connection comes back', async () => {
    mockServer.reachable = false;
    mockConnected = false;
    const view = await open();
    expect(isLocked(view)).toBe(true);
    mockServer.reachable = true;
    mockConnected = true;
    view.rerender(<MissionAnesthesiaSettingsScreen />);
    await waitFor(() => expect(isLocked(view)).toBe(false));
    expect(view.queryByText(NEEDS_A_CONNECTION)).toBeNull();
  });
});

describe('a change the server refuses', () => {
  const SENTENCE = 'A made-up sentence of the server on who may change these.';

  it("shows the server's sentence as it came, keeps what was set, and locks the form", async () => {
    const view = await open();
    await flip(view, 'dripFigure', true);
    mockServer.refuse = { status: 403, error: SENTENCE };
    await save(view);
    expect(view.getByText(`${SENTENCE} ${SAVE_REFUSED_KEPT}`)).toBeTruthy();
    expect(stateOf(view, 'dripFigure')).toBe(SWITCH_ON);
    expect(isLocked(view)).toBe(true);
    expect(mockServer.row).toBeNull();
    // Locked for good on this page: nothing is tried again.
    expect(mockPut).toHaveBeenCalledTimes(1);
  });
});

describe('the team', () => {
  it('lists the members this phone holds, the lead first with the label from the shared file', async () => {
    const view = await open();
    expect(view.getByText('Made-up Lead')).toBeTruthy();
    expect(view.getByText('Made-up Nurse')).toBeTruthy();
    expect(view.getByText('Made-up Surgeon')).toBeTruthy();
    expect(view.getByTestId('anesthesia-team-u-lead-label').props.children).toBe(MISSION_ROLE_LABELS[ANESTHESIA_LEAD_MARKER].label);
    expect(view.queryByTestId('anesthesia-team-u-nurse-label')).toBeNull();
    expect(view.getByText('Made-up Local')).toBeTruthy();
  });

  it("with a connection each person has the level line, in the server's words, and the note that a level is a label", async () => {
    const view = await open();
    await waitFor(() => expect(view.getByText(LEVEL_IS_A_LABEL)).toBeTruthy());
    expect(view.getByTestId('anesthesia-team-u-lead-level').props.children).toBe(levelLine('Anesthesiologist'));
    expect(view.getByTestId('anesthesia-team-u-nurse-level').props.children).toBe(levelLine('Nurse anesthetist, in training'));
    expect(view.getByTestId('anesthesia-team-u-surgeon-level').props.children).toBe(levelLine('Not stated'));
    expect(view.queryByText(LEVELS_NEED_A_CONNECTION)).toBeNull();
  });

  it('without a connection the team is still there and no level line is drawn or guessed', async () => {
    mockServer.reachable = false;
    const view = await open();
    expect(view.getByText('Made-up Lead')).toBeTruthy();
    expect(view.getByTestId('anesthesia-team-u-lead-label')).toBeTruthy();
    for (const id of ['u-lead', 'u-nurse', 'u-surgeon']) expect(view.queryByTestId(`anesthesia-team-${id}-level`)).toBeNull();
    expect(view.queryByText(/^Level:/)).toBeNull();
    expect(view.getByText(LEVELS_NEED_A_CONNECTION)).toBeTruthy();
    expect(view.queryByText(LEVEL_IS_A_LABEL)).toBeNull();
  });
});

describe('what an admin holds', () => {
  it("is shown read-only in the web page's words, each list with the line that its editor is on the web", async () => {
    const view = await open();
    await waitFor(() => expect(view.getByTestId('anesthesia-held-clearance')).toBeTruthy());
    const held = view.getByTestId('anesthesia-settings-held');
    for (const line of adminHeldLines({ drugs: [], templates: [], limitTableId: null, clearanceRule: 'triage' })) {
      expect(within(held).getByText(line.label)).toBeTruthy();
      expect(within(held).getByText(line.value)).toBeTruthy();
    }
    expect(view.getByText(HELD_CHANGED_WHERE.drug_list!)).toBeTruthy();
    expect(view.getByText(HELD_CHANGED_WHERE.templates!)).toBeTruthy();
    expect(view.getByText(HELD_CHANGED_WHERE.limit_table!)).toBeTruthy();
    // Nothing in the block can be pressed or typed into.
    expect(held.findAll((node) => typeof node.props.onPress === 'function' || typeof node.props.onChangeText === 'function')).toHaveLength(0);
  });
});

describe('Back', () => {
  it('goes back', async () => {
    const view = await open();
    fireEvent.press(view.getByTestId('anesthesia-settings-back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  describe('with a setting changed and not saved', () => {
    type Button = { text: string; style?: string; onPress?: () => void };
    let alert: jest.SpyInstance;
    const asked = () => alert.mock.calls.map((c) => ({ title: c[0] as string, message: c[1] as string, buttons: c[2] as Button[] }));
    const answer = async (text: string) => {
      const buttons = asked()[asked().length - 1].buttons;
      await act(async () => {
        buttons.find((b) => b.text === text)?.onPress?.();
      });
    };
    beforeEach(() => {
      alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    });
    afterEach(() => alert.mockRestore());

    it('with nothing changed nothing is asked, whichever way the screen is left', async () => {
      const view = await open();
      expect(mockRemove().preventDefault).not.toHaveBeenCalled();
      fireEvent.press(view.getByTestId('anesthesia-settings-back'));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(alert).not.toHaveBeenCalled();
    });

    it("the header's arrow asks once, in the words every form of the record asks with, and leaves only on the answer", async () => {
      const view = await open();
      await flip(view, 'dripFigure', true);
      fireEvent.press(view.getByTestId('anesthesia-settings-back'));
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(asked()).toHaveLength(1);
      expect(asked()[0].title).toBe(LEAVE_FORM_TITLE);
      expect(asked()[0].message).toBe(LEAVE_FORM_MESSAGE);
      expect(asked()[0].buttons.map((b) => b.text)).toEqual([LEAVE_FORM_STAY, LEAVE_FORM_LEAVE]);
      // "Keep editing": still here, with what was set still set.
      await answer(LEAVE_FORM_STAY);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(stateOf(view, 'dripFigure')).toBe(SWITCH_ON);
      // Asked again, and this time left. Leaving saves nothing.
      fireEvent.press(view.getByTestId('anesthesia-settings-back'));
      await answer(LEAVE_FORM_LEAVE);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(asked()).toHaveLength(2);
      expect(mockPut).not.toHaveBeenCalled();
      // Once answered, the way out is not held a second time.
      expect(mockRemove().preventDefault).not.toHaveBeenCalled();
      expect(asked()).toHaveLength(2);
    });

    it("Android's Back is held, asks once, and goes on only on the answer", async () => {
      const view = await open();
      await flip(view, 'dripFigure', true);
      const held = mockRemove('POP');
      expect(held.preventDefault).toHaveBeenCalledTimes(1);
      expect(asked()).toHaveLength(1);
      expect(asked()[0].title).toBe(LEAVE_FORM_TITLE);
      expect(mockDispatch).not.toHaveBeenCalled();
      // A second Back while the question is open is held too, and asks nothing more (seen on a
      // simulator: two questions, one over the other).
      expect(mockRemove('POP').preventDefault).toHaveBeenCalledTimes(1);
      fireEvent.press(view.getByTestId('anesthesia-settings-back'));
      expect(asked()).toHaveLength(1);
      // "Keep editing" closes the question; the next Back asks again, once.
      await answer(LEAVE_FORM_STAY);
      mockRemove('POP');
      expect(asked()).toHaveLength(2);
      expect(mockDispatch).not.toHaveBeenCalled();
      await answer(LEAVE_FORM_LEAVE);
      expect(mockDispatch).toHaveBeenCalledWith({ type: 'POP' });
      expect(mockPut).not.toHaveBeenCalled();
      expect(view.getByTestId('anesthesia-settings-page')).toBeTruthy();
    });

    it("the iPhone's swipe back is off while a change is not saved, and on again once there is none", async () => {
      const view = await open();
      expect(mockSwipeOn()).toBe(true);
      await flip(view, 'dripFigure', true);
      expect(mockSwipeOn()).toBe(false);
      await flip(view, 'dripFigure', false);
      expect(mockSwipeOn()).toBe(true);
      await flip(view, 'dripFigure', true);
      await save(view);
      expect(mockSwipeOn()).toBe(true);
    });

    it('a switch put back as it was, or a change that is saved, is nothing to ask about', async () => {
      const view = await open();
      await flip(view, 'dripFigure', true);
      await flip(view, 'dripFigure', false);
      expect(mockRemove().preventDefault).not.toHaveBeenCalled();
      await flip(view, 'dripFigure', true);
      await save(view);
      expect(view.getByText(SETTINGS_SAVED)).toBeTruthy();
      expect(mockRemove().preventDefault).not.toHaveBeenCalled();
      fireEvent.press(view.getByTestId('anesthesia-settings-back'));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(alert).not.toHaveBeenCalled();
    });
  });
});
