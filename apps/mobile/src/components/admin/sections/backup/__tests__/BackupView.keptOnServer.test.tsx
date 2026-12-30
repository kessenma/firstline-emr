// BackupView: the tables only a server backup holds (KEPT_ON_SERVER_TABLES) show as "Kept on the
// server", muted and not selectable, never as "Couldn't read" or "0 records", and are left out
// of the table count. Rendered with the real view model over a phone that holds every other
// table.
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  CLINICAL_BACKUP_TABLES,
  FULL_MIGRATION_TABLES,
  KEPT_ON_SERVER_TABLES,
} from '@firstline/shared/admin';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
const mockCount = jest.fn();
jest.mock('../../../../../services/powersync/PowerSyncService', () => ({
  powerSyncService: {
    count: (...args: unknown[]) => mockCount(...args),
    getAll: jest.fn(async () => []),
  },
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

const KEPT: readonly string[] = KEPT_ON_SERVER_TABLES;

describe('BackupView', () => {
  beforeEach(() => {
    mockCount.mockReset();
    mockCount.mockImplementation(async (t: string) => {
      if (KEPT.includes(t)) throw new Error(`no such table: ${t}`);
      return 0;
    });
    (globalThis as any).fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ backups: [], files: [] }),
    }));
  });

  it('shows the kept-on-server tables as kept on the server, not as unread or empty', async () => {
    const view = render(<BackupView />);
    await waitFor(() => expect(mockCount).toHaveBeenCalledWith('patients'));
    const kept = CLINICAL_BACKUP_TABLES.filter(t => KEPT.includes(t));
    const selectable = CLINICAL_BACKUP_TABLES.length - kept.length;

    expect(view.getAllByText('Kept on the server')).toHaveLength(kept.length);
    expect(view.queryByText("Couldn't read")).toBeNull();
    expect(view.getAllByText('0 records')).toHaveLength(selectable);
    expect(view.getByText(`Tables (${selectable}/${selectable})`)).toBeTruthy();
    for (const t of kept) {
      const row = view.getByTestId(`backup-table-${t}`);
      expect(row.props.accessibilityLabel).toBe(`${t}: kept on the server, not in a phone backup`);
      expect(row.props.accessibilityState).toEqual({ disabled: true });
      expect(row.props.onPress).toBeUndefined();
    }
    expect(mockCount.mock.calls.map(c => c[0]).filter(t => KEPT.includes(t))).toEqual([]);
  });

  it('keeps all three out of the full migration count, and "All" leaves them out', async () => {
    const view = render(<BackupView />);
    await waitFor(() => expect(mockCount).toHaveBeenCalledWith('patients'));
    fireEvent.press(view.getByText('Full Migration'));
    const selectable = FULL_MIGRATION_TABLES.length - KEPT.length;
    await waitFor(() => expect(view.getAllByText('Kept on the server')).toHaveLength(KEPT.length));
    fireEvent.press(view.getByText('None'));
    expect(view.getByText(`Tables (0/${selectable})`)).toBeTruthy();
    fireEvent.press(view.getByText('All'));
    expect(view.getByText(`Tables (${selectable}/${selectable})`)).toBeTruthy();
    expect(view.queryByText("Couldn't read")).toBeNull();
  });
});
