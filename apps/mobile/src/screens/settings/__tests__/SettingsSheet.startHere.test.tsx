// Settings on the phone: the "Start here" row is there for a doctor while the organization has
// the anesthesia record on, and only then; tapping it shows the Start here page in the same
// sheet, with the way back; and the sections Settings already had are still there, in their
// order. Everything Settings itself
// shows is a stand-in here: this test is about the one row.
import React from 'react';
import { BackHandler } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

let mockUser: { accountType?: string; isAdmin?: boolean } | null;
let mockBetaFeatures: string[] | undefined;
let mockQuietHours = false;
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
// Settings is drawn by the tab bar and by Profile, both inside the navigator.
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ dispatch: mockDispatch }),
  useFocusEffect: jest.fn(),
  CommonActions: { navigate: (payload: unknown) => ({ type: 'NAVIGATE', payload }) },
}));

// What Settings shows besides the row under test.
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../components/DataSettingsOnboardingSheet', () => ({ DataSettingsOnboardingSheet: () => null }));
jest.mock('../../../components/AccountSwitcher', () => ({ AccountSwitcher: () => null }));
jest.mock('../../../components/DeviceRegistration', () => ({ DeviceRegistration: () => null }));
jest.mock('../../../components/StaffBotCard', () => ({ StaffBotCard: () => null }));
jest.mock('../../../components/my-cases/TimeDisplaySetting', () => ({ TimeDisplaySetting: () => null }));
jest.mock('../../../components/ServerSwitcher', () => ({ ServerSwitcher: () => null }));
jest.mock('../../../components/ui/NetworkModeSwitch', () => ({ NetworkModeSwitch: () => null }));
jest.mock('../../../components/ui/ToggleSwitch', () => ({ ToggleSwitch: () => null }));
jest.mock('../../../hooks/useDisplayFormats', () => ({
  useDisplayFormats: () => ({ formats: { number: 'point', date: 'month', time: '24h' }, setFormats: jest.fn() }),
}));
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
      quietHoursEnabled: mockQuietHours,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      quietHoursTimezone: 'UTC',
    },
    updatePref: jest.fn(),
  }),
}));
jest.mock('../../../hooks/useServerInfo', () => ({ useServerInfo: () => ({ applePush: false }) }));

import { SettingsSheet, settingsBackStep } from '../SettingsSheet';
import { CLINICIAN } from '@firstline/shared/user';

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

// Android's Back, as the system hands it out: the newest listener first, and one that
// answers true ends it there. False: nobody took it, the screen underneath gets it.
type BackListener = () => boolean | null | undefined;
let backListeners: BackListener[] = [];
let addBackListener: jest.SpyInstance;
function pressBack(): boolean {
  let taken = false;
  act(() => {
    taken = [...backListeners].reverse().some((listener) => listener() === true);
  });
  return taken;
}

beforeEach(() => {
  mockUser = { accountType: CLINICIAN, isAdmin: false };
  mockBetaFeatures = ['anesthesia_record'];
  mockQuietHours = false;
  mockDispatch.mockClear();
  backListeners = [];
  addBackListener = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_name: string, listener: BackListener) => {
    backListeners.push(listener);
    return { remove: () => (backListeners = backListeners.filter((one) => one !== listener)) };
  }) as unknown as typeof BackHandler.addEventListener);
});

afterEach(() => {
  addBackListener.mockRestore();
});

describe('Start here in Settings', () => {
  it('a doctor, anesthesia record on: the row is the first thing in Settings, with the Beta mark', () => {
    const view = open();
    expect(view.getByText('Start here')).toBeTruthy();
    expect(view.getByText('Anesthesia record: where things are, and the Emergency manual')).toBeTruthy();
    expect(view.getByTestId('settings-start-here-beta').props.children).toBe('In review');
    expect(sectionTitles(view)).toEqual(['GETTING STARTED', ...SECTIONS]);
    // The page itself is closed until the row is tapped.
    expect(view.queryByTestId('start-here-anesthesia')).toBeNull();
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
    mockUser = { accountType: CLINICIAN, isAdmin: true };
    expect(sectionTitles(open())).toEqual(['GETTING STARTED', 'ADMIN', ...SECTIONS]);
  });

  it('tapping the row shows Start here in the same sheet, with the way back to the list', () => {
    const view = open();
    fireEvent.press(view.getByText('Start here'));
    expect(view.getByTestId('sheet-Start here')).toBeTruthy();
    expect(view.getByTestId('start-here-anesthesia')).toBeTruthy();
    // One sheet: the list of settings is not drawn under or beside the page.
    expect(view.queryByTestId('sheet-Settings')).toBeNull();
    expect(view.queryByText('APPEARANCE')).toBeNull();

    fireEvent.press(view.getByLabelText('Back to Settings'));
    expect(view.getByTestId('sheet-Settings')).toBeTruthy();
    expect(view.queryByTestId('start-here-anesthesia')).toBeNull();
    expect(sectionTitles(view)).toEqual(['GETTING STARTED', ...SECTIONS]);
  });

  it('a step that leads into the app closes Settings, then opens the tab', () => {
    const onClose = jest.fn();
    const view = open(onClose);
    fireEvent.press(view.getByText('Start here'));
    fireEvent.press(view.getByLabelText('Open the Patient Dashboard'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: 'Dashboard' } });
  });

  it('an admin doctor also gets Open Admin', () => {
    mockUser = { accountType: CLINICIAN, isAdmin: true };
    const view = open();
    fireEvent.press(view.getByText('Start here'));
    fireEvent.press(view.getByLabelText('Open Admin'));
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: 'Admin' } });
  });

  it('Android’s Back: from Start here to the list, from the list out of Settings, and then it is not Settings’ any more', () => {
    const onClose = jest.fn();
    const view = open(onClose);
    fireEvent.press(view.getByText('Start here'));

    expect(pressBack()).toBe(true);
    expect(view.getByTestId('sheet-Settings')).toBeTruthy();
    expect(view.queryByTestId('start-here-anesthesia')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    expect(pressBack()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Closed: Back belongs to the screen underneath again.
    view.rerender(<SettingsSheet visible={false} onClose={onClose} />);
    expect(pressBack()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('what Back does in Settings: nothing while closed or under its own sheet, else the page first', () => {
    expect(settingsBackStep({ visible: false, page: true, sheetOnTop: false })).toBe('none');
    expect(settingsBackStep({ visible: true, page: false, sheetOnTop: true })).toBe('none');
    expect(settingsBackStep({ visible: true, page: true, sheetOnTop: false })).toBe('to-the-list');
    expect(settingsBackStep({ visible: true, page: false, sheetOnTop: false })).toBe('close');
  });

  it('Settings closed while Start here shows: the next opening starts on the list', () => {
    const view = open();
    fireEvent.press(view.getByText('Start here'));
    view.rerender(<SettingsSheet visible={false} onClose={jest.fn()} />);
    view.rerender(<SettingsSheet visible onClose={jest.fn()} />);
    expect(view.getByTestId('sheet-Settings')).toBeTruthy();
    expect(view.queryByTestId('start-here-anesthesia')).toBeNull();
  });

  it('the switch goes off while Start here shows: back to the list, and the row is gone', () => {
    const view = open();
    fireEvent.press(view.getByText('Start here'));
    mockBetaFeatures = [];
    view.rerender(<SettingsSheet visible onClose={jest.fn()} />);
    expect(view.queryByTestId('start-here-anesthesia')).toBeNull();
    expect(view.getByTestId('sheet-Settings')).toBeTruthy();
    expect(view.queryByText('Start here')).toBeNull();
    expect(sectionTitles(view)).toEqual(SECTIONS);
    // Switched back on: the row returns, and the page stays closed until tapped again.
    mockBetaFeatures = ['anesthesia_record'];
    view.rerender(<SettingsSheet visible onClose={jest.fn()} />);
    expect(view.getByText('Start here')).toBeTruthy();
    expect(view.queryByTestId('start-here-anesthesia')).toBeNull();
  });
});

describe('Quiet hours editor (design-system Phase 5d: the shared Button)', () => {
  it('start, end, Cancel and Save are shared Buttons with their names and the button role', () => {
    mockQuietHours = true;
    const view = open();
    fireEvent.press(view.getByText(/Tap to edit/));
    for (const name of ['Start 22:00', 'End 07:00', 'Cancel', 'Save']) {
      const button = view.getByLabelText(name);
      expect(button.props.accessibilityRole).toBe('button');
    }
    // Cancel closes the editor again; nothing is saved.
    fireEvent.press(view.getByLabelText('Cancel'));
    expect(view.queryByLabelText('Save')).toBeNull();
  });
});
