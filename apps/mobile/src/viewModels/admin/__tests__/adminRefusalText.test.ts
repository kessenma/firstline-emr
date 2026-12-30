// Admin sends and saves on the phone show the route's own sentence when it refuses, not only
// the status code ("Failed to send notification: 400"): admin notices, the password reset
// section and the missions section.
import { act, renderHook } from '@testing-library/react-native';

jest.mock('../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: () => ({ data: [], error: null, loading: false, isRefetching: false, refetch: jest.fn() }),
}));
jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 't', getUser: () => ({ id: 'u1' }) },
}));
jest.mock('../../../config', () => ({
  getBaseUrl: () => 'https://clinic.example.test',
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
}));
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));
jest.mock('../../../utils/admin/adminApi', () => ({
  adminApi: { getTwoFactorResetRequests: jest.fn(async () => ({ policy: 'any_admin', requests: [] })) },
}));

import { useNotificationsViewModel } from '../useNotificationsViewModel';
import { usePasswordResetViewModel } from '../usePasswordResetViewModel';
import { thrownText } from '../../../utils/apiFailure';

function refuse(status: number, body: unknown) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  (globalThis as any).fetch = jest.fn().mockResolvedValue({
    ok: false,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  });
}

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('admin notice send', () => {
  it("a refused send throws the route's sentence", async () => {
    refuse(400, { error: 'No users found for the selected roles.', reason: 'no_recipients' });
    const { result } = renderHook(() => useNotificationsViewModel());
    act(() => {
      result.current.setMessage('Clinic closed Friday');
      result.current.setNotifyTriage(true);
    });
    let thrown: unknown;
    await act(async () => {
      await result.current.sendNotification().catch((e: unknown) => {
        thrown = e;
      });
    });
    expect(thrownText(thrown, 'Failed to send notification.')).toBe('No users found for the selected roles.');
  });

  it("an image the proxy refuses with an HTML page keeps a plain sentence", async () => {
    refuse(413, '<html><body>Request Entity Too Large</body></html>');
    const { result } = renderHook(() => useNotificationsViewModel());
    await act(async () => {
      await result.current.uploadImage({ uri: 'file:///a.jpg', name: 'a.jpg', type: 'image/jpeg' });
    });
    expect(result.current.error?.message).toBe('Failed to upload image (413)');
  });
});

describe('password reset section', () => {
  it("a search nobody matches says the route's sentence", async () => {
    refuse(404, { error: 'No account has this email address' });
    const { result } = renderHook(() => usePasswordResetViewModel());
    act(() => result.current.setSearchQuery('amira'));
    await act(async () => {
      await result.current.searchUser();
    });
    expect(result.current.error?.message).toBe('No account has this email address');
  });
});

describe('thrownText', () => {
  it('is the error message, or the fallback', () => {
    expect(thrownText(new Error('Name and country are required'), 'Failed')).toBe('Name and country are required');
    expect(thrownText(new Error('  '), 'Failed')).toBe('Failed');
    expect(thrownText('nope', 'Failed')).toBe('Failed');
  });
});
