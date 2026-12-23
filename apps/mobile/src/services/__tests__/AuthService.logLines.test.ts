// What signing in writes to the log: which step happened and how it ended, never the answer
// the server sent, the tokens in it, the address or password typed, or the server's sentence
// for a refusal (the rule: src/utils/logSafe.ts).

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
jest.mock('../demoVisitor', () => ({
  demoVisitorId: jest.fn(() => null),
  keepDemoVisitorId: jest.fn(),
}));

import { inspect } from 'util';
import { CLINICIAN } from '@firstline/shared/user';
import { AuthService } from '../AuthService';

const BASE = 'https://clinic.example.org';
const EMAIL = 'sara@example.org';
const PASSWORD = 'made-up-password';
const AUTH_TOKEN = 'made-up-session-token';
const SYNC_TOKEN = 'made-up-sync-token';
const LOGIN_TOKEN = 'made-up-second-step-token';
const REFUSAL = 'The account of Sara Example is locked';

const user = { id: 'user-id-ending-7f3a', email: EMAIL, accountType: CLINICIAN as string, authorized: true };
const signedIn = { success: true, authToken: AUTH_TOKEN, powerSyncToken: SYNC_TOKEN, token: AUTH_TOKEN, user };

function answerWith(status: number, json: unknown) {
  (globalThis as { fetch: unknown }).fetch = jest.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => json,
  }));
}

describe('what signing in writes to the log', () => {
  const realFetch = globalThis.fetch;
  let service: AuthService;
  let written: unknown[][];

  /** Everything handed to console during the test, as the device log would show it. */
  const log = () => inspect(written, { depth: 10, breakLength: Infinity });

  beforeEach(() => {
    jest.clearAllMocks();
    written = [];
    for (const level of ['log', 'info', 'debug', 'warn', 'error'] as const) {
      jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        written.push(args);
      });
    }
    service = new AuthService(BASE);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    (globalThis as { fetch: unknown }).fetch = realFetch;
  });

  const expectNoContent = () => {
    const text = log();
    for (const secret of [EMAIL, PASSWORD, AUTH_TOKEN, SYNC_TOKEN, LOGIN_TOKEN, REFUSAL, 'Sara']) {
      expect(text).not.toContain(secret);
    }
  };

  it('a password sign-in: the step and the end of the user id, no token and no address', async () => {
    answerWith(200, signedIn);
    const result = await service.login({ email: EMAIL, password: PASSWORD });
    expect(result.success).toBe(true);
    expect(written.length).toBeGreaterThan(0);
    expectNoContent();
    expect(log()).toContain('…7f3a');
    expect(log()).not.toContain(user.id);
  });

  it('a sign-in that asks for the second step: not the token for that step', async () => {
    answerWith(200, { success: false, requires2FA: true, loginToken: LOGIN_TOKEN, methods: ['totp'] });
    const result = await service.login({ email: EMAIL, password: PASSWORD });
    expect(result.requires2FA).toBe(true);
    expect(result.loginToken).toBe(LOGIN_TOKEN);
    expectNoContent();
    expect(log()).toContain('second step asked');
  });

  it("a refused sign-in: the status, not the server's sentence, which the caller still gets", async () => {
    answerWith(403, { error: REFUSAL });
    const result = await service.login({ email: EMAIL, password: PASSWORD });
    expect(result).toEqual({ success: false, error: REFUSAL });
    expectNoContent();
    expect(log()).toContain('status 403');
  });

  it('a sign-in refused inside a 200 answer: the same', async () => {
    answerWith(200, { success: false, error: REFUSAL });
    const result = await service.login({ email: EMAIL, password: PASSWORD });
    expect(result).toEqual({ success: false, error: REFUSAL });
    expectNoContent();
  });

  it('a passkey sign-in, accepted and refused', async () => {
    answerWith(200, signedIn);
    expect((await service.loginWithPasskeyToken('made-up-passkey-token', EMAIL)).success).toBe(true);
    answerWith(401, { error: REFUSAL });
    expect(await service.loginWithPasskeyToken('made-up-passkey-token', EMAIL)).toEqual({ success: false, error: REFUSAL });
    expectNoContent();
    expect(log()).not.toContain('made-up-passkey-token');
  });

  it('a connection that fails still says why', async () => {
    (globalThis as { fetch: unknown }).fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    const result = await service.login({ email: EMAIL, password: PASSWORD });
    expect(result.success).toBe(false);
    expectNoContent();
    expect(log()).toContain('Network request failed');
  });
});
