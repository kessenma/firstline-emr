// apps/mobile/src/utils/admin/__tests__/adminApi.test.ts
import { adminApi } from '../adminApi';
import { sessionEvents } from '../../../services/sessionEvents';

jest.mock('../../../utils/storage', () => ({
  storageUtils: {
    getToken: jest.fn(() => 'test-token'),
  },
}));

function answer(status: number, body: unknown) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    json: async () => JSON.parse(text),
    text: async () => text,
  });
}

const lastCall = () => (globalThis.fetch as jest.Mock).mock.calls[0];

describe('adminApi', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('adds Authorization header when token is present', async () => {
    (globalThis as any).fetch = answer(200, { admins: [] });

    const result = await adminApi.getExistingAdmins();
    expect(result.admins).toEqual([]);
    const headers = lastCall()[1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-token');
  });

  it('builds query params for a list read', async () => {
    (globalThis as any).fetch = answer(200, { users: [] });

    await adminApi.searchUsersByEmail('john@example.com');
    expect(lastCall()[0]).toContain('/api/admin/GET/search-users?email=john%40example.com');
  });

  it("throws the server's sentence on a refusal", async () => {
    (globalThis as any).fetch = answer(403, { message: 'Unauthorized access' });
    await expect(adminApi.getExistingAdmins()).rejects.toThrow('Unauthorized access');
  });

  // Admin routes answer 401 for a missing or ended session, 403 for a signed-in non-admin.
  it('asks AuthContext to check the session on a 401, and not on a 403', async () => {
    let asked = 0;
    const stop = sessionEvents.onUnauthorized(() => asked++);
    try {
      (globalThis as any).fetch = answer(401, { error: 'Your session has ended. Sign in again.' });
      await expect(adminApi.getExistingAdmins()).rejects.toThrow('Your session has ended. Sign in again.');
      expect(asked).toBe(1);
      (globalThis as any).fetch = answer(403, { error: 'Only an admin can do this.' });
      await expect(adminApi.getExistingAdmins()).rejects.toThrow('Only an admin can do this.');
      expect(asked).toBe(1);
    } finally {
      stop();
    }
  });

  // Methods no screen called (admin API audit M-api-2) are gone; screens use their own calls.
  it('keeps no method that no screen calls', () => {
    for (const name of [
      'searchAdmins',
      'getDoctorSpecialtyBreakdown',
      'forgotPasswordUserSearch',
      'generateForgotPasswordLink',
      'sendUserEmail',
      'sendPasswordResetEmail',
    ]) {
      expect(`${name}: ${typeof (adminApi as any)[name]}`).toBe(`${name}: undefined`);
    }
  });

  it('never throws a raw HTML page', async () => {
    (globalThis as any).fetch = answer(404, '<!DOCTYPE html><html><body>404</body></html>');
    await expect(adminApi.getExistingAdmins()).rejects.toThrow('Request failed (404)');
  });

  it("throws the demo's own words for a demo refusal", async () => {
    (globalThis as any).fetch = answer(403, {
      error: 'Not available in the demo',
      demo: true,
      code: 'demo_blocked',
    });
    await expect(adminApi.getExistingAdmins()).rejects.toMatchObject({
      name: 'DemoBlockedError',
      message: 'Not available in the demo',
    });
  });

  it('saves an edited user with PATCH /api/user/{id}, changed fields only', async () => {
    (globalThis as any).fetch = answer(200, { id: 'u 1', firstName: 'Sarah' });

    await adminApi.updateUser('u 1', { firstName: 'Sarah' });
    const [url, init] = lastCall();
    expect(url).toMatch(/\/api\/user\/u%201$/);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ firstName: 'Sarah' });
    expect(init.headers.Authorization).toBe('Bearer test-token');
  });
});
