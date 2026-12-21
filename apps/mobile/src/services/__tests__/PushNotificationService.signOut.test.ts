// Sign-out removes this phone from the account's push devices on the server (DELETE
// /api/user/device-token by device id: the APNs and the VoIP rows), bounded, never throwing.

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    requestPermission: jest.fn(),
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
  default: {
    post: jest.fn(),
    delete: jest.fn(async () => ({ data: { success: true } })),
    isAxiosError: (e: any) => !!e?.isAxiosError,
  },
}));

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: { getUniqueId: jest.fn(async () => 'device-1') },
}));

jest.mock('../../config', () => ({ getApiUrl: () => 'https://server.example.org/api' }));
jest.mock('../../utils/storage', () => ({ storageUtils: { getToken: () => null } }));

jest.mock('../TokenStorage', () => ({
  TokenStorage: {
    getAuthToken: jest.fn(() => 'auth-token-1'),
    getDeviceToken: jest.fn(() => 'apns-token-1'),
    clearDeviceToken: jest.fn(),
  },
}));

jest.mock('../APNsDiagnostics', () => ({ apnsDiagnostics: {} }));
jest.mock('../StaffBotService', () => ({ serverSupportsApplePush: jest.fn(async () => true) }));
jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: jest.fn(() => false) } }));

import axios from 'axios';
import { Platform } from 'react-native';
import { TokenStorage } from '../TokenStorage';
import { orgProfileStore } from '../OrgProfileService';
import { pushNotificationService } from '../PushNotificationService';

const del = axios.delete as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'ios';
  (orgProfileStore.isDemo as jest.Mock).mockReturnValue(false);
  (TokenStorage.getAuthToken as jest.Mock).mockReturnValue('auth-token-1');
  (TokenStorage.getDeviceToken as jest.Mock).mockReturnValue('apns-token-1');
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('unregisterDeviceToken', () => {
  it('asks the server to drop every push row of this account on this device', async () => {
    await expect(pushNotificationService.unregisterDeviceToken()).resolves.toBe(true);
    expect(del).toHaveBeenCalledTimes(1);
    const [url, config] = del.mock.calls[0];
    expect(url).toBe('https://server.example.org/api/user/device-token');
    expect(config.data).toEqual({ deviceId: 'device-1' });
    expect(config.headers.Authorization).toBe('Bearer auth-token-1');
    expect(config.timeout).toBeGreaterThan(0);
    expect(config.timeout).toBeLessThanOrEqual(5000);
    expect(TokenStorage.clearDeviceToken).toHaveBeenCalled();
  });

  it('never throws when offline, and keeps the local device token', async () => {
    del.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    await expect(pushNotificationService.unregisterDeviceToken()).resolves.toBe(false);
    expect(TokenStorage.clearDeviceToken).not.toHaveBeenCalled();
  });

  it('sends nothing on a demo server (no device was registered there)', async () => {
    (orgProfileStore.isDemo as jest.Mock).mockReturnValue(true);
    await expect(pushNotificationService.unregisterDeviceToken()).resolves.toBe(false);
    expect(del).not.toHaveBeenCalled();
  });

  it('sends nothing without a session token', async () => {
    (TokenStorage.getAuthToken as jest.Mock).mockReturnValue(null);
    await expect(pushNotificationService.unregisterDeviceToken()).resolves.toBe(false);
    expect(del).not.toHaveBeenCalled();
  });

  it('Android registers no device today: nothing to remove unless a token was stored', async () => {
    Platform.OS = 'android';
    (TokenStorage.getDeviceToken as jest.Mock).mockReturnValue(null);
    await expect(pushNotificationService.unregisterDeviceToken()).resolves.toBe(false);
    expect(del).not.toHaveBeenCalled();
  });
});
