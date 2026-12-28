// apps/mobile/src/services/__tests__/LocalDataGuard.clear.test.ts
// Removing the local data also removes what else the phone kept (services/localLeftovers.ts):
// after the database and the onLocalDataCleared listeners, and also when the database could
// not be deleted.
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));
jest.mock('../../db/powerSyncSchema', () => ({ powerSyncSchema: {} }));
jest.mock('../../config', () => ({
  clearLocalDataOwner: jest.fn(),
  countAccountsOnPhone: jest.fn(() => 1),
  getActiveBaseUrl: () => 'https://org.example.org',
  getLocalDataOwner: () => ({ server: 'https://org.example.org', lastUserByServer: {} }),
  getRecentServers: () => [],
  recordLocalDataOwner: jest.fn(),
}));
jest.mock('../powersync/PowerSyncService', () => {
  const service = { clearForNewAccount: jest.fn(async () => undefined) };
  return { PowerSyncService: { getInstance: () => service }, __service: service };
});
jest.mock('../localLeftovers', () => ({ removeLeftovers: jest.fn(async () => undefined) }));

import { clearLocalData } from '../LocalDataGuard';
import { sessionEvents } from '../sessionEvents';

const { __service: powerSync } = jest.requireMock('../powersync/PowerSyncService');
const { removeLeftovers } = jest.requireMock('../localLeftovers') as { removeLeftovers: jest.Mock };

beforeEach(() => {
  removeLeftovers.mockClear();
  powerSync.clearForNewAccount.mockReset().mockResolvedValue(undefined);
});

describe('clearLocalData', () => {
  test('removes the leftovers after the database and the listeners', async () => {
    const order: string[] = [];
    powerSync.clearForNewAccount.mockImplementation(async () => {
      order.push('database');
    });
    const stop = sessionEvents.onLocalDataCleared(() => order.push('listeners'));
    removeLeftovers.mockImplementation(async () => {
      order.push('leftovers');
    });
    await clearLocalData();
    stop();
    expect(order).toEqual(['database', 'listeners', 'leftovers']);
  });

  test('removes the leftovers even when the database could not be deleted', async () => {
    powerSync.clearForNewAccount.mockRejectedValue(new Error('locked'));
    await expect(clearLocalData()).rejects.toThrow('locked');
    expect(removeLeftovers).toHaveBeenCalledTimes(1);
  });
});
