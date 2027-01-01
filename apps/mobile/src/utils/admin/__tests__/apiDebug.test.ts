// apps/mobile/src/utils/admin/__tests__/apiDebug.test.ts
// The admin dashboard's ping (checkAdminApiHealth): admin routes answer 401 for a missing or
// ended session and 403 for someone signed in who isn't an admin. A 401 asks AuthContext to
// check the session (it signs out only if the server says it is over); a 5xx is a server
// problem, never "healthy".
import { checkAdminApiHealth, readAdminHealthAnswer } from '../apiDebug';
import { sessionEvents } from '../../../services/sessionEvents';

jest.mock('../../../utils/storage', () => ({
  getStoredToken: jest.fn(async () => 'test-token'),
}));

const JSON_TYPE = 'application/json';

function answer(status: number, body: unknown, contentType = JSON_TYPE) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null) },
    text: async () => text,
  });
}

describe('readAdminHealthAnswer', () => {
  it('a 200 with JSON is healthy', () => {
    expect(readAdminHealthAnswer(200, JSON_TYPE, '')).toEqual({ isAccessible: true, hasAuth: true });
  });

  it('a 5xx with a JSON body is not healthy', () => {
    for (const status of [500, 502, 503]) {
      const health = readAdminHealthAnswer(status, JSON_TYPE, '{"message":"Failed to fetch admins"}');
      expect(health.isAccessible).toBe(false);
      expect(health.error).toContain(String(status));
    }
  });

  it('401 is an ended session; 403 is a signed-in person who is not an admin', () => {
    expect(readAdminHealthAnswer(401, JSON_TYPE, '{}')).toMatchObject({ hasAuth: false, sessionEnded: true });
    const refused = readAdminHealthAnswer(403, JSON_TYPE, '{"error":"Only an admin can do this."}');
    expect(refused.hasAuth).toBe(false);
    expect(refused.sessionEnded).toBeUndefined();
  });

  it("a demo's 403 says nothing about the sign-in", () => {
    const body = JSON.stringify({ error: 'Not available in the demo', demo: true, code: 'demo_blocked' });
    expect(readAdminHealthAnswer(403, JSON_TYPE, body)).toEqual({ isAccessible: true, hasAuth: true });
  });

  it('an HTML page is not the API', () => {
    expect(readAdminHealthAnswer(200, 'text/html', '').isAccessible).toBe(false);
  });
});

describe('checkAdminApiHealth', () => {
  let unauthorized = 0;
  let stop: () => void = () => {};
  beforeEach(() => {
    unauthorized = 0;
    stop = sessionEvents.onUnauthorized(() => unauthorized++);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    stop();
    jest.restoreAllMocks();
  });

  it('asks AuthContext to check the session on a 401, once', async () => {
    (globalThis as any).fetch = answer(401, { error: 'Your session has ended. Sign in again.' });
    const health = await checkAdminApiHealth();
    expect(health.sessionEnded).toBe(true);
    expect(unauthorized).toBe(1);
  });

  it('leaves the session alone on a 403 and on a 500', async () => {
    (globalThis as any).fetch = answer(403, { error: 'Only an admin can do this.' });
    await checkAdminApiHealth();
    (globalThis as any).fetch = answer(500, { message: 'Failed to fetch admins' });
    const health = await checkAdminApiHealth();
    expect(health.isAccessible).toBe(false);
    expect(unauthorized).toBe(0);
  });
});
