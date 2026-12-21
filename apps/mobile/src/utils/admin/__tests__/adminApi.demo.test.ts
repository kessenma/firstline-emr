// adminApi and the demo's "not allowed" answer (demo contract, section 3).

jest.mock('../../../config', () => ({
  getApiUrl: (endpoint: string) => `https://demo.example.org/api${endpoint}`,
}));

jest.mock('../../../utils/storage', () => ({
  storageUtils: {
    getToken: jest.fn(() => 'auth-token-1'),
    clearAuth: jest.fn(),
  },
}));

import { demoBlockedBody } from '@firstline/shared/demo';
import { adminApi } from '../adminApi';
import { DemoBlockedError } from '../../demoBlocked';
import { storageUtils } from '../../../utils/storage';

function answer(status: number, text: string) {
  (globalThis as any).fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: 'Forbidden',
    text: async () => text,
    json: async () => JSON.parse(text),
  });
}

describe('adminApi on a demo server', () => {
  beforeEach(() => jest.clearAllMocks());

  it("throws the demo's plain text instead of the raw body", async () => {
    answer(403, JSON.stringify(demoBlockedBody()));

    const error = await adminApi.addAdmin({ userId: 'user-1' } as any).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(DemoBlockedError);
    expect((error as Error).message).toBe('Not available in the demo');
  });

  it('never signs out or clears the sign-in on it', async () => {
    answer(403, JSON.stringify(demoBlockedBody()));

    await expect(adminApi.sendPasswordResetEmail({ userId: 'user-1' } as any)).rejects.toThrow(
      'Not available in the demo',
    );

    expect(storageUtils.clearAuth).not.toHaveBeenCalled();
  });

  it("treats an ordinary 403 as an error with the server's sentence", async () => {
    answer(403, '{"error":"Admins only"}');

    const error = await adminApi.getExistingUsers().catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(DemoBlockedError);
    // The server's sentence, not the raw JSON body (edge audit Phase 4).
    expect((error as Error).message).toBe('Admins only');
    expect(storageUtils.clearAuth).not.toHaveBeenCalled();
  });
});
