import {
  AUTHENTICATOR_PATHS,
  NO_CONNECTION_MESSAGE,
  REMOVE_NOT_SUPPORTED_MESSAGE,
  SESSION_ENDED_MESSAGE,
  authenticatorErrorMessage,
  authenticatorHeaders,
  authenticatorUrl,
  removeAuthenticator,
} from '../authenticatorRequests';
import { DEMO_BLOCKED_MESSAGE } from '../demoBlocked';

const BASE = 'https://clinic.example.test/';

function fakeFetch(status: number, body: unknown, calls: { url: string; init: RequestInit }[] = []) {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (body === undefined) throw new Error('no body');
        return body;
      },
    } as Response;
  }) as unknown as typeof fetch;
}

const demoBody = { error: DEMO_BLOCKED_MESSAGE, demo: true, code: 'demo_blocked' };

describe('authenticator requests', () => {
  it('build the address under the server base and carry the session token', () => {
    expect(authenticatorUrl(BASE, AUTHENTICATOR_PATHS.setup)).toBe(
      'https://clinic.example.test/api/auth/totp/setup',
    );
    expect(authenticatorHeaders('phone-token')).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer phone-token',
    });
    expect(authenticatorHeaders(null)).toEqual({ 'Content-Type': 'application/json' });
  });

  it('every sheet path asks no email of the server', () => {
    for (const path of Object.values(AUTHENTICATOR_PATHS)) {
      expect(path).not.toContain('email');
    }
  });
});

describe('authenticatorErrorMessage', () => {
  it("shows the demo's note as it is", () => {
    expect(authenticatorErrorMessage(403, demoBody, 'Failed')).toBe(DEMO_BLOCKED_MESSAGE);
  });

  it("shows the server's reason, else a signed-out note, else the fallback", () => {
    expect(authenticatorErrorMessage(403, { error: 'Only your own account' }, 'Failed')).toBe(
      'Only your own account',
    );
    expect(authenticatorErrorMessage(401, null, 'Failed')).toBe(SESSION_ENDED_MESSAGE);
    expect(authenticatorErrorMessage(500, 'oops', 'Failed')).toBe('Failed');
  });
});

describe('removeAuthenticator', () => {
  it('sends DELETE with the code and the session token', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const result = await removeAuthenticator(BASE, 'phone-token', { code: '123456' }, {
      fetchImpl: fakeFetch(200, { removed: true }, calls),
    });
    expect(result).toEqual({ ok: true });
    expect(calls[0].url).toBe('https://clinic.example.test/api/auth/totp');
    expect(calls[0].init.method).toBe('DELETE');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer phone-token');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ code: '123456' });
  });

  it('or with the password', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    await removeAuthenticator(BASE, 't', { password: 'harbor-lamp-7' }, {
      fetchImpl: fakeFetch(200, { removed: true }, calls),
    });
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ password: 'harbor-lamp-7' });
  });

  it("a refusal keeps the authenticator and shows the server's reason", async () => {
    const result = await removeAuthenticator(BASE, 't', { code: '000000' }, {
      fetchImpl: fakeFetch(400, { error: 'That code is not right.' }),
    });
    expect(result).toEqual({ ok: false, message: 'That code is not right.' });
  });

  it('the demo refuses with its own note', async () => {
    const result = await removeAuthenticator(BASE, 't', { code: '123456' }, {
      fetchImpl: fakeFetch(403, demoBody),
    });
    expect(result).toEqual({ ok: false, message: DEMO_BLOCKED_MESSAGE });
  });

  it('an older server without the route says so', async () => {
    const result = await removeAuthenticator(BASE, 't', { code: '123456' }, {
      fetchImpl: fakeFetch(405, undefined),
    });
    expect(result).toEqual({ ok: false, message: REMOVE_NOT_SUPPORTED_MESSAGE });
    // A 404 that carries the server's reason is shown as it is
    const none = await removeAuthenticator(BASE, 't', { code: '123456' }, {
      fetchImpl: fakeFetch(404, { error: 'No authenticator app is set up for this account.' }),
    });
    expect(none).toEqual({ ok: false, message: 'No authenticator app is set up for this account.' });
  });

  it('no connection and ended sessions', async () => {
    const offline = (async () => {
      throw new Error('Network request failed');
    }) as unknown as typeof fetch;
    expect(await removeAuthenticator(BASE, 't', { code: '1' }, { fetchImpl: offline })).toEqual({
      ok: false,
      message: NO_CONNECTION_MESSAGE,
    });
    expect(
      await removeAuthenticator(BASE, 't', { code: '1' }, { fetchImpl: fakeFetch(401, { error: 'Sign in first' }) }),
    ).toEqual({ ok: false, message: 'Sign in first' });
  });

  it('a success answer without `removed` is not taken as removed', async () => {
    const result = await removeAuthenticator(BASE, 't', { code: '123456' }, {
      fetchImpl: fakeFetch(200, { ok: true }),
    });
    expect(result.ok).toBe(false);
  });
});
