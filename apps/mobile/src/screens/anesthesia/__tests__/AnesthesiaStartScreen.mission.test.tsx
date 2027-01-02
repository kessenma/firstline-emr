// The "Start a case" screen and the mission of the case, at the level where queries run.
//
// Held here:
// - with the anesthesia record off the screen asks the phone's tables nothing about missions
//   and draws no form;
// - with it on, the question comes from four tables this phone holds (so it is the same with
//   no connection), each asked for this patient or whole, and no server is called;
// - until each table has answered there is no form, so no question appears or goes under a
//   finger; a table that cannot be read counts as empty and the case can still start;
// - what the form settled on is what the case is started with.
// Made-up people and missions only.
import React from 'react';
import { act, fireEvent, render, type RenderAPI } from '@testing-library/react-native';
import { MONITORS, STAFFING_MODES, TECHNIQUES, TEMPLATES } from '@firstline/shared/anesthesia';

let mockBetaFeatures: string[] | undefined;
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockBetaFeatures ? { betaFeatures: mockBetaFeatures } : {} }),
}));

type Answer = { data: Record<string, unknown>[] | undefined; error: Error | null };
let mockTables: Record<string, Answer> = {};
const mockQuery = jest.fn((sql: unknown, _params?: unknown, _options?: unknown): Answer => {
  const table = /FROM (\w+)/.exec(String(sql))?.[1] ?? '';
  return mockTables[table] ?? { data: [], error: null };
});
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: unknown, params?: unknown, options?: unknown) => mockQuery(sql, params, options),
}));
jest.mock('../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
const mockStartCase = jest.fn(async (..._args: unknown[]) => 'case-new');
jest.mock('../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => ({ id: 'user-me', name: 'Dr Test', deviceId: 'device-1' }),
  currentUserId: () => 'user-me',
  startCase: (...args: unknown[]) => mockStartCase(...args),
}));
jest.mock('../../../hooks/useSecureScreen', () => ({ useSecureScreen: jest.fn() }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
const mockNavigation = { goBack: jest.fn(), replace: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: { patientId: 'patient-1' } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View };
});
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: 1 }),
}));
jest.mock('../../../components/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../components/ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));

import AnesthesiaStartScreen from '../AnesthesiaStartScreen';

jest.setTimeout(30_000);

const AMMAN = { id: 'mission-amman', name: 'Made-up Amman', status: 'active' };
const BEIRUT = { id: 'mission-beirut', name: 'Made-up Beirut', status: 'active' };
const rows = (data: Record<string, unknown>[]): Answer => ({ data, error: null });
const LINE = 'This case goes on Made-up Amman, the mission this patient is planned on.';
const missionReads = () =>
  mockQuery.mock.calls.filter(([sql]) => /FROM (surgical_cases|case_list|missions|team_members)\b/.test(String(sql)) && /mission_id|FROM missions/.test(String(sql)));

function fillTheRest(view: RenderAPI) {
  fireEvent.changeText(view.getByLabelText('Operation'), 'Test operation');
  fireEvent.press(view.getByLabelText(`Staffing: ${STAFFING_MODES.find((m) => m.key === 'provider')!.label}`));
  fireEvent.changeText(view.getByLabelText('Surgeon'), 'Dr Made-up');
  fireEvent.changeText(view.getByLabelText('Anesthesia provider'), 'Dr Also Made-up');
  fireEvent.press(view.getByLabelText(`Technique: ${TECHNIQUES[0]}`));
  fireEvent.press(view.getByLabelText(`Template: ${TEMPLATES[0].name}`));
  for (const m of MONITORS) fireEvent.press(view.getByLabelText(`${m.label}: In use`));
}
const pressStart = async (view: RenderAPI) => {
  await act(async () => {
    fireEvent.press(view.getByTestId('anesthesia-start-button'));
  });
};

beforeEach(() => {
  mockBetaFeatures = ['anesthesia_record'];
  mockTables = { missions: rows([AMMAN, BEIRUT]) };
  mockQuery.mockClear();
  mockStartCase.mockClear();
  mockNavigation.replace.mockClear();
});

describe('Start a case: where the mission comes from', () => {
  it('with the anesthesia record off nothing is asked of the tables and no form is drawn', () => {
    mockBetaFeatures = undefined;
    const view = render(<AnesthesiaStartScreen />);
    expect(mockQuery).not.toHaveBeenCalled();
    expect(view.queryByTestId('anesthesia-start-case')).toBeNull();
    expect(view.queryByText(/mission/i)).toBeNull();
  });

  it('reads the four tables the phone holds: the patient’s cases by the patient, missions and members whole', () => {
    mockTables.surgical_cases = rows([{ mission_id: AMMAN.id, status: 'planned', cancelled_at: null }]);
    const view = render(<AnesthesiaStartScreen />);
    expect(view.getByTestId('anesthesia-start-mission-line').props.children).toBe(LINE);
    const asked = Object.fromEntries(missionReads().map(([sql, params, options]) => [/FROM (\w+)/.exec(String(sql))![1], { params, options }]));
    expect(asked).toEqual({
      surgical_cases: { params: ['patient-1'], options: { enabled: true } },
      case_list: { params: ['patient-1'], options: { enabled: true } },
      missions: { params: [], options: { enabled: true } },
      team_members: { params: [], options: { enabled: true } },
    });
  });

  it('planned on one mission: the case is started with it', async () => {
    mockTables.case_list = rows([{ mission_id: AMMAN.id, status: 'planned', cancelled_at: null }]);
    const view = render(<AnesthesiaStartScreen />);
    fillTheRest(view);
    await pressStart(view);
    expect(mockStartCase).toHaveBeenCalledTimes(1);
    expect(mockStartCase.mock.calls[0]).toEqual(['patient-1', expect.objectContaining({ operation: 'Test operation' }), AMMAN.id]);
    expect(mockNavigation.replace).toHaveBeenCalledWith('AnesthesiaCase', { caseId: 'case-new' });
  });

  it('planned on none, on two missions themselves: the pick is what the case is started with', async () => {
    mockTables.team_members = rows([
      { user_id: 'user-me', mission_id: AMMAN.id, kind: 'mission', left_at: null },
      { user_id: 'user-me', mission_id: BEIRUT.id, kind: 'mission', left_at: null },
    ]);
    const view = render(<AnesthesiaStartScreen />);
    fillTheRest(view);
    await pressStart(view);
    expect(mockStartCase).not.toHaveBeenCalled();
    fireEvent.press(view.getByLabelText('Mission: Made-up Beirut'));
    await pressStart(view);
    expect(mockStartCase.mock.calls[0]?.[2]).toBe(BEIRUT.id);
  });

  it('planned on none and on no mission: nothing is asked and the case is started with no mission', async () => {
    const view = render(<AnesthesiaStartScreen />);
    expect(view.queryByText(/mission/i)).toBeNull();
    fillTheRest(view);
    await pressStart(view);
    expect(mockStartCase.mock.calls[0]).toEqual(['patient-1', expect.anything(), null]);
  });

  it('until each table has answered there is no form', () => {
    mockTables.team_members = { data: undefined, error: null };
    const view = render(<AnesthesiaStartScreen />);
    expect(view.queryByTestId('anesthesia-start-case')).toBeNull();
    mockTables.team_members = rows([]);
    view.rerender(<AnesthesiaStartScreen />);
    expect(view.getByTestId('anesthesia-start-case')).toBeTruthy();
  });

  it('a table that cannot be read counts as empty: the form opens and the case can start', async () => {
    mockTables.case_list = { data: undefined, error: new Error('no such table') };
    const view = render(<AnesthesiaStartScreen />);
    expect(view.getByTestId('anesthesia-start-case')).toBeTruthy();
    fillTheRest(view);
    await pressStart(view);
    expect(mockStartCase.mock.calls[0]?.[2]).toBeNull();
  });
});
