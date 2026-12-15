// No push permission prompt and no device registration on a demo server
// (docs/features/demo-mode-contract.md, section 6).

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    requestPermission: jest.fn(async () => ({ authorizationStatus: 1 })),
    onForegroundEvent: jest.fn(),
    onBackgroundEvent: jest.fn(),
  },
  AndroidImportance: {},
  AndroidStyle: {},
  AuthorizationStatus: { AUTHORIZED: 1 },
  EventType: {},
}));

jest.mock('axios', () => ({
  __esModule: true,
  default: { post: jest.fn(async () => ({ data: {} })), delete: jest.fn(), isAxiosError: () => false },
}));

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: {
    getUniqueId: jest.fn(async () => 'device-1'),
    getModel: () => 'iPhone',
    getVersion: () => '1.0',
    getBuildNumber: () => '1',
  },
}));

jest.mock('../../config', () => ({ getApiUrl: () => 'https://server.example.org/api' }));

jest.mock('../../utils/storage', () => ({ storageUtils: { getToken: () => 'auth-token-1' } }));

jest.mock('../TokenStorage', () => ({
  TokenStorage: {
    getAuthToken: jest.fn(() => null),
    getDeviceToken: jest.fn(async () => null),
    setDeviceToken: jest.fn(),
    clearDeviceToken: jest.fn(),
    getLastRegisteredDeviceToken: jest.fn(() => null),
    setLastRegisteredDeviceToken: jest.fn(),
  },
}));

jest.mock('../APNsDiagnostics', () => ({
  apnsDiagnostics: {
    isAvailable: jest.fn(() => true),
    getLastDeliveredToken: jest.fn(async () => ({ hasToken: true, token: 'apns-token-1' })),
    clearStoredToken: jest.fn(async () => {}),
    forceRegisterForRemoteNotifications: jest.fn(async () => ({})),
  },
}));

jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: jest.fn(() => false) } }));

import notifee from '@notifee/react-native';
import axios from 'axios';
import { Platform } from 'react-native';
import { apnsDiagnostics } from '../APNsDiagnostics';
import { orgProfileStore } from '../OrgProfileService';
import { pushNotificationService } from '../PushNotificationService';
import { serverSupportsApplePush } from '../StaffBotService';

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);

function serverInfoAnswers(apns: boolean) {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ push: { apns }, staffBot: { available: false, botUsername: null, mode: null } }),
    text: async () => '',
  });
  (globalThis as any).fetch = fetchMock;
  return fetchMock;
}

describe('push on a demo server', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    Platform.OS = 'ios';
    pushNotificationService.reset();
  });

  afterEach(() => jest.restoreAllMocks());

  it('does not ask for permission or register when signing in to a demo', async () => {
    setDemo(true);
    const fetchMock = serverInfoAnswers(true);

    await pushNotificationService.initialize();

    expect(notifee.requestPermission).not.toHaveBeenCalled();
    expect(apnsDiagnostics.forceRegisterForRemoteNotifications).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
    // Decided from the profile alone: the server isn't even asked what it supports.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a forced registration too (the device registration tool)', async () => {
    setDemo(true);

    expect(await pushNotificationService.registerDeviceToken({ force: true })).toBeNull();

    expect(apnsDiagnostics.getLastDeliveredToken).not.toHaveBeenCalled();
    expect(apnsDiagnostics.forceRegisterForRemoteNotifications).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('never sends a device token to a demo server', async () => {
    setDemo(true);
    await pushNotificationService.sendTokenToBackend('apns-token-1');
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('says a demo server has no Apple push', async () => {
    setDemo(true);
    expect(await serverSupportsApplePush()).toBe(false);
  });

  it('still asks and registers on a server that is not a demo', async () => {
    setDemo(false);
    serverInfoAnswers(true);

    expect(await serverSupportsApplePush()).toBe(true);
    await pushNotificationService.initialize();
    // The service sends the token to the server without waiting for it.
    await new Promise((resolve) => setImmediate(resolve));

    expect(notifee.requestPermission).toHaveBeenCalledTimes(1);
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect((axios.post as jest.Mock).mock.calls[0][0]).toBe(
      'https://server.example.org/api/user/device-token',
    );
  });
});
