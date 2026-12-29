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
      if (/FROM patients/.test(sql)) return FakePowerSyncDatabase.rows.patients ?? [];
      if (/FROM surgical_cases/.test(sql)) return FakePowerSyncDatabase.rows.cases ?? [];
      if (/^SELECT \* FROM anesthesia_unsent$/.test(sql)) return FakePowerSyncDatabase.rows.heldRows ?? [];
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

describe('PowerSyncService.readHeldAnesthesiaOnDisk', () => {
  const HELD_ROW = {
    id: 'case_events:e1',
    table_name: 'case_events',
    row_id: 'e1',
    case_id: 'c1',
    patient_id: 'p1',
    op: 'PUT',
    data: '{"kind":"note","detail":"More fluid"}',
    code: 'case_signed',
    message: 'This record is signed.',
    refused_at: '2026-12-28T14:01:00.000Z',
  };

  beforeEach(() => {
    FakeDb.instances.length = 0;
    FakeDb.rows = {
      heldRows: [HELD_ROW],
      patients: [{ id: 'p1', first_name: 'Layla', last_name: 'Barakat', mrn: 42 }],
      cases: [{ id: 'c1', patient_id: 'p1', operation: 'Hernia repair' }],
    };
    dbFileExists.mockResolvedValue(true);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('signed out: reads the held changes with their patients and cases, then closes the file', async () => {
    const service = new PowerSyncService();
    const onDisk = await service.readHeldAnesthesiaOnDisk({});
    expect(onDisk.held).toHaveLength(1);
    expect(onDisk.held[0]).toMatchObject({ table: 'case_events', rowId: 'e1', data: { detail: 'More fluid' } });
    expect(onDisk.patients).toEqual(FakeDb.rows.patients);
    expect(onDisk.cases).toEqual(FakeDb.rows.cases);
    expect(FakeDb.instances[0].closed).toBe(true);
  });

  it('asks for patient names and record numbers only, never contact details', async () => {
    const service = new PowerSyncService();
    await service.readHeldAnesthesiaOnDisk({});
    const db = FakeDb.instances[0] as unknown as { getAll: jest.Mock };
    const patientSql = db.getAll.mock.calls.map((c) => c[0] as string).find((q) => /FROM patients/.test(q));
    expect(patientSql).toMatch(/^SELECT id, first_name, last_name, mrn FROM patients/);
  });

  it('nothing held: no patient or case is read', async () => {
    FakeDb.rows = { heldRows: [] };
    const service = new PowerSyncService();
    await expect(service.readHeldAnesthesiaOnDisk({})).resolves.toEqual({ held: [], patients: [], cases: [] });
  });
});
