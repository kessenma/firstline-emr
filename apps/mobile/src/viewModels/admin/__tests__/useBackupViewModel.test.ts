// useBackupViewModel: a table the phone can't read shows an error, not "0 records", and is
// left out of the backup by name, instead of going in as an empty table. The tables only a
// server backup holds (KEPT_ON_SERVER_TABLES) are never counted, selected or read.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import {
  CLINICAL_BACKUP_TABLES,
  FULL_MIGRATION_TABLES,
  KEPT_ON_SERVER_TABLES,
} from '@firstline/shared/admin';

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

// Stands for a table the phone fails to read (a table every admin phone holds since P3B).
const MISSING = 'legal_documents';
const KEPT: readonly string[] = KEPT_ON_SERVER_TABLES;
const keptIn = (tables: readonly string[]) => tables.filter(t => KEPT.includes(t));
const noTable = (t: string) => new Error(`no such table: ${t}`);

type VM = ReturnType<typeof useBackupViewModel>;

/** The phone-copy button with no passphrase: the plain-backup question, then its yes. */
async function phoneCopyWithoutPassphrase(result: { current: VM }) {
  act(() => result.current.requestPhoneBackup());
  expect(result.current.plainAsk).toEqual({ kind: 'phone', mode: result.current.backupMode });
  await act(async () => {
    result.current.confirmPlain();
  });
  await waitFor(() => expect(['done', 'error']).toContain(result.current.progress.phase));
}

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
    await waitFor(() =>
      expect(result.current.tableCounts.length).toBe(CLINICAL_BACKUP_TABLES.length - keptIn(CLINICAL_BACKUP_TABLES).length),
    );
    const missing = result.current.tableCounts.find((t) => t.tableName === MISSING);
    expect(missing).toEqual({ tableName: MISSING, count: null, error: `no such table: ${MISSING}` });
    const read = result.current.tableCounts.find((t) => t.tableName === 'patients');
    expect(read).toEqual({ tableName: 'patients', count: 2 });
  });

  it('leaves an unread table out of the backup and names it', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useBackupViewModel());
    await waitFor(() => expect(result.current.tableCounts.length).toBeGreaterThan(0));
    await phoneCopyWithoutPassphrase(result);
    expect(uploads).toHaveLength(1);
    const manifest = JSON.parse(String(uploads[0].parts.find(([k]) => k === 'tables')![1]));
    const names = manifest.map((m: { tableName: string }) => m.tableName);
    expect(names).not.toContain(MISSING);
    expect(names).toContain('patients');
    expect(result.current.progress.phase).toBe('done');
    expect(result.current.progress.message).toContain(`Not read on this phone: ${MISSING}`);
    alert.mockRestore();
  });

  it('never counts, selects or reads a kept-on-server table, in either mode', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useBackupViewModel());
    await waitFor(() => expect(result.current.tableCounts.length).toBeGreaterThan(0));
    expect(keptIn(CLINICAL_BACKUP_TABLES)).toEqual(['notifications', 'notification_recipients']);
    expect(keptIn(result.current.selectedTables)).toEqual([]);
    expect(keptIn(result.current.selectableTables)).toEqual([]);
    expect(keptIn(result.current.availableTables)).toEqual(keptIn(CLINICAL_BACKUP_TABLES));

    act(() => result.current.toggleTable('notifications'));
    expect(result.current.selectedTables).not.toContain('notifications');

    act(() => result.current.handleModeChange('full_migration'));
    await waitFor(() =>
      expect(result.current.tableCounts.length).toBe(FULL_MIGRATION_TABLES.length - KEPT.length),
    );
    expect(keptIn(result.current.availableTables).sort()).toEqual([...KEPT].sort());
    expect(keptIn(result.current.selectedTables)).toEqual([]);
    act(() => result.current.deselectAll());
    act(() => result.current.selectAll());
    expect(result.current.selectedTables.sort()).toEqual(
      FULL_MIGRATION_TABLES.filter(t => !KEPT.includes(t)).sort(),
    );

    await phoneCopyWithoutPassphrase(result);
    const asked = [...mockCount.mock.calls, ...mockGetAll.mock.calls].map(c => c[0]);
    expect(keptIn(asked)).toEqual([]);
    const manifest = JSON.parse(String(uploads[0].parts.find(([k]) => k === 'tables')![1]));
    expect(keptIn(manifest.map((m: { tableName: string }) => m.tableName))).toEqual([]);
    expect(result.current.progress.message).not.toMatch(/notification|organization_profile/);
    alert.mockRestore();
  });
});
