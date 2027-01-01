// apps/mobile/src/utils/admin/backupsApi.ts
// The server half of the phone's Database Backups section (docs/features/admin-parity, M5b):
// a backup made on the server, deleting one, and the rules the web's section asks before
// either. Pure: the fetch, the address and the token come in, so this is tested without the app.
//
//   GET  /api/admin/GET/backups?limit=50                  → { backups }      (the web lists 50;
//        read by useBackupViewModel)
//   POST /api/admin/POST/backups/create-server {backupMode, passphrase?} → { backup }
//   POST /api/admin/POST/backups/<id>/delete               → { success }
//
// A passphrase lives only in the screen's state while it is typed: it goes in the one request
// body that needs it and is never stored, logged or put in an address. Restore and a backup
// with the sign-in data stay on the web admin (Q6): nothing here sends `includeAuth`.
import type { BackupMode, BackupSummary } from '@firstline/shared/admin';
import { BACKUP_MIN_PASSPHRASE_LENGTH, isPlainBackup } from '@firstline/shared/backup';
import { serverAnswerError } from '../logSafe';

/** How many backups the list asks for, as the web's section does. */
export const BACKUP_LIST_LIMIT = 50;

export interface BackupCallDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** The server's API address, ending in /api (getApiUrl()). */
  apiUrl: string;
  /** The signed-in account's token, or null. */
  token: string | null;
}

/**
 * What a tap on a make-a-backup button does with the passphrase as typed: a passphrase that is
 * too short makes nothing (the button is off, this is the last gate); an empty one asks the
 * plain-backup question first; anything else goes ahead, encrypted. The web's rule.
 */
export type BackupRequestStep = 'too-short' | 'ask-plain' | 'go';

export function backupRequestStep(passphrase: string): BackupRequestStep {
  if (isPlainBackup(passphrase)) return 'ask-plain';
  if (passphrase.length < BACKUP_MIN_PASSPHRASE_LENGTH) return 'too-short';
  return 'go';
}

/** "5/12 characters minimum" while a passphrase is started but too short, else null. */
export function passphraseLengthLine(passphrase: string): string | null {
  if (passphrase.length === 0 || passphrase.length >= BACKUP_MIN_PASSPHRASE_LENGTH) return null;
  return `${passphrase.length}/${BACKUP_MIN_PASSPHRASE_LENGTH} characters minimum`;
}

/** The body of a server backup: the mode, and the passphrase only when it is long enough. */
export function serverBackupBody(mode: BackupMode, passphrase: string): { backupMode: BackupMode; passphrase?: string } {
  return passphrase.length >= BACKUP_MIN_PASSPHRASE_LENGTH ? { backupMode: mode, passphrase } : { backupMode: mode };
}

/** The sentence a refusal carries (`message` on these routes), or a plain line by status. */
export function backupRefusalText(status: number, body: unknown, fallback: string): string {
  const said = body && typeof body === 'object' ? (body as { message?: unknown }).message : null;
  if (typeof said === 'string' && said.trim()) return said;
  if (status === 401) return 'Sign in again to do this.';
  if (status === 403) return 'Only an admin can do this.';
  return `${fallback} (${status || 'no answer'}).`;
}

async function post<T>(deps: BackupCallDeps, endpoint: string, body: unknown, fallback: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (deps.token) headers.Authorization = `Bearer ${deps.token}`;
  const response = await deps.fetch(`${deps.apiUrl}${endpoint}`, {
    method: 'POST',
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) throw serverAnswerError(backupRefusalText(response.status, data, fallback), response.status);
  return data as T;
}

/** What the server says it made. */
export interface ServerBackupMade {
  id: string;
  fileName: string;
  totalRecords: number;
  tables?: unknown[];
  backupMode: BackupMode;
}

export async function createServerBackup(
  deps: BackupCallDeps,
  mode: BackupMode,
  passphrase: string,
): Promise<ServerBackupMade> {
  const answer = await post<{ backup?: ServerBackupMade }>(
    deps,
    '/admin/POST/backups/create-server',
    serverBackupBody(mode, passphrase),
    'The server backup was not made',
  );
  if (!answer?.backup) throw serverAnswerError('The server backup was not made.', 0);
  return answer.backup;
}

export async function deleteBackup(deps: BackupCallDeps, id: string): Promise<void> {
  await post(deps, `/admin/POST/backups/${encodeURIComponent(id)}/delete`, undefined, 'The backup was not deleted');
}

/** The line after a server backup is made (the web's toast says the same). */
export function serverBackupDoneLine(backup: Pick<ServerBackupMade, 'totalRecords' | 'tables'>, encrypted: boolean): string {
  const tables = Array.isArray(backup.tables) ? backup.tables.length : 0;
  return `Server backup created${encrypted ? ' (encrypted)' : ''}: ${backup.totalRecords} records backed up from ${tables} tables.`;
}

export const DELETE_BACKUP_TITLE = 'Delete Backup';

/** The delete confirmation's sentence, as the web's. */
export function deleteBackupMessage(fileName: string): string {
  return `Are you sure you want to delete "${fileName}"? This action cannot be undone.`;
}

/** Where a backup in the list was made, in words. */
export function backupSourceLine(backup: Pick<BackupSummary, 'backupSource'>): string {
  return backup.backupSource === 'server' ? 'Made on the server' : 'Sent from a phone';
}
