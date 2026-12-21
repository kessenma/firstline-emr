// The Wi-Fi-only choice that pauses sync is kept per person on the phone: a second person
// signing in on a shared phone gets their own (off until their synced setting says so),
// and the value stored per phone before goes to the person signed in at the update.

jest.mock('../../../utils/mmkv', () => {
  const data = new Map<string, unknown>();
  return {
    __data: data,
    storage: {
      getString: (k: string) => (typeof data.get(k) === 'string' ? data.get(k) : undefined),
      getBoolean: (k: string) => (typeof data.get(k) === 'boolean' ? data.get(k) : undefined),
      set: (k: string, v: unknown) => data.set(k, v),
      remove: (k: string) => data.delete(k),
    },
  };
});

jest.mock('../../TokenStorage', () => {
  const state = { user: null as { id: string } | null };
  return { __state: state, TokenStorage: { getUser: () => state.user } };
});

jest.mock('../PowerSyncService', () => ({
  PowerSyncService: { getInstance: () => ({ hasDatabase: false }) },
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: async () => ({ type: 'wifi', isConnected: true }), addEventListener: () => () => {} },
  NetInfoStateType: { wifi: 'wifi', cellular: 'cellular' },
}));

import { SyncNetworkController } from '../SyncNetworkController';

const data = jest.requireMock('../../../utils/mmkv').__data as Map<string, unknown>;
const tokenState = jest.requireMock('../../TokenStorage').__state as { user: { id: string } | null };

beforeEach(() => {
  data.clear();
  tokenState.user = null;
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Wi-Fi-only per person', () => {
  it('each person on a shared phone has their own choice', () => {
    const controller = new SyncNetworkController();
    tokenState.user = { id: 'amira' };
    controller.setWifiOnlyPreference(true);
    expect(controller.getWifiOnlyPreference()).toBe(true);

    tokenState.user = { id: 'bassem' };
    expect(controller.getWifiOnlyPreference()).toBe(false);
    controller.setWifiOnlyPreference(false);

    tokenState.user = { id: 'amira' };
    expect(controller.getWifiOnlyPreference()).toBe(true);
  });

  it('the sign-in seed writes for the person it names', () => {
    const controller = new SyncNetworkController();
    controller.setWifiOnlyPreference(true, 'amira');
    expect(controller.getWifiOnlyPreference('amira')).toBe(true);
    expect(controller.getWifiOnlyPreference('bassem')).toBe(false);
  });

  it('the old per-phone value goes to the person signed in', () => {
    data.set('data_sync_wifi_only', 'true');
    const controller = new SyncNetworkController();
    tokenState.user = { id: 'amira' };
    expect(controller.getWifiOnlyPreference()).toBe(true);
    expect(data.has('data_sync_wifi_only')).toBe(false);
    expect(controller.getWifiOnlyPreference('bassem')).toBe(false);
  });

  it('signed out: off', () => {
    data.set('data_sync_wifi_only:amira', 'true');
    expect(new SyncNetworkController().getWifiOnlyPreference()).toBe(false);
  });
});
