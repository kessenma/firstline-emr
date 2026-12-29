// Sign out and in again in one run (edge audit ST-15): the service must close the database
// it opened before opening the next one, so there is never a second PowerSyncDatabase on
// the same file. Native modules are mocked; the fake database records each instance.
import { PowerSyncService } from '../PowerSyncService';

jest.mock('@powersync/react-native', () => {
  class FakePowerSyncDatabase {
    static instances: FakePowerSyncDatabase[] = [];
    connected = false;
    closed = false;
    waitForReady = jest.fn(async () => {});
    registerListener = jest.fn(() => () => {});
    connect = jest.fn(async () => {
      this.connected = true;
    });
    disconnect = jest.fn(async () => {
      this.connected = false;
    });
    close = jest.fn(async () => {
      this.closed = true;
    });
    constructor() {
      FakePowerSyncDatabase.instances.push(this);
    }
  }
  return {
    PowerSyncDatabase: FakePowerSyncDatabase,
    SyncStreamConnectionMethod: { WEB_SOCKET: 'web-socket', HTTP: 'http' },
    LogLevels: { trace: 0, debug: 1, info: 2, warn: 3, error: 4 },
  };
});
jest.mock('../../TokenStorage', () => ({
  TokenStorage: {
    getAuthToken: () => 'test-auth-token',
    getPowerSyncToken: () => 'test-sync-token',
    needsPowerSyncRefresh: () => false,
  },
}));
jest.mock('../../EncryptionKeyManager', () => ({
  getOrCreateEncryptionKey: jest.fn(async () => 'key'),
  deleteEncryptionKey: jest.fn(),
}));
jest.mock('../migrateToCipherDb', () => ({ migrateToCipherDb: jest.fn() }));
jest.mock('../dbFiles', () => ({
  DB_NAME: 'test.db',
  dbFileExists: jest.fn(),
  deleteDbFiles: jest.fn(async () => ['test.db']),
}));
jest.mock('../../../utils/storage', () => ({ storageUtils: { getToken: () => null } }));

const { PowerSyncDatabase: FakeDb } = jest.requireMock('@powersync/react-native') as {
  PowerSyncDatabase: { instances: Array<{ closed: boolean; connected: boolean }> };
};
const { deleteDbFiles } = jest.requireMock('../dbFiles') as { deleteDbFiles: jest.Mock };

const config = { serverUrl: 'https://sync.example.org', schema: {} as any };

function openDatabases() {
  return FakeDb.instances.filter((db) => !db.closed);
}

describe('PowerSyncService sign-out', () => {
  const realFetch = global.fetch;

  beforeEach(() => {
    FakeDb.instances.length = 0;
    deleteDbFiles.mockClear();
    global.fetch = jest.fn(async () => ({ status: 200 })) as any;
  });

  afterAll(() => {
    global.fetch = realFetch;
  });

  it('closes the database on sign-out and keeps the file', async () => {
    const service = new PowerSyncService();
    await service.initialize(config);
    expect(service.isReady()).toBe(true);

    await service.closeForSignOut();

    expect(service.isReady()).toBe(false);
    expect(service.getDatabase()).toBeNull();
    expect(openDatabases()).toHaveLength(0);
    expect(deleteDbFiles).not.toHaveBeenCalled();
  });

  it('opens exactly one database after sign-out and sign-in again', async () => {
    const service = new PowerSyncService();
    await service.initialize(config);
    await service.closeForSignOut();
    await service.initialize(config);

    expect(FakeDb.instances).toHaveLength(2);
    expect(openDatabases()).toHaveLength(1);
    expect(service.getDatabase()).toBe(FakeDb.instances[1]);
  });

  it('closes a handle that disconnect() left open before opening again', async () => {
    const service = new PowerSyncService();
    await service.initialize(config);
    await service.disconnect();
    await service.initialize(config);

    expect(openDatabases()).toHaveLength(1);
    expect(FakeDb.instances[0].closed).toBe(true);
  });

  it('closes the old database when the server changes', async () => {
    const service = new PowerSyncService();
    await service.initialize(config);
    await service.initialize({ ...config, serverUrl: 'https://other.example.org' });

    expect(openDatabases()).toHaveLength(1);
    expect(FakeDb.instances[0].closed).toBe(true);
  });

  it('still deletes the file when clearing for another account', async () => {
    const service = new PowerSyncService();
    await service.initialize(config);
    await service.clearForNewAccount();

    expect(openDatabases()).toHaveLength(0);
    expect(deleteDbFiles).toHaveBeenCalledWith('test.db');
  });

  // IOS3: with SDK 2.1.0 a sync attempt whose connection closed while opening never ended,
  // and the SDK's disconnect() (also called by close()) waits for it, so sign-out waited
  // forever and "remove data" never ran. Sign-out now goes on after RELEASE_TIMEOUT_MS.
  describe('when the SDK never finishes disconnecting', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    function stuck(db: any) {
      db.disconnect.mockImplementation(() => new Promise(() => {}));
      db.close.mockImplementation(() => new Promise(() => {}));
    }

    it('sign-out still finishes and the next sign-in opens a database', async () => {
      const service = new PowerSyncService();
      await service.initialize(config);
      stuck(FakeDb.instances[0]);

      let finished = false;
      const signOut = service.closeForSignOut().then(() => (finished = true));
      await jest.advanceTimersByTimeAsync(9_000);
      expect(finished).toBe(false);
      await jest.advanceTimersByTimeAsync(12_000);
      await signOut;
      expect(finished).toBe(true);
      expect(service.getDatabase()).toBeNull();

      await service.initialize(config);
      expect(service.getDatabase()).toBe(FakeDb.instances[1]);
    });

    it('"remove data" still deletes the file', async () => {
      const service = new PowerSyncService();
      await service.initialize(config);
      stuck(FakeDb.instances[0]);

      const clearing = service.clearForNewAccount();
      await jest.advanceTimersByTimeAsync(21_000);
      await clearing;
      expect(deleteDbFiles).toHaveBeenCalledWith('test.db');
    });
  });

  describe('reconnect', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      jest.spyOn(console, 'log').mockImplementation(() => {});
    });
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('stops waiting on a connect that never returns, so a later reconnect runs', async () => {
      const service = new PowerSyncService();
      await service.initialize(config);
      const db = FakeDb.instances[0] as any;
      db.connected = false;
      db.connect.mockImplementationOnce(() => new Promise(() => {}));

      const first = service.reconnect();
      await jest.advanceTimersByTimeAsync(61_000);
      await first;

      db.connect.mockClear();
      const second = service.reconnect();
      await jest.advanceTimersByTimeAsync(5_000);
      await second;
      expect(db.connect).toHaveBeenCalledTimes(1);
    });
  });
});
