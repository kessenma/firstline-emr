// useExistingUsersViewModel: Export CSV writes the people the screen lists (search and filter
// applied) and hands the file to the share sheet, the same way out as Medical Orders.
import { act, renderHook } from '@testing-library/react-native';
import { Alert, Platform, Share } from 'react-native';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';

const mockRows = [
  {
    id: 'u-1',
    first_name: 'Sara',
    last_name: 'Haddad',
    email: 'sara@example.org',
    account_type: CLINICIAN,
    countries: '["Jordan"]',
    doctor_specialty: '["Cardiology"]',
    created_at: '2026-01-01T00:00:00.000Z',
    authorized: 1,
    approval_date: '2026-03-04T10:00:00.000Z',
  },
  {
    id: 'u-2',
    first_name: 'Omar',
    last_name: 'Said',
    email: 'omar@example.org',
    account_type: TRIAGE,
    countries: null,
    doctor_specialty: null,
    created_at: '2026-01-01T00:00:00.000Z',
    authorized: 1,
    approval_date: null,
  },
];
jest.mock('../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: () => ({ data: mockRows, error: null, isLoading: false, refetch: jest.fn() }),
}));
jest.mock('../../../utils/admin/adminApi', () => ({ adminApi: {} }));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getUser: () => null } }));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  TemporaryDirectoryPath: '/tmp/app',
  writeFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
}));
jest.mock('react-native-blob-util', () => ({
  __esModule: true,
  default: { MediaCollection: { copyToMediaStore: jest.fn(() => Promise.resolve('content://x')) } },
}));

import { writeFile } from '@dr.pogodin/react-native-fs';
import { useExistingUsersViewModel } from '../useExistingUsersViewModel';

describe('useExistingUsersViewModel exportCsv', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
  });

  it('shares a CSV of the listed people as a file', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const { result } = renderHook(() => useExistingUsersViewModel());
    act(() => result.current.setSearchQuery('sara'));
    await act(async () => {
      await result.current.exportCsv();
    });
    const [path, text] = (writeFile as jest.Mock).mock.calls[0];
    expect(path).toMatch(/^\/tmp\/app\/existing-users-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(text).toContain('Sara Haddad,sara@example.org,Clinician,2026-03-04,Cardiology,Jordan');
    expect(text).not.toContain('Omar');
    expect(share).toHaveBeenCalledWith({ url: `file://${path}` });
    expect(result.current.isExporting).toBe(false);
  });

  it('says so when no one is listed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { result } = renderHook(() => useExistingUsersViewModel());
    act(() => result.current.setSearchQuery('nobody'));
    await act(async () => {
      await result.current.exportCsv();
    });
    expect(writeFile).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith('Nothing to export', 'No users are listed.');
  });
});
