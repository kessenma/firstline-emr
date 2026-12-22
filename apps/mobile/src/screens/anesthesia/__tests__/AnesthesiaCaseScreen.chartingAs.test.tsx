// The case screen after a handover to a person without an account (a typed name): it says whose
// name new entries carry for as long as that person charts. The line is read from the case, so
// it is the same after the app was closed and opened again, where nothing remembers the tap.
// Made-up people only.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

// The case as the phone's local database holds it. The screen reads it through the real hooks.
let mockCaseRow: Record<string, unknown>;
const mockQuery = jest.fn((sql: string) => ({
  data: /FROM surgical_cases WHERE id = \?/.test(sql) ? [mockCaseRow] : [],
  error: null,
}));
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: (sql: string) => mockQuery(sql),
}));
jest.mock('../../../hooks/usePatientListItems', () => ({ usePatientListItems: () => ({ items: [] }) }));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: { betaFeatures: ['anesthesia_record'] } }),
}));

// Who is signed in on this phone, and the one write this test makes: the handover, which
// changes who charts on the case row exactly as the service does.
const mockMe = { id: 'user-1', name: 'Dr Amira Haddad', deviceId: 'device-1' };
jest.mock('../../../services/anesthesiaCases', () => ({
  currentAuthor: async () => mockMe,
  takeCharting: jest.fn(async () => {}),
  handOverCharting: jest.fn(async (_c: unknown, _staff: unknown, incoming: { userId: string | null; name: string }) => {
    const { handoverHolder } = jest.requireActual('../../../utils/anesthesia/charting');
    const holder = handoverHolder(incoming, mockMe);
    mockCaseRow = { ...mockCaseRow, charting_user_id: holder.userId, charting_user_name: holder.userName, charting_device_id: holder.deviceId };
  }),
}));
jest.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { accountType: require('@firstline/shared/user').CLINICIAN } }),
}));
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
  return { SafeAreaView: View };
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

import AnesthesiaCaseScreen from '../AnesthesiaCaseScreen';

const LINE =
  "Nurse Rana Aziz is charting on this phone. New entries carry the name: Nurse Rana Aziz (on Dr Amira Haddad's sign-in).";

/** The screen once it knows the case and who is signed in. */
async function openCase() {
  const view = render(<AnesthesiaCaseScreen />);
  await waitFor(() => expect(view.getByTestId('anesthesia-case-stage')).toBeTruthy());
  // Who is signed in arrives a moment later (it is read from storage).
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

describe('the case screen: whose name new entries carry', () => {
  beforeEach(() => {
    jest.useFakeTimers();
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

  it('charting under the account’s own name: nothing to say', async () => {
    const view = await openCase();
    expect(view.queryByTestId('anesthesia-charting-as')).toBeNull();
    expect(view.getByTestId('anesthesia-open-handover')).toBeTruthy();
  });

  it('after a handover to a typed name the screen says it, and still says it after a restart', async () => {
    const view = await openCase();
    fireEvent.press(view.getByTestId('anesthesia-open-handover'));
    fireEvent.changeText(view.getByLabelText('Who takes over charting'), 'Nurse Rana Aziz');
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-hand-over'));
    });
    // The database tells the screen its row changed.
    view.rerender(<AnesthesiaCaseScreen />);
    expect(view.getByTestId('anesthesia-charting-as').findByProps({ children: LINE })).toBeTruthy();
    // Said once, not also as a line that goes away.
    expect(view.queryByTestId('anesthesia-notice')).toBeNull();
    // This phone is still the one charting: no "someone else is charting" bar, and the forms are there.
    expect(view.queryByTestId('anesthesia-charting-bar')).toBeNull();
    expect(view.getByTestId('anesthesia-dose')).toBeTruthy();

    // The app is closed and opened again: a new screen, the same case row, nothing remembered.
    view.unmount();
    const again = await openCase();
    expect(again.getByText(LINE)).toBeTruthy();
    expect(again.queryByTestId('anesthesia-notice')).toBeNull();
    expect(again.getByTestId('anesthesia-dose')).toBeTruthy();
  });

  it('it sits above the tab’s own body, so it is there on every tab', async () => {
    mockCaseRow = { ...mockCaseRow, charting_user_id: null, charting_user_name: 'Nurse Rana Aziz' };
    const view = await openCase();
    expect(view.getByText(LINE)).toBeTruthy();
    // The tabs are plain views here; the line is above them all, outside the tab's own body.
    expect(view.getByTestId('anesthesia-now-view').findAllByProps({ testID: 'anesthesia-charting-as' })).toHaveLength(0);
  });

  it('it goes when charting is back with the signed-in account', async () => {
    mockCaseRow = { ...mockCaseRow, charting_user_id: null, charting_user_name: 'Nurse Rana Aziz' };
    const view = await openCase();
    expect(view.getByText(LINE)).toBeTruthy();
    mockCaseRow = { ...mockCaseRow, charting_user_id: 'user-1', charting_user_name: 'Dr Amira Haddad' };
    view.rerender(<AnesthesiaCaseScreen />);
    expect(view.queryByTestId('anesthesia-charting-as')).toBeNull();
  });

  it('an account that may only read the record is told nothing about entries it cannot make', async () => {
    mockCaseRow = { ...mockCaseRow, charting_user_id: null, charting_user_name: 'Nurse Rana Aziz' };
    const auth = jest.requireMock('../../../contexts/AuthContext');
    const before = auth.useAuth;
    auth.useAuth = () => ({ user: { accountType: 'Triage' } });
    try {
      const view = await openCase();
      expect(view.getByTestId('anesthesia-read-only')).toBeTruthy();
      expect(view.queryByTestId('anesthesia-charting-as')).toBeNull();
    } finally {
      auth.useAuth = before;
    }
  });
});
