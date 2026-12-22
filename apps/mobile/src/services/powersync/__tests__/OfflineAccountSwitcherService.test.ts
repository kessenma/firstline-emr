// apps/mobile/src/services/powersync/__tests__/OfflineAccountSwitcherService.test.ts
// The account type switch must not report success for a change the server never stored.

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn() },
}));

jest.mock('../../api', () => ({
  apiClient: { patch: jest.fn(), post: jest.fn() },
}));

jest.mock('../PowerSyncService', () => {
  const service = {
    isReady: jest.fn(),
    execute: jest.fn(),
    query: jest.fn(),
    getSyncStatus: jest.fn(() => ({ connected: false })),
  };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});

jest.mock('../../TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'token' } }));

jest.mock('../../../db/powerSyncSchema', () => ({
  TABLES: { USERS: 'users', OFFLINE_QUEUE: 'offline_queue', USER_PROFILE_LOGS: 'user_profile_logs' },
}));

import NetInfo from '@react-native-community/netinfo';
import { apiClient } from '../../api';
import { offlineAccountSwitcher } from '../OfflineAccountSwitcherService';
import { CLINICIAN } from '@firstline/shared/user';

const service = jest.requireMock('../PowerSyncService').__service;
const netFetch = NetInfo.fetch as jest.Mock;
const patch = apiClient.patch as jest.Mock;
const post = apiClient.post as jest.Mock;
const user = { id: 'u1', accountType: 'Triage', isAdmin: true };

beforeEach(() => {
  jest.clearAllMocks();
  netFetch.mockResolvedValue({ isConnected: true });
  service.isReady.mockReturnValue(true);
  service.getSyncStatus.mockReturnValue({ connected: false });
});

describe('switchAccountType', () => {
  it('asks the server even while PowerSync is not connected', async () => {
    patch.mockResolvedValue({ data: { accountType: CLINICIAN }, status: 200 });

    const result = await offlineAccountSwitcher.switchAccountType('u1', 'Triage', CLINICIAN, user);

    expect(patch).toHaveBeenCalledWith('/api/user/u1', { accountType: CLINICIAN });
    expect(result).toMatchObject({ success: true, isOffline: false, queuedForSync: false });
    expect(result.updatedUser.accountType).toBe(CLINICIAN);
    // The server logs the change itself; the old extra POST went to a route without POST.
    expect(post).not.toHaveBeenCalled();
    expect(service.execute).not.toHaveBeenCalled();
  });

  it('reports a refusal from the server instead of switching locally', async () => {
    patch.mockResolvedValue({ error: 'Not allowed in the demo', status: 403, demoBlocked: true });

    const result = await offlineAccountSwitcher.switchAccountType('u1', 'Triage', CLINICIAN, user);

    expect(result).toMatchObject({ success: false, error: 'Not allowed in the demo' });
    expect(result.updatedUser.accountType).toBe('Triage');
    expect(service.execute).not.toHaveBeenCalled();
  });

  it('queues the change when the server cannot be reached', async () => {
    patch.mockResolvedValue({ error: 'Network request failed', status: 0 });

    const result = await offlineAccountSwitcher.switchAccountType('u1', 'Triage', CLINICIAN, user);

    expect(result).toMatchObject({ success: true, isOffline: true, queuedForSync: true });
    const inserts = service.execute.mock.calls.filter(([sql]: [string]) =>
      sql.includes('INSERT INTO offline_queue'),
    );
    expect(inserts).toHaveLength(1);
    expect(inserts[0][1][2]).toBe('users');
  });

  it('queues without calling the server when there is no network', async () => {
    netFetch.mockResolvedValue({ isConnected: false });

    const result = await offlineAccountSwitcher.switchAccountType('u1', 'Triage', CLINICIAN, user);

    expect(patch).not.toHaveBeenCalled();
    expect(result).toMatchObject({ success: true, queuedForSync: true });
  });

  it('fails when offline and nothing can hold the change', async () => {
    netFetch.mockResolvedValue({ isConnected: false });
    service.isReady.mockReturnValue(false);

    const result = await offlineAccountSwitcher.switchAccountType('u1', 'Triage', CLINICIAN, user);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/offline/i);
    expect(result.updatedUser.accountType).toBe('Triage');
  });
});

describe('processPendingQueue', () => {
  it('keeps a queued switch the server refused and drops old log entries', async () => {
    service.query.mockResolvedValue([
      { id: 'q1', operation: 'update', table_name: 'users', record_id: 'u1', data: JSON.stringify({ accountType: CLINICIAN }) },
      { id: 'q2', operation: 'create', table_name: 'user_profile_logs', record_id: 'l1', data: '{}' },
    ]);
    patch.mockResolvedValue({ error: 'Server error', status: 500 });

    const result = await offlineAccountSwitcher.processPendingQueue();

    expect(result).toEqual({ processed: 2, succeeded: 1, failed: 1 });
    const deleted = service.execute.mock.calls
      .filter(([sql]: [string]) => sql.startsWith('DELETE'))
      .map(([, args]: [string, string[]]) => args[0]);
    expect(deleted).toEqual(['q2']);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('the shared offline_queue', () => {
  it("reads, counts and clears only the switcher's own rows", async () => {
    service.query.mockResolvedValue([]);
    await offlineAccountSwitcher.getPendingCount();
    await offlineAccountSwitcher.processPendingQueue();
    await offlineAccountSwitcher.getPendingItems();
    await offlineAccountSwitcher.clearQueue();

    const sql: string[] = [...service.query.mock.calls, ...service.execute.mock.calls].map(
      (call: unknown[]) => String(call[0]),
    );
    expect(sql).toHaveLength(4);
    for (const q of sql) {
      expect(q).toContain("table_name IN ('users', 'user_profile_logs')");
    }
  });
});
