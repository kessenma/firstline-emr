// The sync connector and the minimum build (PRG10): the token refresh states this build in
// X-Firstline-App; an "update required" answer holds the notice, drops the stored sync token and
// gives the sync service no token (no fallback); other refusals are as before; and the first
// sync of a launch asks the server even with a good stored token.
import { PowerSyncService } from '../PowerSyncService';
import { updateRequired, UpdateRequiredError } from '../../updateRequired';

jest.mock('@powersync/react-native', () => ({
  PowerSyncDatabase: class {},
  SyncStreamConnectionMethod: { WEB_SOCKET: 'web-socket', HTTP: 'http' },
  LogLevels: { trace: 0, debug: 1, info: 2, warn: 3, error: 4 },
}));
jest.mock('../../TokenStorage', () => {
  const state = { syncToken: 'stored-sync-token' as string | null, needsRefresh: false };
  return {
    TokenStorage: {
      __state: state,
      getAuthToken: () => 'test-auth-token',
      getPowerSyncToken: () => state.syncToken,
      needsPowerSyncRefresh: () => state.needsRefresh,
      setPowerSyncToken: jest.fn((t: string) => {
        state.syncToken = t;
      }),
      clearPowerSyncToken: jest.fn(() => {
        state.syncToken = null;
      }),
    },
  };
});
jest.mock('../../EncryptionKeyManager', () => ({
  getOrCreateEncryptionKey: jest.fn(async () => 'key'),
  deleteEncryptionKey: jest.fn(),
}));
jest.mock('../migrateToCipherDb', () => ({ migrateToCipherDb: jest.fn() }));
jest.mock('../dbFiles', () => ({ DB_NAME: 'test.db', dbFileExists: jest.fn(), deleteDbFiles: jest.fn() }));
// The legacy fallback token: must never be used while the notice holds.
jest.mock('../../../utils/storage', () => ({ storageUtils: { getToken: () => 'legacy-token' } }));
jest.mock('../../phoneApp', () => ({
  phoneAppHeaders: () => ({ 'X-Firstline-App': 'ios/1.0.142 (143)' }),
}));
jest.mock('../../sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

const { TokenStorage } = jest.requireMock('../../TokenStorage') as {
  TokenStorage: {
    __state: { syncToken: string | null; needsRefresh: boolean };
    clearPowerSyncToken: jest.Mock;
  };
};
const { sessionEvents } = jest.requireMock('../../sessionEvents') as {
  sessionEvents: { emitUnauthorized: jest.Mock };
};

const UPDATE_BODY = {
  success: false,
  error: 'Update Firstline to keep syncing.',
  code: 'UPDATE_REQUIRED',
  platform: 'ios',
  minimumBuild: 150,
  updateUrl: 'https://firstline.care/download/',
};

function answer(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

let fetchMock: jest.Mock;
let service: any;

beforeEach(() => {
  updateRequired._reset();
  TokenStorage.__state.syncToken = 'stored-sync-token';
  TokenStorage.__state.needsRefresh = false;
  TokenStorage.clearPowerSyncToken.mockClear();
  sessionEvents.emitUnauthorized.mockClear();
  fetchMock = jest.fn();
  (global as any).fetch = fetchMock;
  service = PowerSyncService.getInstance() as any;
  service.config = { serverUrl: 'https://sync.example.org', schema: {}, authToken: 'config-token' };
  jest.spyOn(service, 'loadGetApiUrl').mockResolvedValue((p: string) => `https://clinic.example.org/api${p}`);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the sync token refresh', () => {
  it('states this build in X-Firstline-App', async () => {
    fetchMock.mockResolvedValue(answer(200, { success: true, powerSyncToken: 'fresh' }));
    const creds = await service.fetchCredentials();
    expect(creds).toEqual({ endpoint: 'https://sync.example.org', token: 'fresh' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://clinic.example.org/api/auth/refresh-powersync');
    expect(init.headers['X-Firstline-App']).toBe('ios/1.0.142 (143)');
    expect(init.headers.Authorization).toBe('Bearer test-auth-token');
  });

  it('asks the server once per launch even with a good stored token, then uses the stored one', async () => {
    fetchMock.mockResolvedValue(answer(200, { success: true, powerSyncToken: 'fresh' }));
    await service.fetchCredentials();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const second = await service.fetchCredentials();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.token).toBe('fresh');
  });

  it('"update required": the notice holds, the stored token is dropped, no token reaches the sync service', async () => {
    fetchMock.mockResolvedValue(answer(426, UPDATE_BODY));
    await expect(service.fetchCredentials()).rejects.toBeInstanceOf(UpdateRequiredError);
    expect(updateRequired.getSnapshot()).toEqual(UPDATE_BODY);
    expect(TokenStorage.clearPowerSyncToken).toHaveBeenCalledTimes(1);
    expect(TokenStorage.__state.syncToken).toBeNull();
    expect(sessionEvents.emitUnauthorized).not.toHaveBeenCalled();
    // Later attempts stop before any request.
    await expect(service.fetchCredentials()).rejects.toBeInstanceOf(UpdateRequiredError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a 426 without the code is not the notice: the stored token is used as before', async () => {
    fetchMock.mockResolvedValue(answer(426, { error: 'This app is too old for this server.', code: 'APP_TOO_OLD' }));
    const creds = await service.fetchCredentials();
    expect(creds.token).toBe('stored-sync-token');
    expect(updateRequired.isHeld()).toBe(false);
    expect(TokenStorage.clearPowerSyncToken).not.toHaveBeenCalled();
  });

  it('a 401 is left to AuthContext, as before', async () => {
    TokenStorage.__state.needsRefresh = true;
    fetchMock.mockResolvedValue(answer(401, { code: 'SESSION_EXPIRED' }));
    await service.fetchCredentials();
    expect(sessionEvents.emitUnauthorized).toHaveBeenCalledTimes(1);
    expect(updateRequired.isHeld()).toBe(false);
  });

  it('no connection: the stored token is used and nothing holds', async () => {
    fetchMock.mockRejectedValue(new Error('Network request failed'));
    const creds = await service.fetchCredentials();
    expect(creds.token).toBe('stored-sync-token');
    expect(updateRequired.isHeld()).toBe(false);
  });
});
