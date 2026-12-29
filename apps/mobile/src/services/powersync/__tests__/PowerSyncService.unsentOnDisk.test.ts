// What the phone still has to send, read for LocalDataGuard's questions: unsent changes
// (ps_crud), the rows other features keep in the shared offline_queue (sync rig F5: only
// ps_crud was counted) and the anesthesia changes the server refused, held in anesthesia_unsent.
// Signed out, the database file is opened for the count and closed again.
import { PowerSyncService } from '../PowerSyncService';

jest.mock('@powersync/react-native', () => {
  class FakePowerSyncDatabase {
    static instances: FakePowerSyncDatabase[] = [];
    static rows: Record<string, unknown[]> = {};
    closed = false;
    waitForReady = jest.fn(async () => {});
    getAll = jest.fn(async (sql: string) => {
      if (/FROM ps_crud/.test(sql)) return FakePowerSyncDatabase.rows.crud ?? [];
      if (/FROM offline_queue/.test(sql)) return FakePowerSyncDatabase.rows.queue ?? [];
      if (/FROM anesthesia_unsent/.test(sql)) return FakePowerSyncDatabase.rows.held ?? [];
      throw new Error(`unexpected query: ${sql}`);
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
  TokenStorage: { getAuthToken: () => null, getPowerSyncToken: () => null, needsPowerSyncRefresh: () => false },
}));
jest.mock('../../EncryptionKeyManager', () => ({
  getOrCreateEncryptionKey: jest.fn(async () => 'key'),
  deleteEncryptionKey: jest.fn(),
}));
jest.mock('../migrateToCipherDb', () => ({ migrateToCipherDb: jest.fn() }));
jest.mock('../dbFiles', () => ({
  DB_NAME: 'test.db',
  dbFileExists: jest.fn(async () => true),
  deleteDbFiles: jest.fn(),
}));
jest.mock('../../../utils/storage', () => ({ storageUtils: { getToken: () => null } }));

const { PowerSyncDatabase: FakeDb } = jest.requireMock('@powersync/react-native') as {
  PowerSyncDatabase: { instances: Array<{ closed: boolean }>; rows: Record<string, unknown[]> };
};
const { dbFileExists } = jest.requireMock('../dbFiles') as { dbFileExists: jest.Mock };

const QUEUE = [
  { operation: 'send_message', tableName: 'internal_message_threads', count: 2 },
  { operation: 'upload_patient_photo', tableName: 'patient_media', count: 1 },
];

describe('PowerSyncService.readUnsentOnDisk', () => {
  beforeEach(() => {
    FakeDb.instances.length = 0;
    FakeDb.rows = { crud: [{ count: 3 }], queue: QUEUE, held: [{ count: 2 }] };
    dbFileExists.mockResolvedValue(true);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('signed out: opens the file, counts changes, queued sends and held anesthesia changes, and closes it again', async () => {
    const service = new PowerSyncService();
    await expect(service.readUnsentOnDisk({})).resolves.toEqual({ changes: 3, queued: QUEUE, heldAnesthesia: 2 });
    expect(FakeDb.instances).toHaveLength(1);
    expect(FakeDb.instances[0].closed).toBe(true);
  });

  it('signed in: reads the open database and leaves it open', async () => {
    const service = new PowerSyncService();
    const open = new (FakeDb as any)();
    (service as any).db = open;
    FakeDb.instances.length = 0;
    await expect(service.readUnsentOnDisk({})).resolves.toEqual({ changes: 3, queued: QUEUE, heldAnesthesia: 2 });
    expect(FakeDb.instances).toHaveLength(0);
    expect(open.closed).toBe(false);
  });

  it('no database file: nothing unsent, nothing opened', async () => {
    dbFileExists.mockResolvedValue(false);
    const service = new PowerSyncService();
    await expect(service.readUnsentOnDisk({})).resolves.toEqual({ changes: 0, queued: [], heldAnesthesia: 0 });
    expect(FakeDb.instances).toHaveLength(0);
  });
});
