// Settings on the phone: the "Start here" row is there for a doctor while the organization has
// the anesthesia record on, and only then; it opens the Start here sheet over Settings; and the
// sections Settings already had are still there, in their order. Everything Settings itself
// shows is a stand-in here: this test is about the one row.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

let mockUser: { accountType?: string; isAdmin?: boolean } | null;
let mockBetaFeatures: string[] | undefined;
const mockStartDataSync = jest.fn();
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser, startDataSync: mockStartDataSync }) }));
jest.mock('../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockBetaFeatures === undefined ? {} : { betaFeatures: mockBetaFeatures } }),
}));
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../components/BottomSheet', () => {
  const { Text, View } = require('react-native');
  return {
    BottomSheet: ({ visible, title, children }: { visible: boolean; title: string; children: React.ReactNode }) =>
      visible ? (
        <View testID={`sheet-${title}`}>
          <Text>{title}</Text>
          {children}
        </View>
      ) : null,
  };
});
const mockNavigate = jest.fn();
jest.mock('../../../services/PushNotificationService', () => ({
  navigateFromService: (...args: unknown[]) => mockNavigate(...args),
}));

// What Settings shows besides the row under test.
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../components/DataSettingsOnboardingSheet', () => ({ DataSettingsOnboardingSheet: () => null }));
jest.mock('../../../components/AccountSwitcher', () => ({ AccountSwitcher: () => null }));
jest.mock('../../../components/DeviceRegistration', () => ({ DeviceRegistration: () => null }));
jest.mock('../../../components/StaffBotCard', () => ({ StaffBotCard: () => null }));
jest.mock('../../../components/ServerSwitcher', () => ({ ServerSwitcher: () => null }));
jest.mock('../../../components/ui/NetworkModeSwitch', () => ({ NetworkModeSwitch: () => null }));
jest.mock('../../../components/ui/ToggleSwitch', () => ({ ToggleSwitch: () => null }));
jest.mock('../../../components/form/RadioCardField', () => {
  const { Text } = require('react-native');
  return { RadioCardField: ({ label }: { label: string }) => <Text>{label}</Text> };
});
jest.mock('../../../hooks/usePatientDataNetworkMode', () => ({
  usePatientDataNetworkMode: () => ({ wifiOnly: true, setWifiOnly: jest.fn() }),
}));
jest.mock('../../../hooks/useTranslationModelWifiOnly', () => ({
  useTranslationModelWifiOnly: () => ({ wifiOnly: true, setWifiOnly: jest.fn() }),
}));
jest.mock('../../../hooks/usePatientChartViewPreference', () => ({
  usePatientChartViewPreference: () => ({ chartView: 'tabs', setChartView: jest.fn() }),
}));
jest.mock('../../../hooks/useCallTranscriptionMode', () => ({
  useCallTranscriptionMode: () => ({ mode: 'off', setMode: jest.fn() }),
}));
jest.mock('../../../hooks/useUnitSystem', () => ({ useUnitSystem: () => ({ unitSystem: 'metric', setUnitSystem: jest.fn() }) }));
jest.mock('../../../native/NativeCallTranscription', () => ({
  // Never answers, so the test has no state change after it ends.
  CallTranscription: { isSupported: () => new Promise(() => {}) },
}));
jest.mock('../../../hooks/useAppVersion', () => ({ useAppVersion: () => ({ displayVersion: 'v0' }) }));
jest.mock('../../../hooks/useNotificationPreferences', () => ({
  useNotificationPreferences: () => ({
    prefs: {
      pushEnabled: true,
      notifyInternalMessages: true,
      notifyPatientMessages: true,
      notifyPatientActions: true,
      notifyCalls: true,
      quietHoursEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      quietHoursTimezone: 'UTC',
    },
    updatePref: jest.fn(),
  }),
}));
jest.mock('../../../hooks/useServerInfo', () => ({ useServerInfo: () => ({ applePush: false }) }));

import { SettingsSheet } from '../SettingsSheet';

const SECTIONS = ['APPEARANCE', 'CONSULTATIONS', 'NOTIFICATIONS', 'DATA & STORAGE', 'SERVER', 'DEBUG'];

/** The section titles on screen, top to bottom. */
function sectionTitles(view: ReturnType<typeof render>): string[] {
  return view
    .UNSAFE_getAllByType(require('react-native').Text)
    .map((node) => node.props.children)
    .filter((text): text is string => typeof text === 'string' && /^[A-Z &]+$/.test(text.trim()) && text.trim().length > 3)
    .map((text) => text.trim());
}

const open = (onClose = jest.fn()) => render(<SettingsSheet visible onClose={onClose} />);

beforeEach(() => {
  mockUser = { accountType: 'Doctor', isAdmin: false };
  mockBetaFeatures = ['anesthesia_record'];
  mockNavigate.mockClear();
});

describe('Start here in Settings', () => {
  it('a doctor, anesthesia record on: the row is the first thing in Settings, with the Beta mark', () => {
    const view = open();
    expect(view.getByText('Start here')).toBeTruthy();
    expect(view.getByText('Anesthesia record: where things are, and the Emergency manual')).toBeTruthy();
    expect(view.getByTestId('settings-start-here-beta').props.children).toBe('Beta');
    expect(sectionTitles(view)).toEqual(['GETTING STARTED', ...SECTIONS]);
    // The sheet itself is closed until the row is tapped.
    expect(view.queryByTestId('sheet-Start here')).toBeNull();
  });

  it('the switch off: no row and no section, and Settings is as it was', () => {
    mockBetaFeatures = [];
    const view = open();
    expect(view.queryByText('Start here')).toBeNull();
    expect(view.queryByText('GETTING STARTED')).toBeNull();
    expect(sectionTitles(view)).toEqual(SECTIONS);
  });

  it('a server that sends no list of beta features: no row', () => {
    mockBetaFeatures = undefined;
    expect(open().queryByText('Start here')).toBeNull();
  });

  it('a triage account: no row, also as an admin', () => {
    mockUser = { accountType: 'Triage', isAdmin: true };
    const view = open();
    expect(view.queryByText('Start here')).toBeNull();
    expect(sectionTitles(view)).toEqual(['ADMIN', ...SECTIONS]);
  });

  it('an admin doctor: the row stands above the admin section', () => {
    mockUser = { accountType: 'Doctor', isAdmin: true };
    expect(sectionTitles(open())).toEqual(['GETTING STARTED', 'ADMIN', ...SECTIONS]);
  });

  it('tapping the row opens Start here over Settings, which stays open', () => {
    const view = open();
    fireEvent.press(view.getByText('Start here'));
    expect(view.getByTestId('sheet-Start here')).toBeTruthy();
    expect(view.getByTestId('start-here-anesthesia')).toBeTruthy();
    expect(view.getByTestId('sheet-Settings')).toBeTruthy();
  });

  it('a step that leads into the app closes Start here and Settings, then switches tab', () => {
    const onClose = jest.fn();
    const view = open(onClose);
    fireEvent.press(view.getByText('Start here'));
    fireEvent.press(view.getByLabelText('Open the Patient Dashboard'));
    expect(view.queryByTestId('sheet-Start here')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('Dashboard');
  });

  it('the switch goes off while Start here is open: it closes and the row goes', () => {
    const view = open();
    fireEvent.press(view.getByText('Start here'));
    mockBetaFeatures = [];
    view.rerender(<SettingsSheet visible onClose={jest.fn()} />);
    expect(view.queryByTestId('sheet-Start here')).toBeNull();
    expect(view.queryByText('Start here')).toBeNull();
    // Switched back on: the row returns, and the sheet stays closed until tapped again.
    mockBetaFeatures = ['anesthesia_record'];
    view.rerender(<SettingsSheet visible onClose={jest.fn()} />);
    expect(view.getByText('Start here')).toBeTruthy();
    expect(view.queryByTestId('sheet-Start here')).toBeNull();
  });
});
