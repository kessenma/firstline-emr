// A Telegram link code row an earlier build queued while offline (rig finding F2). That build
// made the code on the phone and showed it; uploading the row only asked the server for a new,
// different code, so the code read out to the patient never worked. Only the server makes link
// codes now: such a row is not sent, and the sync sheet says the code will not work.
import { PowerSyncService } from '../PowerSyncService';
import {
  OFFLINE_LINK_CODE_NOT_SENT,
  refusalSummary,
  uploadRefusalStore,
} from '../uploadRefusals';

jest.mock('@powersync/react-native', () => ({
  PowerSyncDatabase: class {},
  SyncStreamConnectionMethod: { WEB_SOCKET: 'web-socket', HTTP: 'http' },
  LogLevels: { trace: 0, debug: 1, info: 2, warn: 3, error: 4 },
}));
jest.mock('../../TokenStorage', () => ({
  TokenStorage: {
    getAuthToken: () => 'test-auth-token',
    getPowerSyncToken: () => null,
    needsPowerSyncRefresh: () => false,
  },
}));
jest.mock('../../EncryptionKeyManager', () => ({
  getOrCreateEncryptionKey: jest.fn(),
  deleteEncryptionKey: jest.fn(),
}));
jest.mock('../migrateToCipherDb', () => ({ migrateToCipherDb: jest.fn() }));
jest.mock('../dbFiles', () => ({
  DB_NAME: 'test.db',
  dbFileExists: jest.fn(),
  deleteDbFiles: jest.fn(),
}));
jest.mock('../../../utils/storage', () => ({ storageUtils: { getToken: () => null } }));

const PATIENT = '11111111-1111-4111-8111-111111111111';
const LINK_ROW = 'link-1766500000000-abc123';

function linkCodeRow() {
  return {
    clientId: 1,
    transactionId: 1,
    table: 'telegram_link_codes',
    op: 'PUT' as const,
    id: LINK_ROW,
    opData: {
      code: 'AB12CD34',
      patient_id: PATIENT,
      created_by_id: 'user-1',
      is_used: 0,
      expires_at: '2026-12-30T10:00:00.000Z',
      created_at: '2026-12-23T10:00:00.000Z',
    },
  };
}

describe('PowerSyncService upload connector — link codes queued by an earlier build', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    uploadRefusalStore.dismissAll();
    fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ code: 'SERVER99', expiresAt: '2026-12-30T10:00:00.000Z' }),
      text: async () => '{}',
    }));
    (global as any).fetch = fetchMock;
    for (const level of ['log', 'warn', 'error', 'info'] as const) {
      jest.spyOn(console, level).mockImplementation(() => {});
    }
  });

  afterEach(() => {
    (global as any).fetch = realFetch;
    jest.restoreAllMocks();
  });

  async function upload() {
    const complete = jest.fn(async () => {});
    const local: Record<string, Record<string, unknown>> = {
      [PATIENT]: { id: PATIENT, first_name: 'Amal', last_name: 'Testrow' },
    };
    const db = {
      getCrudBatch: async () => ({ crud: [linkCodeRow()], complete, haveMore: false }),
      getAll: async (sql: string, params: string[]) =>
        sql.includes('FROM patients') && local[params[0]] ? [local[params[0]]] : [],
    };
    const service = new PowerSyncService();
    (service as any).loadGetApiUrl = async () => (path: string) => `http://server.test/api${path}`;
    (service as any).db = db;
    const result = await (service as any).uploadData(db).then(
      () => 'ok',
      (e: Error) => e,
    );
    return { result, complete };
  }

  it('is not sent: asking the server would only make a different code', async () => {
    const { result, complete } = await upload();

    expect(result).toBe('ok');
    expect(fetchMock).not.toHaveBeenCalled();
    // It leaves the queue: nothing can make that code valid.
    expect(complete).toHaveBeenCalled();
  });

  it('the sync sheet says the code shown offline will not work, for whose chart', async () => {
    await upload();

    const list = uploadRefusalStore.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      table: 'telegram_link_codes',
      recordId: LINK_ROW,
      message: OFFLINE_LINK_CODE_NOT_SENT,
    });
    expect(refusalSummary(list)).toBe(
      `A Telegram link code for Amal Testrow wasn't saved on the server: ${OFFLINE_LINK_CODE_NOT_SENT}`,
    );
  });
});
