// View models of the phone admin's user sections (admin parity M1b): Edit and Call Logs,
// the pending admin-created accounts under Create user, a person's medical licences, and the
// Admin Management search by name or email (server first, the phone's rows offline).
jest.mock('../../../utils/admin/userSectionsApi', () => ({
  LOG_PAGE_SIZE: 25,
  fetchAllUsersLog: jest.fn(),
  fetchCallLog: jest.fn(),
  fetchPendingAdminCreated: jest.fn(),
  sendFollowUpEmail: jest.fn(),
  fetchMedicalLicences: jest.fn(),
  searchPeople: jest.fn(),
}));

const mockPowerSync = { isReady: jest.fn(() => true), query: jest.fn(), watch: jest.fn() };
jest.mock('../../../services/powersync/PowerSyncService', () => ({
  PowerSyncService: { getInstance: () => mockPowerSync },
}));
jest.mock('../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: () => ({ data: [], isLoading: false, error: null, refresh: jest.fn() }),
}));
jest.mock('../../../utils/admin/adminApi', () => ({ adminApi: {} }));

import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as api from '../../../utils/admin/userSectionsApi';
import { useUserLogsViewModel } from '../useUserLogsViewModel';
import { usePendingAdminCreatedViewModel } from '../usePendingAdminCreatedViewModel';
import { NO_LICENCE_MESSAGE, licenceViewerItems, useAdminMedicalLicence } from '../useAdminMedicalLicence';
import { useAdminManagementViewModel } from '../useAdminManagementViewModel';

const m = api as unknown as Record<string, jest.Mock>;
const page = (over = {}) => ({ total: 30, page: 1, limit: 25, totalPages: 2, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  mockPowerSync.isReady.mockReturnValue(true);
});

describe('useUserLogsViewModel', () => {
  it('loads the edit log first, then the call log when its tab opens', async () => {
    m.fetchAllUsersLog.mockResolvedValue({ ok: true, data: { logs: [{ id: 'e1' }], pagination: page() } });
    m.fetchCallLog.mockResolvedValue({ ok: true, data: { calls: [{ callId: 'c1' }], pagination: page({ total: 1, totalPages: 1 }) } });
    const { result } = renderHook(() => useUserLogsViewModel());

    await waitFor(() => expect(result.current.edits.loaded).toBe(true));
    expect(m.fetchAllUsersLog).toHaveBeenCalledWith(1);
    expect(m.fetchCallLog).not.toHaveBeenCalled();
    expect(result.current.edits.rows).toEqual([{ id: 'e1' }]);

    act(() => result.current.setEditPage(2));
    await waitFor(() => expect(m.fetchAllUsersLog).toHaveBeenLastCalledWith(2));

    act(() => result.current.setTab('calls'));
    await waitFor(() => expect(result.current.calls.loaded).toBe(true));
    expect(m.fetchCallLog).toHaveBeenCalledWith(1, 'all');
  });

  it('a filter goes back to page 1 and asks with it', async () => {
    m.fetchAllUsersLog.mockResolvedValue({ ok: true, data: { logs: [], pagination: page() } });
    m.fetchCallLog.mockResolvedValue({ ok: true, data: { calls: [], pagination: page() } });
    const { result } = renderHook(() => useUserLogsViewModel());
    act(() => result.current.setTab('calls'));
    act(() => result.current.setCallPage(2));
    await waitFor(() => expect(m.fetchCallLog).toHaveBeenLastCalledWith(2, 'all'));
    act(() => result.current.setCallStatus('missed'));
    await waitFor(() => expect(m.fetchCallLog).toHaveBeenLastCalledWith(1, 'missed'));
    expect(result.current.callPage).toBe(1);
  });

  it("keeps the server's sentence and tries again on reload", async () => {
    m.fetchAllUsersLog.mockResolvedValueOnce({ ok: false, status: 0, message: 'No connection' });
    const { result } = renderHook(() => useUserLogsViewModel());
    await waitFor(() => expect(result.current.edits.error).toBe('No connection'));
    m.fetchAllUsersLog.mockResolvedValue({ ok: true, data: { logs: [], pagination: page({ total: 0, totalPages: 0 }) } });
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.edits.error).toBeNull();
    expect(result.current.edits.loaded).toBe(true);
  });
});

describe('usePendingAdminCreatedViewModel', () => {
  it('lists the accounts, sends a follow-up, then reads the list again', async () => {
    m.fetchPendingAdminCreated.mockResolvedValue({ ok: true, data: { success: true, pendingUsers: [{ id: 'u1' }] } });
    m.sendFollowUpEmail.mockResolvedValue({ ok: true, data: { success: true } });
    const { result } = renderHook(() => usePendingAdminCreatedViewModel());
    await act(async () => {
      await result.current.load();
    });
    expect(result.current.users).toEqual([{ id: 'u1' }]);

    let sent: unknown;
    await act(async () => {
      sent = await result.current.sendFollowUp('u1');
    });
    expect(sent).toEqual({ ok: true });
    expect(m.sendFollowUpEmail).toHaveBeenCalledWith('u1');
    await waitFor(() => expect(m.fetchPendingAdminCreated).toHaveBeenCalledTimes(2));
  });

  it('says why a follow-up was not sent', async () => {
    m.sendFollowUpEmail.mockResolvedValue({ ok: false, status: 400, message: 'User has already confirmed their email' });
    const { result } = renderHook(() => usePendingAdminCreatedViewModel());
    let sent: unknown;
    await act(async () => {
      sent = await result.current.sendFollowUp('u1');
    });
    expect(sent).toEqual({ ok: false, message: 'User has already confirmed their email' });
    expect(result.current.sendingId).toBeNull();
  });
});

describe('useAdminMedicalLicence', () => {
  const files = [
    { specialty: 'Spine', signedUrl: 'https://files.example.org/a.jpg?sig=1', mimeType: 'image/jpeg' },
    { specialty: 'Ortho', signedUrl: 'https://files.example.org/b.pdf?sig=2' },
    { specialty: 'Empty', signedUrl: '' },
  ];

  it('makes one viewer page per licence, a PDF as a PDF', () => {
    const items = licenceViewerItems(files, 'u1');
    expect(items.map(i => [i.type, i.caption])).toEqual([
      ['image', 'Licence: Spine'],
      ['pdf', 'Licence: Ortho'],
    ]);
  });

  it('opens the licences of the person asked for', async () => {
    m.fetchMedicalLicences.mockResolvedValue({ ok: true, data: { licenses: files, userId: 'u1', userName: 'Noor Test' } });
    const { result } = renderHook(() => useAdminMedicalLicence());
    await act(async () => {
      await result.current.open('u1', 'Noor');
    });
    expect(m.fetchMedicalLicences).toHaveBeenCalledWith('u1');
    expect(result.current.items).toHaveLength(2);
    expect(result.current.openFor).toEqual({ userId: 'u1', name: 'Noor Test' });
    expect(result.current.error).toBeNull();
  });

  it('says there is no licence on a 404 or an empty list', async () => {
    m.fetchMedicalLicences.mockResolvedValue({ ok: false, status: 404, message: 'User has no medical licenses' });
    const { result } = renderHook(() => useAdminMedicalLicence());
    await act(async () => {
      await result.current.open('u1', 'Noor');
    });
    expect(result.current.error).toBe(NO_LICENCE_MESSAGE);
    m.fetchMedicalLicences.mockResolvedValue({ ok: true, data: { licenses: [], userId: 'u1', userName: 'Noor' } });
    await act(async () => {
      await result.current.open('u1', 'Noor');
    });
    expect(result.current.error).toBe(NO_LICENCE_MESSAGE);
    act(() => result.current.close());
    expect(result.current.openFor).toBeNull();
  });
});

describe('useAdminManagementViewModel search', () => {
  it("asks the server by name or email, and shows its people", async () => {
    m.searchPeople.mockResolvedValue({
      ok: true,
      data: [{ id: 'u1', email: 'sara@example.org', firstName: 'Sara', lastName: 'Ali', accountType: 'clinician' }],
    });
    const { result } = renderHook(() => useAdminManagementViewModel());
    await act(async () => {
      await result.current.searchUsers('Sara Ali');
    });
    expect(m.searchPeople).toHaveBeenCalledWith('Sara Ali');
    expect(mockPowerSync.query).not.toHaveBeenCalled();
    expect(result.current.searchResults).toEqual([
      { id: 'u1', email: 'sara@example.org', firstName: 'Sara', lastName: 'Ali' },
    ]);
  });

  it("offline: searches the phone's own rows by name too", async () => {
    m.searchPeople.mockResolvedValue({ ok: false, status: 0, message: 'No connection' });
    mockPowerSync.query.mockResolvedValue([{ id: 'u2', email: 'omar@example.org', first_name: 'Omar', last_name: 'Khalil' }]);
    const { result } = renderHook(() => useAdminManagementViewModel());
    await act(async () => {
      await result.current.searchUsers('omar khalil');
    });
    const [sql, params] = mockPowerSync.query.mock.calls[0];
    expect(sql).toContain("LOWER(first_name || ' ' || last_name) LIKE ?");
    expect(params).toEqual(Array(4).fill('%omar khalil%'));
    expect(result.current.searchResults.map(u => u.id)).toEqual(['u2']);
  });

  it("a refusal from the server shows the server's words, not the phone's rows", async () => {
    m.searchPeople.mockResolvedValue({ ok: false, status: 403, message: 'Forbidden' });
    const { result } = renderHook(() => useAdminManagementViewModel());
    await act(async () => {
      await result.current.searchUsers('sara');
    });
    expect(mockPowerSync.query).not.toHaveBeenCalled();
    expect(result.current.searchError).toBe('Forbidden');
  });
});
