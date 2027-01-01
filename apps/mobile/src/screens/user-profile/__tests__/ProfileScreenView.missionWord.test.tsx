// Profile's missions section reads the organisation's word for "mission" (programs D2): a demo
// visitor who answered "Telehealth" gets Program in their profile (org-modules D14) and reads
// "My Programs"; everyone else reads it as before. Everything else Profile draws is a stand-in.
import React from 'react';
import { render } from '@testing-library/react-native';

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
let mockOrgProfile: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useOrgProfile', () => ({ useIsDemo: () => false, useOrgProfile: () => ({ profile: mockOrgProfile }) }));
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
// The page's body sits in FormLayout: drawn here, so the missions section is on screen.
jest.mock('../../../components/form/FormLayout', () => ({ FormLayout: ({ children }: { children: React.ReactNode }) => children, FormFooter: () => null }));
jest.mock('../../../components/ui/DownloadProgressBadge', () => ({ DownloadProgressBadge: () => null }));
jest.mock('../../../components/ui/RoleIcon', () => ({ RoleIcon: () => null }));
// Profile reads a notice's open request from the route contexts (no navigator here).
jest.mock('@react-navigation/native', () => {
  const { createContext } = require('react');
  return { NavigationContext: createContext(undefined), NavigationRouteContext: createContext(undefined) };
});

import ProfileScreenView from '../ProfileScreenView';

const ME = { id: 'user-1', firstName: 'Lina', lastName: 'Haddad', email: 'lina@example.test', accountType: 'Clinician' };

const state = (over: Record<string, unknown>) => ({
  profile: ME,
  formData: ME,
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

describe("Profile's missions in the organisation's word", () => {
  it('Mission, or a profile without a word: exactly as before', () => {
    for (const profile of [null, {}, { missionWord: 'mission' }]) {
      mockOrgProfile = profile;
      mockViewModel = state({});
      const view = render(<ProfileScreenView />);
      expect(view.getByText('My Missions')).toBeTruthy();
      expect(view.getByLabelText('Edit missions')).toBeTruthy();
      expect(view.getByText("You're not enrolled in any missions yet. Tap the pencil to request to join one.")).toBeTruthy();
      view.unmount();
    }
  });

  it('Program (a telehealth demo visitor): My Programs, and no mission anywhere in the section', () => {
    mockOrgProfile = { missionWord: 'program' };
    mockViewModel = state({});
    const view = render(<ProfileScreenView />);
    expect(view.getByText('My Programs')).toBeTruthy();
    expect(view.getByLabelText('Edit programs')).toBeTruthy();
    expect(view.getByText("You're not enrolled in any programs yet. Tap the pencil to request to join one.")).toBeTruthy();
    // ("My Submissions" further down is another word.)
    expect(view.queryByText(/\bmissions?\b/i)).toBeNull();
  });
});
