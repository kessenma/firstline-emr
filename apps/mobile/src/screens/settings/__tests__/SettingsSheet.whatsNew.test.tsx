// Settings → DEBUG → "Show What's new" (docs/features/versions-and-whats-new/
// whats-new-in-the-apps.md, W4): Settings closes, and the What's new host is asked for the sheet
// (it opens once Settings has left: no sheet over a sheet). Everything else Settings shows is a
// stand-in here (the list is SettingsSheet.startHere.test.tsx's): this test is about the one row.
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

import { SettingsSheet } from '../SettingsSheet';
import { CLINICIAN } from '@firstline/shared/user';
import { whatsNewSignals, _resetWhatsNewSignals } from '../../../whatsNew/signals';

jest.setTimeout(30_000);

beforeEach(() => {
  mockUser = { accountType: CLINICIAN, isAdmin: false };
  mockBetaFeatures = [];
  mockQuietHours = false;
  _resetWhatsNewSignals();
});

describe("Show What's new (DEBUG)", () => {
  it('sits in the DEBUG section, closes Settings and asks for the sheet', () => {
    const onClose = jest.fn();
    const view = render(<SettingsSheet visible onClose={onClose} />);
    const texts = view.UNSAFE_getAllByType(require('react-native').Text).map((n) => n.props.children);
    expect(texts.indexOf('Show What\'s new')).toBeGreaterThan(texts.findIndex((t) => typeof t === 'string' && t.trim() === 'DEBUG'));
    expect(whatsNewSignals.read().forcedCount).toBe(0);
    act(() => {
      fireEvent.press(view.getByText("Show What's new"));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(whatsNewSignals.read().forcedCount).toBe(1);
  });
});
