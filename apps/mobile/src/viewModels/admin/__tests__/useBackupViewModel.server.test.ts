// useBackupViewModel, server side (admin parity M5b): a backup made on the server is the first
// choice; a backup without a passphrase waits for the plain-backup question's yes, whichever
// kind it is; a too-short passphrase makes nothing; delete goes to the route only through its
// confirmation; the list asks for 50 as the web. The passphrase goes in the one request body
// that needs it, is cleared once the server has it, and is never written to the console.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import type { BackupSummary } from '@firstline/shared/admin';

jest.mock('../../../services/powersync/PowerSyncService', () => ({
  powerSyncService: {
    count: jest.fn(async () => 1),
    getAll: jest.fn(async (t: string) => [{ id: `${t}-1` }]),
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
jest.mock('../../../utils/storage', () => ({ storageUtils: { getToken: jest.fn(async () => 'tok') } }));
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));

import { useBackupViewModel } from '../useBackupViewModel';
import { installRecordingFormData, RecordingFormData } from '../../../testing/recordingFormData';

jest.setTimeout(30_000);

const PASS = 'correct horse battery';
const API = 'https://clinic.example.test/api';

type Call = { url: string; method: string; body?: unknown; headers?: Record<string, string> };

const respond = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const listed = (id: string, fileName: string): BackupSummary =>
  ({
    id,
    createdBy: 'u1',
    createdByName: 'Amira Haddad',
    fileName,
    fileSize: 2048,
    status: 'available',
    backupMode: 'clinical',
    backupSource: 'server',
    tables: [],
    totalRecords: 12,
    encrypted: true,
    createdAt: '2026-12-20T10:00:00.000Z',
  }) as BackupSummary;

describe('useBackupViewModel: server backups and delete', () => {
  const calls: Call[] = [];
  const uploads: RecordingFormData[] = [];
  let list: BackupSummary[] = [];
  let createAnswer: { status: number; body: unknown } = { status: 201, body: {} };
  let deleteAnswer: { status: number; body: unknown } = { status: 200, body: { success: true } };
  let restoreFormData: () => void;
  let consoleSpies: jest.SpyInstance[] = [];

  beforeAll(() => {
    restoreFormData = installRecordingFormData();
  });
  afterAll(() => restoreFormData());

  beforeEach(() => {
    calls.length = 0;
    uploads.length = 0;
    list = [listed('b-1', 'server-backup-1.firstline-backup')];
    createAnswer = {
      status: 201,
      body: { success: true, backup: { id: 'b-2', fileName: 'server-backup-2.json', totalRecords: 40, tables: [1, 2, 3], backupMode: 'clinical' } },
    };
    deleteAnswer = { status: 200, body: { success: true } };
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) =>
      jest.spyOn(console, k).mockImplementation(() => {}),
    );
    (globalThis as any).fetch = jest.fn(async (url: string, init: any = {}) => {
      const method = init.method ?? 'GET';
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      calls.push({ url, method, body, headers: init.headers });
      if (url.endsWith('/admin/POST/backups/upload')) {
        uploads.push(init.body as RecordingFormData);
        return respond(201, { backup: {} });
      }
      if (url.endsWith('/admin/POST/backups/create-server')) {
        return respond(createAnswer.status, createAnswer.body);
      }
      if (/\/admin\/POST\/backups\/[^/]+\/delete$/.test(url)) {
        if (deleteAnswer.status < 300) list = list.filter((b) => !url.includes(`/${b.id}/`));
        return respond(deleteAnswer.status, deleteAnswer.body);
      }
      return respond(200, { backups: list, files: [] });
    });
  });

  afterEach(() => {
    // The passphrase never reaches the console, whatever happened.
    for (const spy of consoleSpies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain(PASS);
      spy.mockRestore();
    }
    jest.restoreAllMocks();
  });

  const posts = (suffix: string) => calls.filter((c) => c.method === 'POST' && c.url.endsWith(suffix));

  async function ready() {
    const hook = renderHook(() => useBackupViewModel());
    await waitFor(() => expect(hook.result.current.backups).toHaveLength(1));
    return hook;
  }

  it('asks the server for 50 backups, as the web does', async () => {
    await ready();
    expect(calls.find((c) => c.method === 'GET' && c.url.includes('/admin/GET/backups?'))?.url).toBe(
      `${API}/admin/GET/backups?limit=50`,
    );
  });

  it('makes an encrypted server backup at once, sends the passphrase only in the body, then clears it', async () => {
    const { result } = await ready();
    act(() => result.current.setCreatePassphrase(PASS));
    await act(async () => {
      result.current.requestServerBackup();
    });
    await waitFor(() => expect(result.current.progress.phase).toBe('done'));

    expect(result.current.plainAsk).toBeNull();
    const made = posts('/admin/POST/backups/create-server');
    expect(made).toHaveLength(1);
    expect(made[0].body).toEqual({ backupMode: 'clinical', passphrase: PASS });
    expect(made[0].headers?.Authorization).toBe('Bearer tok');
    expect(made[0].url).not.toContain(PASS);
    expect(result.current.createPassphrase).toBe('');
    expect(result.current.progressKind).toBe('server');
    expect(result.current.progress.message).toBe(
      'Server backup created (encrypted): 40 records backed up from 3 tables.',
    );
    expect(uploads).toHaveLength(0);
  });

  it('sends the chosen mode, and never asks for the sign-in data (that stays on the web)', async () => {
    const { result } = await ready();
    act(() => result.current.handleModeChange('full_migration'));
    act(() => result.current.setCreatePassphrase(PASS));
    await act(async () => {
      result.current.requestServerBackup();
    });
    await waitFor(() => expect(result.current.progress.phase).toBe('done'));
    const body = posts('/admin/POST/backups/create-server')[0].body as Record<string, unknown>;
    expect(body.backupMode).toBe('full_migration');
    expect(body).not.toHaveProperty('includeAuth');
    expect(body).not.toHaveProperty('embedMasterkey');
  });

  it('a too-short passphrase makes nothing and asks nothing', async () => {
    const { result } = await ready();
    act(() => result.current.setCreatePassphrase('short'));
    act(() => result.current.requestServerBackup());
    act(() => result.current.requestPhoneBackup());
    expect(result.current.plainAsk).toBeNull();
    expect(posts('/admin/POST/backups/create-server')).toHaveLength(0);
    expect(uploads).toHaveLength(0);
  });

  it('without a passphrase asks first; "Add a passphrase" makes nothing', async () => {
    const { result } = await ready();
    act(() => result.current.requestServerBackup());
    expect(result.current.plainAsk).toEqual({ kind: 'server', mode: 'clinical' });
    expect(posts('/admin/POST/backups/create-server')).toHaveLength(0);
    act(() => result.current.cancelPlain());
    expect(result.current.plainAsk).toBeNull();
    expect(posts('/admin/POST/backups/create-server')).toHaveLength(0);
  });

  it('the yes makes the plain server backup, with no passphrase in the body', async () => {
    const { result } = await ready();
    act(() => result.current.requestServerBackup());
    await act(async () => {
      result.current.confirmPlain();
    });
    await waitFor(() => expect(result.current.progress.phase).toBe('done'));
    expect(posts('/admin/POST/backups/create-server').map((c) => c.body)).toEqual([{ backupMode: 'clinical' }]);
    expect(result.current.progress.message).toBe('Server backup created: 40 records backed up from 3 tables.');
  });

  it('a yes given after the passphrase or the mode changed makes nothing (it asks again)', async () => {
    const { result } = await ready();
    act(() => result.current.requestServerBackup());
    act(() => result.current.setCreatePassphrase('x'));
    await act(async () => {
      result.current.confirmPlain();
    });
    act(() => result.current.setCreatePassphrase(''));
    act(() => result.current.requestServerBackup());
    act(() => result.current.handleModeChange('full_migration'));
    await act(async () => {
      result.current.confirmPlain();
    });
    expect(posts('/admin/POST/backups/create-server')).toHaveLength(0);
  });

  it('the phone copy asks the same question without a passphrase, and sends one when given', async () => {
    const { result } = await ready();
    act(() => result.current.requestPhoneBackup());
    expect(result.current.plainAsk).toEqual({ kind: 'phone', mode: 'clinical' });
    act(() => result.current.cancelPlain());
    expect(uploads).toHaveLength(0);

    act(() => result.current.setCreatePassphrase(PASS));
    await act(async () => {
      result.current.requestPhoneBackup();
    });
    await waitFor(() => expect(result.current.progress.phase).toBe('done'));
    expect(uploads).toHaveLength(1);
    expect(uploads[0].parts.find(([k]) => k === 'passphrase')?.[1]).toBe(PASS);
    expect(result.current.progressKind).toBe('phone');
    expect(result.current.createPassphrase).toBe('');
  });

  it("shows the server's sentence when it refuses the backup, and keeps the passphrase typed", async () => {
    createAnswer = { status: 400, body: { message: 'Passphrase must be at least 12 characters' } };
    const { result } = await ready();
    act(() => result.current.setCreatePassphrase(PASS));
    await act(async () => {
      result.current.requestServerBackup();
    });
    await waitFor(() => expect(result.current.progress.phase).toBe('error'));
    expect(result.current.progress.message).toBe('Passphrase must be at least 12 characters');
    expect(result.current.createPassphrase).toBe(PASS);
    expect(result.current.isCreatingServer).toBe(false);
  });

  it('deletes only after the confirmation, then the list no longer has it', async () => {
    const { result } = await ready();
    act(() => result.current.askDelete(result.current.backups[0]));
    expect(result.current.deleteTarget?.id).toBe('b-1');
    expect(posts('/delete')).toHaveLength(0);

    act(() => result.current.cancelDelete());
    expect(result.current.deleteTarget).toBeNull();
    expect(posts('/delete')).toHaveLength(0);

    act(() => result.current.askDelete(result.current.backups[0]));
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(posts('/delete').map((c) => c.url)).toEqual([`${API}/admin/POST/backups/b-1/delete`]);
    expect(result.current.deleteTarget).toBeNull();
    expect(result.current.backups).toEqual([]);
  });

  it("keeps the confirmation open with the server's sentence when the delete is refused", async () => {
    deleteAnswer = { status: 409, body: { message: 'Cannot delete a backup that is currently being restored' } };
    const { result } = await ready();
    act(() => result.current.askDelete(result.current.backups[0]));
    await act(async () => {
      await result.current.confirmDelete();
    });
    expect(result.current.deleteTarget?.id).toBe('b-1');
    expect(result.current.deleteError).toBe('Cannot delete a backup that is currently being restored');
    expect(result.current.backups).toHaveLength(1);
  });
});
