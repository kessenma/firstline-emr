// The data shape number at sign-in (utils/dataShape.ts; plan
// docs/features/specialties-and-demo-entry, "Old apps: a clean break"): what each sign-in
// request states, what happens when a server answers "too old", and that servers from before
// the number still let the phone in.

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
  demoVisitorId: jest.fn(() => 'v'.repeat(22)),
  keepDemoVisitorId: jest.fn(),
}));

import { APP_TOO_OLD_CODE, APP_TOO_OLD_MESSAGE, CLINICIAN, DATA_SHAPE } from '@firstline/shared/user';
import type { PublicOrgProfile } from '@firstline/shared/org';
import { AuthService } from '../AuthService';
import { TokenStorage } from '../TokenStorage';
import { appTooOld } from '../appTooOld';
import { parseOrgProfile } from '../../utils/orgProfile';

const BASE = 'https://clinic.example.org';
const VISITOR = 'v'.repeat(22);

const user = { id: 'user-1', email: 'sara@example.org', accountType: CLINICIAN as string, authorized: true };
const signedIn = { success: true, authToken: 'auth-token-1', powerSyncToken: 'sync-token-1', token: 'auth-token-1', user };
const tooOld = { error: APP_TOO_OLD_MESSAGE, code: APP_TOO_OLD_CODE };

const profile = (extra: Record<string, unknown> = {}) =>
  parseOrgProfile({ displayName: 'Example Clinic', demo: { roles: ['admin', 'doctor'], notice: 'Demo.' }, ...extra }) as PublicOrgProfile;

type Reply = { status: number; json?: unknown };
/** A server that answers each request from `decide`, and remembers what it was sent. */
function server(decide: (url: string, body: Record<string, unknown>, n: number) => Reply) {
  const fetchMock = jest.fn(async (url: string, init: { body: string }) => {
    const reply = decide(url, JSON.parse(init.body), fetchMock.mock.calls.length);
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      json: async () => {
        if (reply.json === undefined) throw new Error('not JSON');
        return reply.json;
      },
    };
  });
  (globalThis as { fetch: unknown }).fetch = fetchMock;
  return {
    fetchMock,
    sent: () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), body: JSON.parse(init.body) })),
  };
}

/** A demo from before the number: it answers 400 to any field it does not know. */
const demoFromBeforeTheNumber = (_url: string, body: Record<string, unknown>): Reply => {
  const unknown = Object.keys(body).filter((key) => key !== 'role' && key !== 'visitor');
  return unknown.length > 0
    ? { status: 400, json: { error: `Unknown field: ${unknown[0]}` } }
    : { status: 200, json: signedIn };
};

describe('the data shape number at sign-in', () => {
  let service: AuthService;
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    appTooOld.clear();
    service = new AuthService(BASE);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    (globalThis as { fetch: unknown }).fetch = realFetch;
  });

  describe('a password sign-in', () => {
    it("states this build's number, beside the fields it always sent", async () => {
      const { sent } = server(() => ({ status: 200, json: signedIn }));
      const result = await service.login({ email: ' Sara@Example.org ', password: 'made-up-password' });
      expect(result).toEqual({ success: true, user });
      expect(sent()).toEqual([
        {
          url: `${BASE}/api/auth/mobile-login`,
          body: { email: 'sara@example.org', password: 'made-up-password', dataShape: DATA_SHAPE },
        },
      ]);
      expect(appTooOld.getSnapshot()).toBeNull();
    });

    it('a 426: no session, no error text of its own, and the server is remembered as having said so', async () => {
      const { fetchMock } = server(() => ({ status: 426, json: tooOld }));
      const result = await service.login({ email: 'sara@example.org', password: 'made-up-password' });
      expect(result).toEqual({ success: false, appTooOld: true, error: APP_TOO_OLD_MESSAGE });
      expect(appTooOld.getSnapshot()).toBe(BASE);
      // One request: nothing is tried again.
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(TokenStorage.setAuthToken).not.toHaveBeenCalled();
      expect(TokenStorage.setUser).not.toHaveBeenCalled();
    });

    it('a 426 with a body that is not JSON is still "too old"', async () => {
      server(() => ({ status: 426 }));
      const result = await service.login({ email: 'sara@example.org', password: 'made-up-password' });
      expect(result.appTooOld).toBe(true);
      expect(appTooOld.getSnapshot()).toBe(BASE);
    });

    it('any other refusal is the error it was, and says nothing about the app', async () => {
      server(() => ({ status: 401, json: { error: 'Invalid email or password' } }));
      const result = await service.login({ email: 'sara@example.org', password: 'wrong' });
      expect(result).toEqual({ success: false, error: 'Invalid email or password' });
      expect(appTooOld.getSnapshot()).toBeNull();
    });

    it('a server from before the number reads the fields it knows: the sign-in succeeds', async () => {
      // Such a server takes email and password out of the body and ignores the rest.
      const { sent } = server((_url, body) =>
        typeof body.email === 'string' && typeof body.password === 'string'
          ? { status: 200, json: signedIn }
          : { status: 400, json: { error: 'Email and password (or passkey) are required' } },
      );
      const result = await service.login({ email: 'sara@example.org', password: 'made-up-password' });
      expect(result.success).toBe(true);
      expect(sent()[0].body.dataShape).toBe(DATA_SHAPE);
    });
  });

  describe('a passkey sign-in', () => {
    it('states the number in the same request', async () => {
      const { sent } = server(() => ({ status: 200, json: signedIn }));
      const result = await service.loginWithPasskeyToken('passkey-proof', 'Sara@Example.org');
      expect(result.success).toBe(true);
      expect(sent()).toEqual([
        {
          url: `${BASE}/api/auth/mobile-login`,
          body: { email: 'sara@example.org', passkeyToken: 'passkey-proof', dataShape: DATA_SHAPE },
        },
      ]);
    });

    it('a 426 is "too old", once', async () => {
      const { fetchMock } = server(() => ({ status: 426, json: tooOld }));
      const result = await service.loginWithPasskeyToken('passkey-proof', 'sara@example.org');
      expect(result).toEqual({ success: false, appTooOld: true, error: APP_TOO_OLD_MESSAGE });
      expect(appTooOld.getSnapshot()).toBe(BASE);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('the second step of a two-step sign-in', () => {
    it('states the number with the login token and the proof', async () => {
      const { sent } = server(() => ({ status: 200, json: signedIn }));
      const result = await service.verifyTwoFactor('login-token-1', { totpCode: '123456' });
      expect(result).toEqual({ status: 200, data: signedIn, appTooOld: false });
      expect(sent()).toEqual([
        {
          url: `${BASE}/api/auth/mobile-login/verify-2fa`,
          body: { loginToken: 'login-token-1', totpCode: '123456', dataShape: DATA_SHAPE },
        },
      ]);
      await service.verifyTwoFactor('login-token-1', { passkeyToken: 'proof' });
      expect(sent()[1].body).toEqual({ loginToken: 'login-token-1', passkeyToken: 'proof', dataShape: DATA_SHAPE });
    });

    it('a 426 is "too old": the caller is told and the server remembered', async () => {
      server(() => ({ status: 426, json: tooOld }));
      const result = await service.verifyTwoFactor('login-token-1', { totpCode: '123456' });
      expect(result.appTooOld).toBe(true);
      expect(result.status).toBe(426);
      expect(appTooOld.getSnapshot()).toBe(BASE);
    });

    it('a wrong code is the answer it was', async () => {
      server(() => ({ status: 401, json: { success: false, error: 'Invalid code' } }));
      const result = await service.verifyTwoFactor('login-token-1', { totpCode: '000000' });
      expect(result).toEqual({ status: 401, data: { success: false, error: 'Invalid code' }, appTooOld: false });
      expect(appTooOld.getSnapshot()).toBeNull();
    });
  });

  describe('the demo entry', () => {
    it("states the number when the server's profile carries one", async () => {
      const { sent } = server(() => ({ status: 200, json: signedIn }));
      const result = await service.demoSession('doctor', profile({ dataShape: 1 }));
      expect(result).toEqual({ success: true, user });
      expect(sent()).toEqual([
        { url: `${BASE}/api/demo/session`, body: { role: 'doctor', visitor: VISITOR, dataShape: DATA_SHAPE } },
      ]);
    });

    it('states nothing new to a server whose profile carries no number', async () => {
      const { sent } = server(() => ({ status: 200, json: signedIn }));
      await service.demoSession('doctor', profile());
      await service.demoSession(undefined, profile());
      await service.demoSession('doctor', null);
      await service.demoSession();
      expect(sent().map((s) => s.body)).toEqual([
        { role: 'doctor', visitor: VISITOR },
        { visitor: VISITOR },
        { role: 'doctor', visitor: VISITOR },
        { visitor: VISITOR },
      ]);
    });

    it('a demo from before the number, which refuses a field it does not know, is still entered', async () => {
      const { fetchMock } = server(demoFromBeforeTheNumber);
      const result = await service.demoSession('doctor', profile());
      expect(result).toEqual({ success: true, user });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(appTooOld.getSnapshot()).toBeNull();
      // What would have happened had the number gone along: the refusal this rule avoids.
      const refused = await service.demoSession('doctor', profile({ dataShape: 1 }));
      expect(refused.success).toBe(false);
      expect(refused.reason).toBe('refused');
    });

    it('"too old" to a request that stated no number: asked once more with the number', async () => {
      // A demo that knows the number, entered before its profile was read: no number counts
      // as 1 there. At 1 it lets the phone in on the first request; forced to 2 it refuses
      // the request without a number and the one with this build's number alike.
      const { sent, fetchMock } = server((_url, body) =>
        body.dataShape === undefined ? { status: 426, json: tooOld } : { status: 200, json: signedIn },
      );
      const result = await service.demoSession('doctor', null);
      expect(result).toEqual({ success: true, user });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sent().map((s) => s.body)).toEqual([
        { role: 'doctor', visitor: VISITOR },
        { role: 'doctor', visitor: VISITOR, dataShape: DATA_SHAPE },
      ]);
      expect(appTooOld.getSnapshot()).toBeNull();
    });

    it('a second "too old" stands: two requests, never a third', async () => {
      const { fetchMock } = server(() => ({ status: 426, json: tooOld }));
      const result = await service.demoSession('doctor', null);
      expect(result).toEqual({ success: false, reason: 'app_too_old', appTooOld: true, error: APP_TOO_OLD_MESSAGE });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(appTooOld.getSnapshot()).toBe(BASE);
      expect(TokenStorage.setAuthToken).not.toHaveBeenCalled();
    });

    it('"too old" to a request that stated the number stands at once: one request', async () => {
      const { fetchMock } = server(() => ({ status: 426, json: tooOld }));
      const result = await service.demoSession(undefined, profile({ dataShape: 2 }));
      expect(result.reason).toBe('app_too_old');
      expect(result.appTooOld).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(appTooOld.getSnapshot()).toBe(BASE);
    });

    it('the other answers are what they were', async () => {
      server(() => ({ status: 404, json: { error: 'Not found' } }));
      expect((await service.demoSession('doctor', profile({ dataShape: 1 }))).reason).toBe('not_demo');
      server(() => ({ status: 503, json: { error: 'The demo is busy. Try again in a few minutes.' } }));
      const busy = await service.demoSession('doctor', profile({ dataShape: 1 }));
      expect(busy).toMatchObject({ success: false, reason: 'refused' });
      expect(busy.error).not.toBe(APP_TOO_OLD_MESSAGE);
      expect(busy.appTooOld).toBeUndefined();
      expect(appTooOld.getSnapshot()).toBeNull();
    });
  });

  describe('which server said so', () => {
    it('is kept by its address, and forgotten when another server is chosen', async () => {
      server(() => ({ status: 426, json: tooOld }));
      await service.login({ email: 'sara@example.org', password: 'made-up-password' });
      expect(appTooOld.getSnapshot()).toBe(BASE);
      const heard = jest.fn();
      const stop = appTooOld.subscribe(heard);
      appTooOld.clear();
      expect(appTooOld.getSnapshot()).toBeNull();
      expect(heard).toHaveBeenCalledTimes(1);
      // Told the same thing twice: listeners hear it once.
      appTooOld.saidBy(`${BASE}/`);
      appTooOld.saidBy(BASE);
      expect(heard).toHaveBeenCalledTimes(2);
      stop();
      appTooOld.clear();
      expect(heard).toHaveBeenCalledTimes(2);
    });
  });
});
