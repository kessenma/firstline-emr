// The Stanford Emergency Manual from an open case (plan D19): the button is above every tab and
// above an open form, and opening and closing the manual leaves the case exactly as it was: a
// dose typed but not yet saved is still there, and nothing was charted. Made-up people only.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockCaseRow: Record<string, unknown>;
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases WHERE id = \?/.test(sql) ? [mockCaseRow] : [],
  error: null,
}));
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => mockQuery(sql),
}));
jest.mock('../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
let mockBetaFeatures: string[] = ['anesthesia_record'];
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: mockBetaFeatures } }),
}));

// Every write the case screen can make. None of them may run because the manual was opened.
const mockMe = { id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' };
const mockWrites = {
  addControlledDrug: jest.fn(async () => {}),
  addDose: jest.fn(async () => {}),
  addEvent: jest.fn(async () => {}),
  addFluid: jest.fn(async () => {}),
  addRecoveryNote: jest.fn(async () => {}),
  addRound: jest.fn(async () => {}),
  handOverCharting: jest.fn(async () => {}),
  saveChecklistPause: jest.fn(async () => {}),
  sendUnsentAgain: jest.fn(async () => {}),
  setSkippedSteps: jest.fn(async () => {}),
  signCase: jest.fn(async () => {}),
  strikeEntry: jest.fn(async () => {}),
  takeCharting: jest.fn(async () => {}),
};
jest.mock('../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => mockMe,
  ...mockWrites,
}));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { accountType: 'Doctor' } }) }));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../contexts/TabBarVisibilityContext', () => ({
  useTabBarVisibility: () => ({ hideTabBar: jest.fn(), showTabBar: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ goBack: jest.fn() }),
  useRoute: () => ({ params: { caseId: 'case-1' } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../../../components/ui/Tabs', () => {
  const { View } = require('react-native');
  const Pass = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  return { Tabs: Pass, TabsList: Pass, TabsTrigger: Pass };
});
jest.mock('../../../components/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../components/ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../components/PrivacyCover', () => ({ PrivacyCover: () => null }));

// The PDF viewer and the file: stand-ins. The real ones were looked at on a simulator.
const mockPdf: { props: Record<string, any> | null } = { props: null };
jest.mock('react-native-pdf', () => {
  const ReactLocal = require('react');
  const { View } = require('react-native');
  const Pdf = ReactLocal.forwardRef((props: Record<string, any>, _ref: unknown) => {
    mockPdf.props = props;
    return <View testID="manual-pdf" />;
  });
  return { __esModule: true, default: Pdf };
});
jest.mock('../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));

import AnesthesiaCaseScreen from '../AnesthesiaCaseScreen';

async function openCase() {
  const view = render(<AnesthesiaCaseScreen />);
  await waitFor(() => expect(view.getByTestId('anesthesia-case-stage')).toBeTruthy());
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

async function openManual(view: ReturnType<typeof render>) {
  fireEvent.press(view.getByTestId('anesthesia-emergency-manual'));
  await waitFor(() => expect(view.getByTestId('manual-pdf')).toBeTruthy());
}

const noWrites = () => {
  for (const [name, write] of Object.entries(mockWrites)) {
    // Opening a case nobody charts yet takes charting; this case is already charted here.
    expect({ name, calls: write.mock.calls.length }).toEqual({ name, calls: 0 });
  }
};

describe('the emergency manual from an open case', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockBetaFeatures = ['anesthesia_record'];
    mockPdf.props = null;
    mockCaseRow = {
      id: 'case-1',
      patient_id: 'patient-1',
      operation: 'Tibial nail',
      staffing_mode: 'provider',
      technique: 'Spinal',
      template_key: 'spinal',
      status: 'running',
      charting_user_id: 'user-1',
      charting_user_name: 'Dr Amira Haddad',
      charting_device_id: 'device-1',
      charting_since: '2026-03-03T14:00:00.000Z',
      received_at: '2026-03-03T14:00:01.000Z',
    };
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('the button is above the tab’s own body, so it is there on every tab', async () => {
    const view = await openCase();
    expect(view.getByTestId('anesthesia-emergency-manual')).toBeTruthy();
    expect(view.getByTestId('anesthesia-beta-line')).toBeTruthy();
    expect(view.getByTestId('anesthesia-now-view').findAllByProps({ testID: 'anesthesia-emergency-manual' })).toHaveLength(0);
  });

  it('a typed dose is still there after the manual was opened and closed, and nothing was charted', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('anesthesia-dose'));
    for (const key of ['2', '5']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('25');

    // The button is still there with the form open: one tap from a half-typed dose.
    await openManual(view);
    expect(view.getByTestId('emergency-manual-attribution')).toBeTruthy();
    // The form is underneath, untouched, while the reader turns pages.
    act(() => mockPdf.props?.onPageChanged(18, 60));
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('25');

    fireEvent.press(view.getByTestId('emergency-manual-close'));
    expect(view.queryByTestId('emergency-manual-viewer')).toBeNull();
    expect(view.getByTestId('anesthesia-dose-panel')).toBeTruthy();
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('25');
    // The form goes on where it was: one more digit lands after the two typed before.
    fireEvent.press(view.getByLabelText('Key 0'));
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('250');
    noWrites();

    // Back to the manual in the same case: it opens on the page last read.
    await openManual(view);
    expect(mockPdf.props?.page).toBe(18);
    noWrites();
  });

  it('opening it from the case itself charts nothing and leaves the case where it was', async () => {
    const view = await openCase();
    await openManual(view);
    fireEvent.press(view.getByTestId('emergency-manual-close'));
    expect(view.getByTestId('anesthesia-now-view')).toBeTruthy();
    expect(view.getByTestId('anesthesia-case-stage')).toBeTruthy();
    noWrites();
  });

  it('with the organization’s switch off there is no button, on the case or in a form', async () => {
    mockBetaFeatures = [];
    const view = render(<AnesthesiaCaseScreen />);
    expect(view.getByTestId('anesthesia-feature-off')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-emergency-manual')).toBeNull();
    expect(view.queryByText('Emergency manual')).toBeNull();
  });
});
