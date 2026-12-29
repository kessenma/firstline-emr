// Back in the foreground with the sync stream down, the controller reconnects at once
// (IOS3): iOS stops the app's JavaScript in the background, so a stream that died meanwhile
// would otherwise wait for the SDK's next retry. A pause chosen by the Wi-Fi only setting stays.

jest.mock('react-native', () => {
  const listeners: Array<(state: string) => void> = [];
  return {
    __listeners: listeners,
    AppState: {
      currentState: 'active',
      addEventListener: jest.fn((_type: string, cb: (state: string) => void) => {
        listeners.push(cb);
        return {
          remove: () => {
            const i = listeners.indexOf(cb);
            if (i >= 0) listeners.splice(i, 1);
          },
        };
      }),
    },
  };
});

jest.mock('../../../utils/mmkv', () => {
  const data = new Map<string, unknown>();
  return {
    storage: {
      getString: (k: string) => (typeof data.get(k) === 'string' ? data.get(k) : undefined),
      getBoolean: () => undefined,
      set: (k: string, v: unknown) => data.set(k, v),
      remove: (k: string) => data.delete(k),
    },
  };
});

jest.mock('../../TokenStorage', () => ({ TokenStorage: { getUser: () => ({ id: 'amira' }) } }));

jest.mock('../PowerSyncService', () => {
  const service = {
    hasDatabase: true,
    connected: false,
    isConnected() {
      return this.connected;
    },
    reconnect: jest.fn(async () => {}),
    disconnectSync: jest.fn(async () => {}),
  };
  return { __service: service, PowerSyncService: { getInstance: () => service } };
});

jest.mock('@react-native-community/netinfo', () => {
  const state = { current: { type: 'wifi', isConnected: true } };
  return {
    __esModule: true,
    __state: state,
    default: { fetch: async () => state.current, addEventListener: () => () => {} },
    NetInfoStateType: { wifi: 'wifi', cellular: 'cellular' },
  };
});

import { SyncNetworkController } from '../SyncNetworkController';

const listeners = jest.requireMock('react-native').__listeners as Array<(state: string) => void>;
const service = jest.requireMock('../PowerSyncService').__service as {
  hasDatabase: boolean;
  connected: boolean;
  reconnect: jest.Mock;
  disconnectSync: jest.Mock;
};
const netState = jest.requireMock('@react-native-community/netinfo').__state as {
  current: { type: string; isConnected: boolean };
};

function emit(state: string) {
  for (const cb of [...listeners]) cb(state);
}

async function settle() {
  await new Promise((resolve) => setImmediate(resolve));
}

let controller: SyncNetworkController;

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  service.hasDatabase = true;
  service.connected = false;
  service.reconnect.mockClear();
  service.disconnectSync.mockClear();
  netState.current = { type: 'wifi', isConnected: true };
  controller = new SyncNetworkController();
});

afterEach(() => {
  controller.stop();
  jest.restoreAllMocks();
});

describe('reconnect when the app returns to the foreground', () => {
  it('reconnects a stream that is down', async () => {
    controller.start();
    emit('background');
    emit('active');
    await settle();
    expect(service.reconnect).toHaveBeenCalledTimes(1);
  });

  it('leaves a connected stream alone', async () => {
    service.connected = true;
    controller.start();
    emit('background');
    emit('active');
    await settle();
    expect(service.reconnect).not.toHaveBeenCalled();
  });

  it('does nothing when the app goes to the background', async () => {
    controller.start();
    emit('inactive');
    emit('background');
    await settle();
    expect(service.reconnect).not.toHaveBeenCalled();
  });

  it('keeps sync paused by the Wi-Fi only setting on a mobile network', async () => {
    service.connected = true;
    netState.current = { type: 'cellular', isConnected: true };
    controller.start();
    controller.setWifiOnlyPreference(true, 'amira');
    await settle();
    expect(service.disconnectSync).toHaveBeenCalledTimes(1);
    service.connected = false;

    emit('background');
    emit('active');
    await settle();
    expect(service.reconnect).not.toHaveBeenCalled();
  });

  it('stops listening on sign-out', async () => {
    controller.start();
    controller.stop();
    emit('background');
    emit('active');
    await settle();
    expect(service.reconnect).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(0);
  });

  it('a failed reconnect is logged, not thrown', async () => {
    service.reconnect.mockRejectedValueOnce(new Error('offline'));
    controller.start();
    emit('background');
    emit('active');
    await settle();
    expect(console.warn).toHaveBeenCalledWith(
      '[SyncNetworkController] Reconnect on foreground failed:',
      expect.anything(),
    );
  });
});
