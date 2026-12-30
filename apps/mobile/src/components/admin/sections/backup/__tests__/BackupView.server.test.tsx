// BackupView, server side (admin parity M5b): the plain-backup warning shows under the empty
// passphrase box before any tap, the make buttons ask the web's question first, delete asks
// before anything is sent, and restore (and a backup with the sign-in data) are rows that open
// the web admin.
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import {
  PLAIN_BACKUP_BACK,
  PLAIN_BACKUP_CONFIRM,
  PLAIN_BACKUP_TITLE,
  plainBackupWarning,
} from '@firstline/shared/backup';
import { ADMIN_WEB_ONLY_PARTS } from '@firstline/shared/admin';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
jest.mock('../../../../../services/powersync/PowerSyncService', () => ({
  powerSyncService: { count: jest.fn(async () => 0), getAll: jest.fn(async () => []) },
}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  TemporaryDirectoryPath: '/tmp/app',
  writeFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
  exists: jest.fn(() => Promise.resolve(false)),
}));
jest.mock('react-native-blob-util', () => ({ __esModule: true, default: {} }));
jest.mock('../../../../../config', () => ({
  getApiUrl: () => 'https://clinic.example.test/api',
  getBaseUrl: () => 'https://clinic.example.test',
}));
jest.mock('../../../../../utils/storage', () => ({ storageUtils: { getToken: jest.fn(async () => 't') } }));
jest.mock('../../../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));

import BackupView from '../BackupView';

jest.setTimeout(30_000);

const respond = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const backup = {
  id: 'b-1',
  createdBy: 'u1',
  createdByName: 'Amira Haddad',
  fileName: 'server-backup-1.json',
  fileSize: 100,
  status: 'available',
  backupMode: 'clinical',
  backupSource: 'server',
  tables: [],
  totalRecords: 4,
  encrypted: false,
  createdAt: '2026-12-20T10:00:00.000Z',
};

describe('BackupView: server backups, the plain warning, delete and the web rows', () => {
  let posts: { url: string; body: unknown }[];
  beforeEach(() => {
    posts = [];
    (globalThis as any).fetch = jest.fn(async (url: string, init: any = {}) => {
      if (init.method === 'POST') posts.push({ url, body: init.body ? JSON.parse(init.body) : undefined });
      if (url.endsWith('/create-server')) {
        return respond(201, { backup: { id: 'b-2', totalRecords: 4, tables: [1] } });
      }
      return respond(200, { backups: [backup], files: [] });
    });
  });

  it('warns under the empty passphrase box before any tap, and the warning goes with a passphrase', async () => {
    const view = render(<BackupView />);
    await waitFor(() => expect(view.getByText('server-backup-1.json')).toBeTruthy());
    const warning = view.getByTestId('backup-plain-warning');
    expect(within(warning).getByText(`Not encrypted. ${plainBackupWarning(null)}`)).toBeTruthy();
    fireEvent.changeText(view.getByTestId('backup-passphrase'), 'abc');
    expect(view.queryByTestId('backup-plain-warning')).toBeNull();
    expect(view.getByText('3/12 characters minimum')).toBeTruthy();
  });

  it('asks the web question before a plain server backup; "Add a passphrase" sends nothing', async () => {
    const view = render(<BackupView />);
    await waitFor(() => expect(view.getByText('server-backup-1.json')).toBeTruthy());
    fireEvent.press(view.getByTestId('backup-make-server'));
    expect(view.getByText(PLAIN_BACKUP_TITLE)).toBeTruthy();
    expect(view.getByText(plainBackupWarning('clinical'))).toBeTruthy();
    fireEvent.press(view.getByText(PLAIN_BACKUP_BACK));
    expect(view.queryByText(PLAIN_BACKUP_TITLE)).toBeNull();
    expect(posts).toEqual([]);

    fireEvent.press(view.getByTestId('backup-make-server'));
    await act(async () => {
      fireEvent.press(view.getByText(PLAIN_BACKUP_CONFIRM));
    });
    await waitFor(() => expect(view.getByTestId('backup-done')).toBeTruthy());
    expect(posts.map((p) => [p.url, p.body])).toEqual([
      ['https://clinic.example.test/api/admin/POST/backups/create-server', { backupMode: 'clinical' }],
    ]);
  });

  it('the server button is off while the passphrase is too short', async () => {
    const view = render(<BackupView />);
    await waitFor(() => expect(view.getByText('server-backup-1.json')).toBeTruthy());
    fireEvent.changeText(view.getByTestId('backup-passphrase'), 'short');
    expect(view.getByTestId('backup-make-server').props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    fireEvent.press(view.getByTestId('backup-make-server'));
    expect(view.queryByText(PLAIN_BACKUP_TITLE)).toBeNull();
    expect(posts).toEqual([]);
  });

  it('delete asks first and sends only after "Delete"', async () => {
    const view = render(<BackupView />);
    await waitFor(() => expect(view.getByText('server-backup-1.json')).toBeTruthy());
    fireEvent.press(view.getByTestId('backup-delete-b-1'));
    expect(view.getByText('Are you sure you want to delete "server-backup-1.json"? This action cannot be undone.')).toBeTruthy();
    fireEvent.press(view.getByText('Cancel'));
    expect(posts).toEqual([]);

    fireEvent.press(view.getByTestId('backup-delete-b-1'));
    // The card's Delete, then the dialog's (drawn last).
    await act(async () => {
      fireEvent.press(view.getAllByText('Delete').slice(-1)[0]);
    });
    await waitFor(() => expect(posts.map((p) => p.url)).toEqual(['https://clinic.example.test/api/admin/POST/backups/b-1/delete']));
  });

  it('restore opens the web admin at Database Backups; a backup with sign-in data shows in Full Migration', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    open.mockClear();
    const view = render(<BackupView />);
    await waitFor(() => expect(view.getByText('server-backup-1.json')).toBeTruthy());
    expect(view.getByText(ADMIN_WEB_ONLY_PARTS['database-backups/restore'].why)).toBeTruthy();
    fireEvent.press(view.getByTestId('backup-restore-web'));
    expect(open).toHaveBeenCalledWith('https://clinic.example.test/admin?section=database-backups');

    expect(view.queryByTestId('backup-auth-bundle-web')).toBeNull();
    fireEvent.press(view.getByText('Full Migration'));
    expect(view.getByTestId('backup-auth-bundle-web')).toBeTruthy();
    expect(view.getByText(ADMIN_WEB_ONLY_PARTS['database-backups/auth-bundle'].why)).toBeTruthy();
    open.mockRestore();
  });
});
