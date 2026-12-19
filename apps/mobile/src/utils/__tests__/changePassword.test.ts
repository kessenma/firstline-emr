import { requestPasswordChange } from '../changePassword';

const API = 'https://clinic.example.test/api';
const INPUT = { currentPassword: 'old-garden-4', newPassword: 'harbor-lamp-7' };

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

describe('requestPasswordChange', () => {
  it('sends the two passwords with the session token and returns the new token', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const result = await requestPasswordChange(API, 'phone-token', INPUT, {
      fetchImpl: fakeFetch(200, { ok: true, message: 'Password changed.', authToken: 'a.b.c' }, calls),
    });
    expect(result).toEqual({ ok: true, message: 'Password changed.', authToken: 'a.b.c' });
    expect(calls[0].url).toBe('https://clinic.example.test/api/user/change-password');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer phone-token');
    expect(JSON.parse(String(calls[0].init.body))).toEqual(INPUT);
  });

  it("shows the server's reason for a refusal", async () => {
    const result = await requestPasswordChange(API, 't', INPUT, {
      fetchImpl: fakeFetch(400, { ok: false, message: 'Your current password is not right' }),
    });
    expect(result).toEqual({ ok: false, message: 'Your current password is not right' });
  });

  it('too many wrong tries: the wait message', async () => {
    const result = await requestPasswordChange(API, 't', INPUT, {
      fetchImpl: fakeFetch(429, { ok: false, message: 'Too many wrong passwords. Wait 15 minutes, then try again.' }),
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Wait 15 minutes');
  });

  it('an older server without the route points to Forgot Password', async () => {
    const result = await requestPasswordChange(API, 't', INPUT, { fetchImpl: fakeFetch(404, undefined) });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Forgot Password');
  });

  it('an ended session asks to sign in again', async () => {
    const result = await requestPasswordChange(API, 't', INPUT, { fetchImpl: fakeFetch(401, { ok: false }) });
    expect(result.message).toContain('Sign in again');
  });

  it('no connection', async () => {
    const failing = (async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const result = await requestPasswordChange(API, 't', INPUT, { fetchImpl: failing });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('No connection');
  });

  it('a success without a token still succeeds (the phone signs in again later)', async () => {
    const result = await requestPasswordChange(API, 't', INPUT, {
      fetchImpl: fakeFetch(200, { ok: true, message: 'Password changed.' }),
    });
    expect(result).toEqual({ ok: true, message: 'Password changed.', authToken: undefined });
  });
});
