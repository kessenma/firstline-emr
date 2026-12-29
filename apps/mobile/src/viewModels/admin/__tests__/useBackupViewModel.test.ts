// useBackupViewModel: a table the phone can't read shows an error, not "0 records", and is
// left out of the backup by name, instead of going in as an empty table. Some tables of the
// backup lists are not on an admin's phone yet (no client table or no sync rule); they stay in
// the list for now (a later phase syncs them), so the screen must say they weren't read.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { CLINICAL_BACKUP_TABLES } from '@firstline/shared/admin';

const mockCount = jest.fn();
const mockGetAll = jest.fn();
jest.mock('../../../services/powersync/PowerSyncService', () => ({
  powerSyncService: {
    count: (...args: unknown[]) => mockCount(...args),
    getAll: (...args: unknown[]) => mockGetAll(...args),
  },
}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  TemporaryDirectoryPath: '/tmp/app',
  writeFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
  exists: jest.fn(() => Promise.resolve(false)),
}));
jest.mock('react-native-blob-util', () => ({ __esModule: true, default: {} }));
jest.mock('../../../config', () => ({ getApiUrl: () => 'https://clinic.example.test/api' }));
jest.mock('../../../utils/storage', () => ({ storageUtils: { getToken: jest.fn(async () => 't') } }));
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));

import { useBackupViewModel } from '../useBackupViewModel';
import { installRecordingFormData, RecordingFormData } from '../../../testing/recordingFormData';

jest.setTimeout(30_000);

const MISSING = 'legal_documents';
const noTable = (t: string) => new Error(`no such table: ${t}`);

describe('useBackupViewModel', () => {
  const uploads: RecordingFormData[] = [];
  let restoreFormData: () => void;
  beforeAll(() => {
    restoreFormData = installRecordingFormData();
  });
  afterAll(() => restoreFormData());

  beforeEach(() => {
    jest.clearAllMocks();
    uploads.length = 0;
    mockCount.mockImplementation(async (t: string) => {
      if (t === MISSING) throw noTable(t);
      return 2;
    });
    mockGetAll.mockImplementation(async (t: string) => {
      if (t === MISSING) throw noTable(t);
      return [{ id: `${t}-1` }, { id: `${t}-2` }];
    });
    (globalThis as any).fetch = jest.fn(async (url: string, init?: { body?: unknown }) => {
      if (url.endsWith('/admin/POST/backups/upload')) {
        uploads.push(init!.body as RecordingFormData);
        return { ok: true, status: 201, json: async () => ({ backup: {} }) };
      }
      return { ok: true, status: 200, json: async () => ({ backups: [], files: [] }) };
    });
  });

  it("shows the count error of a table it can't read instead of 0 records", async () => {
    const { result } = renderHook(() => useBackupViewModel());
    await waitFor(() => expect(result.current.tableCounts.length).toBe(CLINICAL_BACKUP_TABLES.length));
    const missing = result.current.tableCounts.find((t) => t.tableName === MISSING);
    expect(missing).toEqual({ tableName: MISSING, count: null, error: `no such table: ${MISSING}` });
    const read = result.current.tableCounts.find((t) => t.tableName === 'patients');
    expect(read).toEqual({ tableName: 'patients', count: 2 });
  });

  it('leaves an unread table out of the backup and names it', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useBackupViewModel());
    await waitFor(() => expect(result.current.tableCounts.length).toBeGreaterThan(0));
    await act(async () => {
      await result.current.createBackup();
    });
    expect(uploads).toHaveLength(1);
    const manifest = JSON.parse(String(uploads[0].parts.find(([k]) => k === 'tables')![1]));
    const names = manifest.map((m: { tableName: string }) => m.tableName);
    expect(names).not.toContain(MISSING);
    expect(names).toContain('patients');
    expect(result.current.progress.phase).toBe('done');
    expect(result.current.progress.message).toContain(`Not read on this phone: ${MISSING}`);
    alert.mockRestore();
  });
});
