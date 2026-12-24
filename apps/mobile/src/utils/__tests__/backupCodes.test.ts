import { demoBlockedBody } from '@firstline/shared/demo';
import {
  BACKUP_CODES_KEEP_SAFE,
  backupCodesStatusLabel,
  backupCodesText,
  fetchBackupCodesStatus,
  hasBackupCodeSet,
  makeBackupCodes,
  sessionJsonHeaders,
  totpSetupError,
} from '../backupCodes';

const API = 'https://clinic.example.test/api';

type Call = { url: string; init: RequestInit };

function fakeFetch(status: number, body: unknown, calls: Call[] = []) {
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

const offline = (async () => {
  throw new TypeError('Network request failed');
}) as unknown as typeof fetch;

describe('backup code labels', () => {
  it('counts what is left, or says there are none yet', () => {
    expect(backupCodesStatusLabel({ remaining: 7, createdAt: '2026-12-01T10:00:00Z' })).toBe('7 of 10 left');
    expect(backupCodesStatusLabel({ remaining: 0, createdAt: '2026-12-01T10:00:00Z' })).toBe('0 of 10 left');
    expect(backupCodesStatusLabel({ remaining: 0, createdAt: null })).toBe('No backup codes yet');
    expect(backupCodesStatusLabel(null)).toBe('No backup codes yet');
  });

  it('knows when a new set replaces an old one', () => {
    expect(hasBackupCodeSet({ remaining: 3, createdAt: '2026-12-01T10:00:00Z' })).toBe(true);
    expect(hasBackupCodeSet({ remaining: 0, createdAt: '2026-12-01T10:00:00Z' })).toBe(true);
    expect(hasBackupCodeSet({ remaining: 0, createdAt: null })).toBe(false);
    expect(hasBackupCodeSet(null)).toBe(false);
  });

  it('copies one formatted code per line under a short heading', () => {
    const text = backupCodesText(['ABCDEFGHJK', 'KMNPQ-RSTUV'], 'ana@example.org');
    expect(text.split('\n')).toEqual([
      `Backup codes for ana@example.org. ${BACKUP_CODES_KEEP_SAFE}`,
      '',
      'ABCDE-FGHJK',
      'KMNPQ-RSTUV',
    ]);
  });
});

describe('sessionJsonHeaders', () => {
  it('adds the session only when there is one', () => {
    expect(sessionJsonHeaders('t1')).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer t1' });
    expect(sessionJsonHeaders(null)).toEqual({ 'Content-Type': 'application/json' });
  });
});

describe('fetchBackupCodesStatus', () => {
  it('reads what is left with the session token', async () => {
    const calls: Call[] = [];
    const result = await fetchBackupCodesStatus(API, 'phone-token', {
      fetchImpl: fakeFetch(200, { remaining: 4, createdAt: '2026-12-01T10:00:00Z' }, calls),
    });
    expect(result).toEqual({
      ok: true,
      status: { remaining: 4, createdAt: '2026-12-01T10:00:00Z', setUpAgain: null },
    });
    expect(calls[0].url).toBe('https://clinic.example.test/api/user/recovery-codes');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer phone-token');
  });

  it('reads until when to set up the authenticator again (D10)', async () => {
    const setUpAgain = { setUpBy: '2026-12-19T10:00:00.000Z', overdue: false };
    const result = await fetchBackupCodesStatus(API, 't', {
      fetchImpl: fakeFetch(200, { remaining: 9, createdAt: '2026-12-01T10:00:00Z', setUpAgain }),
    });
    expect(result.ok && result.status.setUpAgain).toEqual(setUpAgain);
  });

  it('says so plainly when offline, signed out, or on an older server', async () => {
    expect(await fetchBackupCodesStatus(API, 't', { fetchImpl: offline })).toEqual({
      ok: false,
      message: 'No connection to the server. Try again when you are online.',
    });
    expect((await fetchBackupCodesStatus(API, 't', { fetchImpl: fakeFetch(401, { error: 'Sign in first' }) })).ok).toBe(false);
    expect(await fetchBackupCodesStatus(API, 't', { fetchImpl: fakeFetch(404, undefined) })).toEqual({
      ok: false,
      message: "This server can't make backup codes yet.",
    });
  });

  it('refuses an answer it does not understand', async () => {
    const result = await fetchBackupCodesStatus(API, 't', { fetchImpl: fakeFetch(200, { left: 3 }) });
    expect(result.ok).toBe(false);
  });
});

describe('makeBackupCodes', () => {
  const codes = ['ABCDE-FGHJK', 'KMNPQRSTUV'];

  it('sends the password and returns the formatted codes', async () => {
    const calls: Call[] = [];
    const result = await makeBackupCodes(API, 'phone-token', 'harbor-lamp-7', {
      fetchImpl: fakeFetch(200, { codes, createdAt: '2026-12-01T10:00:00Z' }, calls),
    });
    expect(result).toEqual({
      ok: true,
      codes: ['ABCDE-FGHJK', 'KMNPQ-RSTUV'],
      createdAt: '2026-12-01T10:00:00Z',
    });
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ password: 'harbor-lamp-7' });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer phone-token');
  });

  it("shows the server's reason for a wrong password or too many tries", async () => {
    expect(
      await makeBackupCodes(API, 't', 'x', { fetchImpl: fakeFetch(400, { error: 'Your password is not right' }) }),
    ).toEqual({ ok: false, message: 'Your password is not right' });
    const wait = await makeBackupCodes(API, 't', 'x', {
      fetchImpl: fakeFetch(429, { error: 'Too many wrong passwords. Wait 15 minutes, then try again.' }),
    });
    expect(wait.ok).toBe(false);
    expect(!wait.ok && wait.message).toContain('Wait 15 minutes');
  });

  it("shows the demo's plain text on a demo server", async () => {
    const result = await makeBackupCodes(API, 't', 'x', { fetchImpl: fakeFetch(403, demoBlockedBody()) });
    expect(result).toEqual({ ok: false, message: 'Not available in the demo' });
  });

  it('does not send an empty password', async () => {
    const calls: Call[] = [];
    const result = await makeBackupCodes(API, 't', '', { fetchImpl: fakeFetch(200, {}, calls) });
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('refuses a reply without codes', async () => {
    const result = await makeBackupCodes(API, 't', 'x', { fetchImpl: fakeFetch(200, { codes: [] }) });
    expect(result.ok).toBe(false);
  });
});

describe('totpSetupError', () => {
  it("shows the server's reason, the demo text, or a fallback", () => {
    expect(
      totpSetupError(403, { error: 'Sign in first, then set up your authenticator in your profile.' }, 'x'),
    ).toBe('Sign in first, then set up your authenticator in your profile.');
    expect(totpSetupError(403, demoBlockedBody(), 'x')).toBe('Not available in the demo');
    expect(totpSetupError(500, null, 'Invalid code')).toBe('Invalid code');
  });
});
