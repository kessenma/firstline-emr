// A backup without a passphrase: the words both admins show before it is made, and the rule for
// when the extra confirmation is asked (the web's Create Server Backup card and the phone's
// Database Backups section).
import { describe, expect, test } from 'bun:test';
import {
  PLAIN_BACKUP_BACK,
  PLAIN_BACKUP_CONFIRM,
  PLAIN_BACKUP_TITLE,
  isPlainBackup,
  plainBackupWarning,
} from './index';

describe('backup without a passphrase (shared words)', () => {
  test('only an empty passphrase makes a plain backup', () => {
    expect(isPlainBackup('')).toBe(true);
    expect(isPlainBackup(' ')).toBe(false);
    expect(isPlainBackup('a passphrase of 12+')).toBe(false);
  });

  test.each([null, 'clinical', 'full_migration'] as const)('the warning (%p) says unencrypted, every record and where', (mode) => {
    const text = plainBackupWarning(mode);
    expect(text).toContain('unencrypted');
    expect(text).toContain('every patient record');
    expect(text).toContain("plain .json file in this server's file storage (under backups/)");
  });

  test('only Full Migration names the staff accounts as held', () => {
    expect(plainBackupWarning('full_migration')).toContain('every staff account and setting');
    expect(plainBackupWarning('clinical')).not.toContain('staff');
  });

  test('the confirmation has a title, a way back and a deliberate button', () => {
    expect(PLAIN_BACKUP_TITLE).toBe('Make this backup without a passphrase?');
    expect(PLAIN_BACKUP_BACK).toBe('Add a passphrase');
    expect(PLAIN_BACKUP_CONFIRM).toBe('Make it without a passphrase');
  });
});
