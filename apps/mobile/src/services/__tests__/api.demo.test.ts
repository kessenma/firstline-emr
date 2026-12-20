// apiClient and the demo's "not allowed" answer (docs/features/demo-mode-contract.md,
// section 3): show the server's text, never sign out or clear anything.

jest.mock('../sessionEvents', () => ({
  sessionEvents: { emitUnauthorized: jest.fn() },
}));

jest.mock('../../utils/storage', () => ({
  storageUtils: { clearAuth: jest.fn() },
}));

jest.mock('../TokenStorage', () => ({
  TokenStorage: {
    getAuthToken: jest.fn(() => 'auth-token-1'),
    clearAll: jest.fn(),
  },
}));

import { demoBlockedBody } from '@firstline/shared/demo';
import { apiClient } from '../api';
import { TokenStorage } from '../TokenStorage';
import { sessionEvents } from '../sessionEvents';

function answer(status: number, json: unknown) {
  (globalThis as any).fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 403 ? 'Forbidden' : 'Unauthorized',
    json: async () => json,
  });
}

describe('apiClient on a demo server', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    apiClient.setBaseUrl('https://demo.example.org');
  });

  afterEach(() => jest.restoreAllMocks());

  it("returns the demo's text and keeps the person signed in", async () => {
    answer(403, demoBlockedBody());

    const result = await apiClient.post('/api/admin/POST/create-user', { email: 'new@example.org' });

    expect(result).toEqual({ error: 'Not available in the demo', status: 403, demoBlocked: true });
    expect(sessionEvents.emitUnauthorized).not.toHaveBeenCalled();
    expect(TokenStorage.clearAll).not.toHaveBeenCalled();
  });

  it('does not sign out on an ordinary 403 either, and does not call it a demo block', async () => {
    answer(403, { error: 'Admins only' });

    const result = await apiClient.get('/api/admin/GET/existing-admins');

    expect(result).toEqual({ error: 'Admins only', status: 403 });
    expect(sessionEvents.emitUnauthorized).not.toHaveBeenCalled();
  });

  it('asks for a session check on a 401 (never clears storage itself)', async () => {
    answer(401, { error: 'Token expired' });

    const result = await apiClient.get('/api/user/profile');

    expect(result).toEqual({ error: 'Token expired', status: 401 });
    expect(sessionEvents.emitUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('does not treat the demo body with another status as a demo block', async () => {
    answer(401, demoBlockedBody());

    const result = await apiClient.get('/api/user/profile');

    expect(result.demoBlocked).toBeUndefined();
    expect(sessionEvents.emitUnauthorized).toHaveBeenCalledTimes(1);
  });
});
