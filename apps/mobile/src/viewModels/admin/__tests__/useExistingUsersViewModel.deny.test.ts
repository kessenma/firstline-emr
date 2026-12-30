// useExistingUsersViewModel: "Move to Denied" on an approved account calls
// POST /api/admin/POST/deny-existing-users with { userIds }, as the web's Existing users does
// (ExistingDoctorsTriageEvacViewModel). It called deny-users, the route for pending sign-ups.
import { act, renderHook } from '@testing-library/react-native';

jest.mock('../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: () => ({ data: [], error: null, isLoading: false, refetch: jest.fn() }),
}));
const mockDenyExisting = jest.fn(async (_req: unknown) => ({ message: 'ok' }));
const mockDenyUsers = jest.fn(async (_req: unknown) => ({ message: 'ok' }));
jest.mock('../../../utils/admin/adminApi', () => ({
  adminApi: {
    denyExistingUsers: (req: unknown) => mockDenyExisting(req),
    denyUsers: (req: unknown) => mockDenyUsers(req),
  },
}));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getUser: () => null } }));

import { useExistingUsersViewModel } from '../useExistingUsersViewModel';

describe('useExistingUsersViewModel moveUserToDenied', () => {
  it('calls deny-existing-users with the one id', async () => {
    const { result } = renderHook(() => useExistingUsersViewModel());
    await act(async () => {
      await result.current.moveUserToDenied('u-1');
    });
    expect(mockDenyExisting).toHaveBeenCalledWith({ userIds: ['u-1'] });
    expect(mockDenyUsers).not.toHaveBeenCalled();
  });

  it("passes the server's refusal on", async () => {
    mockDenyExisting.mockRejectedValueOnce(new Error('Not available in the demo'));
    const { result } = renderHook(() => useExistingUsersViewModel());
    await expect(result.current.moveUserToDenied('u-2')).rejects.toThrow('Not available in the demo');
  });
});
