// backupsApi: the server half of the phone's Database Backups section (admin parity M5b). The
// bodies and addresses are the web's; the passphrase rule is the web's; a refusal reads as the
// server's own sentence.
import {
  BACKUP_LIST_LIMIT,
  backupRefusalText,
  backupRequestStep,
  backupSourceLine,
  createServerBackup,
  deleteBackup,
  deleteBackupMessage,
  passphraseLengthLine,
  serverBackupBody,
  serverBackupDoneLine,
  type BackupCallDeps,
} from '../backupsApi';

const PASS = 'twelve chars ok';

function deps(answer: { status: number; body: unknown }, token: string | null = 'tok') {
  const fetch = jest.fn(async (_url: string, _init?: RequestInit) => ({
    ok: answer.status >= 200 && answer.status < 300,
    status: answer.status,
    json: async () => answer.body,
  }));
  return { d: { fetch: fetch as unknown as BackupCallDeps['fetch'], apiUrl: 'https://x.test/api', token }, fetch };
}

describe('backupsApi', () => {
  it('lists 50, as the web', () => {
    expect(BACKUP_LIST_LIMIT).toBe(50);
  });

  it('the passphrase rule: empty asks, 1-11 makes nothing, 12 or more goes', () => {
    expect(backupRequestStep('')).toBe('ask-plain');
    expect(backupRequestStep('a')).toBe('too-short');
    expect(backupRequestStep('a'.repeat(11))).toBe('too-short');
    expect(backupRequestStep('a'.repeat(12))).toBe('go');
    expect(passphraseLengthLine('')).toBeNull();
    expect(passphraseLengthLine('abcde')).toBe('5/12 characters minimum');
    expect(passphraseLengthLine('a'.repeat(12))).toBeNull();
  });

  it('a server backup body carries the passphrase only when it is long enough, and never the sign-in data', () => {
    expect(serverBackupBody('clinical', '')).toEqual({ backupMode: 'clinical' });
    expect(serverBackupBody('clinical', 'short')).toEqual({ backupMode: 'clinical' });
    expect(serverBackupBody('full_migration', PASS)).toEqual({ backupMode: 'full_migration', passphrase: PASS });
  });

  it('posts a server backup with the token and returns what the server made', async () => {
    const backup = { id: 'b1', fileName: 'f.json', totalRecords: 3, tables: [{}, {}], backupMode: 'clinical' };
    const { d, fetch } = deps({ status: 201, body: { success: true, backup } });
    await expect(createServerBackup(d, 'clinical', PASS)).resolves.toEqual(backup);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://x.test/api/admin/POST/backups/create-server');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(init?.body))).toEqual({ backupMode: 'clinical', passphrase: PASS });
  });

  it("throws the server's sentence on a refusal, and a plain line without one", async () => {
    await expect(createServerBackup(deps({ status: 400, body: { message: 'Invalid backup mode' } }).d, 'clinical', '')).rejects.toThrow(
      'Invalid backup mode',
    );
    await expect(createServerBackup(deps({ status: 500, body: null }).d, 'clinical', '')).rejects.toThrow(
      'The server backup was not made (500).',
    );
    expect(backupRefusalText(401, {}, 'x')).toBe('Sign in again to do this.');
    expect(backupRefusalText(403, { message: ' ' }, 'x')).toBe('Only an admin can do this.');
  });

  it('deletes by id at the web route', async () => {
    const { d, fetch } = deps({ status: 200, body: { success: true } });
    await deleteBackup(d, 'a/b');
    expect(fetch.mock.calls[0][0]).toBe('https://x.test/api/admin/POST/backups/a%2Fb/delete');
    expect(fetch.mock.calls[0][1]?.method).toBe('POST');
    await expect(deleteBackup(deps({ status: 404, body: { message: 'Backup not found' } }).d, 'x')).rejects.toThrow('Backup not found');
  });

  it('says what was made and what delete will do, in the web words', () => {
    expect(serverBackupDoneLine({ totalRecords: 9, tables: [1, 2] }, false)).toBe(
      'Server backup created: 9 records backed up from 2 tables.',
    );
    expect(serverBackupDoneLine({ totalRecords: 9 }, true)).toBe(
      'Server backup created (encrypted): 9 records backed up from 0 tables.',
    );
    expect(deleteBackupMessage('f.json')).toBe('Are you sure you want to delete "f.json"? This action cannot be undone.');
    expect(backupSourceLine({ backupSource: 'server' })).toBe('Made on the server');
    expect(backupSourceLine({ backupSource: 'mobile' })).toBe('Sent from a phone');
  });
});
