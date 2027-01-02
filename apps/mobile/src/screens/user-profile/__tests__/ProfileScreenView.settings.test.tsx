// The gear on Profile opens Settings also when the profile itself is not on screen: while it
// loads, and when it could not be loaded (the app started with no connection). Settings needs
// nothing from the profile, and it is where "Start here" and the server choice are.
// Everything else Profile draws is a stand-in here.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

let mockViewModel: Record<string, unknown>;
jest.mock('../useProfileViewModel', () => ({ useProfileViewModel: () => mockViewModel }));
jest.mock('../../settings/SettingsSheet', () => {
  const { Text } = require('react-native');
  return {
    SettingsSheet: ({ visible, onClose }: { visible: boolean; onClose: () => void }) =>
      visible ? (
        <Text testID="settings-sheet" onPress={onClose}>
          Settings is open
        </Text>
      ) : null,
  };
});

jest.mock('../../../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: require('../../../utils/theme').lightTheme }),
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' }, logout: jest.fn() }) }));
jest.mock('../../../contexts/DownloadProgressContext', () => ({
  useDownloadProgress: () => ({ downloads: [], isAnyDownloading: false, totalProgress: 0, downloadCount: 0 }),
}));
jest.mock('../../../hooks/useOrgProfile', () => ({ useIsDemo: () => false, useOrgProfile: () => ({ profile: null }) }));
jest.mock('../../../hooks/useMissions', () => ({
  useMissions: () => ({ missions: [], loading: false }),
  useMyMissions: () => ({ missions: [], loading: false }),
}));
jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncQuery: () => ({ data: [], isLoading: false, error: null }),
  useSyncStatus: () => ({ isDownloading: false, isConnecting: false }),
}));
jest.mock('../../../hooks/useBottomChrome', () => ({ useBottomChromeInset: () => 0 }));
jest.mock('../../../components/SignOutSheet', () => ({ useSignOutSheet: () => ({ sheet: null, ask: jest.fn() }) }));
jest.mock('../../../services/LocalDataGuard', () => ({ askSignOut: jest.fn() }));
jest.mock('../../../services/demoUploads', () => ({ demoUploadNotice: () => null }));
jest.mock('../../../db', () => ({ TABLES: {} }));
jest.mock('../../../utils/gatherSyncDiagnostics', () => ({ formatDiagnosticsDescription: () => '' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    useSharedValue: (value: number) => ({ value }),
    useAnimatedStyle: () => ({}),
    withRepeat: (value: unknown) => value,
    withTiming: (value: unknown) => value,
    cancelAnimation: () => undefined,
    Easing: { linear: () => 0 },
  };
});
// The sheets and sections of the loaded profile: none is drawn in these two states.
jest.mock('../components', () => new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? (target as never)[key] : () => null) }));
jest.mock('../components/ProfileChangeRequestSheet', () => ({ ProfileChangeRequestSheet: () => null }));
jest.mock('../components/ProfileLogSection', () => ({ ProfileLogSection: () => null }));
jest.mock('../../../components/demo/DemoAccountBox', () => ({ DemoAccountBox: () => null }));
jest.mock('../../../components/demo/DemoLeaveButton', () => ({ DemoLeaveButton: () => null }));
jest.mock('../../../components/demo/DemoHeaderMark', () => ({ DemoHeaderMark: () => null }));
jest.mock('../../../components/form/FormLayout', () => ({ FormLayout: () => null, FormFooter: () => null }));
jest.mock('../../../components/ui/DownloadProgressBadge', () => ({ DownloadProgressBadge: () => null }));
jest.mock('../../../components/ui/RoleIcon', () => ({ RoleIcon: () => null }));
// Profile reads a notice's open request from the route contexts (no navigator here).
jest.mock('@react-navigation/native', () => {
  const { createContext } = require('react');
  return { NavigationContext: createContext(undefined), NavigationRouteContext: createContext(undefined) };
});

import ProfileScreenView from '../ProfileScreenView';

const state = (over: Record<string, unknown>) => ({
  profile: null,
  formData: null,
  isLoading: false,
  isEditing: false,
  isSaving: false,
  error: null,
  isAdmin: false,
  pendingRequests: [],
  logRefreshKey: 0,
  setIsEditing: jest.fn(),
  updateFormData: jest.fn(),
  handleSave: jest.fn(),
  handleCancel: jest.fn(),
  refreshProfile: jest.fn(),
  removeSpecialty: jest.fn(),
  removeLanguage: jest.fn(),
  removeCountry: jest.fn(),
  submitChangeRequest: jest.fn(),
  withdrawRequest: jest.fn(),
  removeOwnSpecialty: jest.fn(),
  ...over,
});

describe('the gear on Profile', () => {
  it('the profile could not be loaded (no connection at launch): the gear still opens Settings', () => {
    mockViewModel = state({ error: 'Network request failed' });
    const view = render(<ProfileScreenView />);
    expect(view.getByText('Network request failed')).toBeTruthy();
    expect(view.getByText('Retry')).toBeTruthy();
    expect(view.queryByTestId('settings-sheet')).toBeNull();
    fireEvent.press(view.getByLabelText('Settings'));
    expect(view.getByTestId('settings-sheet')).toBeTruthy();
    // And it closes again.
    fireEvent.press(view.getByTestId('settings-sheet'));
    expect(view.queryByTestId('settings-sheet')).toBeNull();
  });

  it('while the profile loads: the gear opens Settings', () => {
    mockViewModel = state({ isLoading: true });
    const view = render(<ProfileScreenView />);
    expect(view.getByText('Loading profile...')).toBeTruthy();
    fireEvent.press(view.getByLabelText('Settings'));
    expect(view.getByTestId('settings-sheet')).toBeTruthy();
  });
});
