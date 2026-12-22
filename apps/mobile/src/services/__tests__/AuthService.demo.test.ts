// Entering the demo: POST /api/demo/session (docs/features/demo-mode-contract.md, section 2).

jest.mock('../../utils/storage', () => ({
  storageUtils: { setUser: jest.fn(), clearAuth: jest.fn() },
}));

jest.mock('../TokenStorage', () => ({
  TokenStorage: {
    setAuthToken: jest.fn(),
    setPowerSyncToken: jest.fn(),
    clearPowerSyncToken: jest.fn(),
    setUser: jest.fn(),
    clearAll: jest.fn(),
  },
}));

jest.mock('../PushNotificationService', () => ({
  pushNotificationService: { reset: jest.fn() },
}));

// The visitor id the phone keeps per demo server (docs/features/demo-per-visitor.md).
jest.mock('../demoVisitor', () => {
  const kept: Record<string, string> = {};
  return {
    __kept: kept,
    demoVisitorId: jest.fn((base: string) => kept[base] ?? null),
    keepDemoVisitorId: jest.fn((base: string, value: unknown) => {
      if (typeof value === 'string') kept[base] = value;
    }),
  };
});

import { AuthService } from '../AuthService';
import { TokenStorage } from '../TokenStorage';
import { storageUtils } from '../../utils/storage';
import { DEMO_UNAVAILABLE_MESSAGE } from '../../utils/demoBlocked';
import { CLINICIAN } from '@firstline/shared/user';

const BASE = 'https://demo.example.org';

const user = {
  id: 'user-1',
  email: 'demo.admin@example.org',
  firstName: 'Demo',
  lastName: 'Admin',
  accountType: CLINICIAN,
  isAdmin: true,
  authorized: true,
};

// The success body of /api/auth/mobile-login, which the demo route answers with too.
const signedIn = {
  success: true,
  authToken: 'auth-token-1',
  powerSyncToken: 'sync-token-1',
  token: 'auth-token-1',
  user,
};

function answer(status: number, json: unknown) {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (json === undefined) throw new Error('not JSON');
      return json;
    },
  });
  (globalThis as any).fetch = fetchMock;
  return fetchMock;
}

const stored = () => ({
  auth: (TokenStorage.setAuthToken as jest.Mock).mock.calls,
  sync: (TokenStorage.setPowerSyncToken as jest.Mock).mock.calls,
  user: (TokenStorage.setUser as jest.Mock).mock.calls,
  legacy: (storageUtils.setUser as jest.Mock).mock.calls,
});

describe('AuthService.demoSession', () => {
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    service = new AuthService(BASE);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('posts to the demo route without credentials and returns the person', async () => {
    const fetchMock = answer(200, signedIn);

    const result = await service.demoSession();

    expect(result).toEqual({ success: true, user });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/api/demo/session`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({});
    expect(init.headers.Authorization).toBeUndefined();
    expect(service.getCurrentUser()).toEqual(user);
  });

  it('sends the visitor id kept for this server, and keeps the one the server answers with', async () => {
    const kept = jest.requireMock('../demoVisitor').__kept as Record<string, string>;
    for (const k of Object.keys(kept)) delete kept[k];

    // First entry: no id yet; the server makes one.
    let fetchMock = answer(200, { ...signedIn, visitor: 'v'.repeat(22) });
    await service.demoSession();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({});
    expect(kept[BASE]).toBe('v'.repeat(22));

    // Next entry: the same id goes along, with the role.
    fetchMock = answer(200, { ...signedIn, visitor: 'v'.repeat(22) });
    await service.demoSession('doctor');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      role: 'doctor',
      visitor: 'v'.repeat(22),
    });

    // A refused entry keeps nothing new.
    answer(503, { error: 'The demo is busy. Try again in a few minutes.', visitor: 'w'.repeat(22) });
    await service.demoSession();
    expect(kept[BASE]).toBe('v'.repeat(22));
    for (const k of Object.keys(kept)) delete kept[k];
  });

  it('sends the role when one is asked for', async () => {
    const fetchMock = answer(200, signedIn);
    await service.demoSession('admin');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ role: 'admin' });
  });

  it('keeps the answer exactly as a password sign-in does', async () => {
    answer(200, signedIn);
    await service.login({ email: user.email, password: 'not-a-real-password' });
    const afterPassword = stored();

    jest.clearAllMocks();
    answer(200, signedIn);
    await service.demoSession();

    expect(stored()).toEqual(afterPassword);
    expect(stored().auth).toEqual([['auth-token-1']]);
    expect(stored().sync).toEqual([['sync-token-1']]);
  });

  it('says the demo is unavailable when the server is not a demo (404)', async () => {
    answer(404, undefined);

    const result = await service.demoSession();

    expect(result).toEqual({ success: false, reason: 'not_demo', error: DEMO_UNAVAILABLE_MESSAGE });
    expect(stored().auth).toEqual([]);
    expect(stored().user).toEqual([]);
  });

  it("shows the server's text when there were too many tries (429)", async () => {
    answer(429, { error: 'Too many tries. Wait a minute.' });
    expect(await service.demoSession()).toEqual({
      success: false,
      reason: 'rate_limited',
      error: 'Too many tries. Wait a minute.',
    });

    answer(429, undefined);
    const withoutBody = await service.demoSession();
    expect(withoutBody.reason).toBe('rate_limited');
    expect(withoutBody.error).toBe('Too many tries. Wait a minute.');
    expect(stored().auth).toEqual([]);
  });

  it('gives a plain message when the network fails', async () => {
    (globalThis as any).fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));

    const result = await service.demoSession();

    expect(result.success).toBe(false);
    expect(result.reason).toBe('network');
    expect(result.error).toBe("Couldn't reach the demo. Check your connection and try again.");
    expect(stored().auth).toEqual([]);
  });

  it('gives up after 20 seconds', async () => {
    jest.useFakeTimers();
    (globalThis as any).fetch = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const aborted = new Error('Aborted');
            aborted.name = 'AbortError';
            reject(aborted);
          });
        }),
    );

    const pending = service.demoSession();
    jest.advanceTimersByTime(19_999);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    jest.advanceTimersByTime(1);
    expect((await pending).reason).toBe('network');
  });

  it('shows why a role was refused (400), and nothing technical for a server error', async () => {
    answer(400, { error: 'That role is not offered in this demo.' });
    expect(await service.demoSession('triage')).toEqual({
      success: false,
      reason: 'refused',
      error: 'That role is not offered in this demo.',
    });

    answer(500, { error: 'relation "demo_state" does not exist' });
    expect(await service.demoSession()).toEqual({
      success: false,
      reason: 'refused',
      error: DEMO_UNAVAILABLE_MESSAGE,
    });
  });

  it('does not sign in on an answer that is not a full sign-in', async () => {
    answer(200, { success: false, requires2FA: true, loginToken: 'login-token-1' });
    expect((await service.demoSession()).reason).toBe('refused');

    answer(200, { success: true, user });
    expect((await service.demoSession()).reason).toBe('refused');

    answer(200, undefined);
    expect((await service.demoSession()).reason).toBe('refused');
    expect(stored().user).toEqual([]);
  });
});
