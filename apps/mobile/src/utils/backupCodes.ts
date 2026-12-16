// apps/mobile/src/utils/backupCodes.ts
//
// Backup codes in the profile's authenticator sheet (GET/POST /api/user/recovery-codes):
// how many are left, and making a new set of ten after the password is asked again. The
// codes come back once; the server keeps only hashes, and a new set ends the old one.
// Also the headers the sheet's authenticator setup sends: the server refuses a setup for an
// account with another second step unless the request carries that account's session.
// Pure (fetch is passed in), so the answers and wording can be tested.

import {
  RECOVERY_CODE_COUNT,
  formatRecoveryCode,
  parseSetUpAgainStatus,
  type RecoveryCodesCreated,
  type RecoveryCodesStatus,
} from '@firstline/shared/2fa';
import { demoBlockedMessage } from './demoBlocked';

/** Relative to getApiUrl() (which ends in /api). */
export const RECOVERY_CODES_PATH = '/user/recovery-codes';

export const BACKUP_CODES_KEEP_SAFE =
  'Each code works once. Keep them somewhere safe, not only on this phone.';

export const BACKUP_CODES_REPLACE_NOTE = 'Making a new set stops the old codes from working.';

const NO_CONNECTION = 'No connection to the server. Try again when you are online.';
const SIGNED_OUT = 'Your session has ended. Sign in again, then try once more.';
const NOT_ON_SERVER = "This server can't make backup codes yet.";
const NOT_UNDERSTOOD = "The server gave an answer the app doesn't understand.";

export type BackupCodesResult<T> = ({ ok: true } & T) | { ok: false; message: string };

export interface BackupCodesDeps {
  fetchImpl?: typeof fetch;
}

/** JSON headers, with this phone's session when there is one. */
export function sessionJsonHeaders(authToken: string | null | undefined): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return headers;
}

/** "7 of 10 left", or "No backup codes yet" when no set was ever made. */
export function backupCodesStatusLabel(status: RecoveryCodesStatus | null): string {
  if (!status || (!status.createdAt && status.remaining <= 0)) return 'No backup codes yet';
  return `${Math.max(0, status.remaining)} of ${RECOVERY_CODE_COUNT} left`;
}

/** True when a set exists (making another one replaces it). */
export function hasBackupCodeSet(status: RecoveryCodesStatus | null): boolean {
  return !!status && (!!status.createdAt || status.remaining > 0);
}

/** The text Copy and Share hand over: one code per line. */
export function backupCodesText(codes: readonly string[], account?: string): string {
  const head = account ? `Backup codes for ${account}` : 'Backup codes';
  return [`${head}. ${BACKUP_CODES_KEEP_SAFE}`, '', ...codes.map(formatRecoveryCode)].join('\n');
}

function url(apiBase: string): string {
  return `${apiBase.replace(/\/+$/, '')}${RECOVERY_CODES_PATH}`;
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function failure(status: number, body: any, fallback: string): { ok: false; message: string } {
  const demo = demoBlockedMessage(status, body);
  if (demo) return { ok: false, message: demo };
  if (status === 404) return { ok: false, message: NOT_ON_SERVER };
  if (status === 401) return { ok: false, message: SIGNED_OUT };
  const text = typeof body?.error === 'string' && body.error.trim() ? body.error : fallback;
  return { ok: false, message: text };
}

/** GET: how many backup codes are left. */
export async function fetchBackupCodesStatus(
  apiBase: string,
  authToken: string,
  deps: BackupCodesDeps = {},
): Promise<BackupCodesResult<{ status: RecoveryCodesStatus }>> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url(apiBase), { method: 'GET', headers: sessionJsonHeaders(authToken) });
  } catch {
    return { ok: false, message: NO_CONNECTION };
  }
  const body = await readJson(res);
  if (!res.ok) return failure(res.status, body, "Couldn't read your backup codes.");
  if (!body || typeof body.remaining !== 'number') return { ok: false, message: NOT_UNDERSTOOD };
  return {
    ok: true,
    status: {
      remaining: body.remaining,
      createdAt: typeof body.createdAt === 'string' ? body.createdAt : null,
      // After a sign-in with a backup code: until when to set up the authenticator again.
      setUpAgain: parseSetUpAgainStatus(body.setUpAgain),
    },
  };
}

/** POST { password }: a new set of codes (shown once). */
export async function makeBackupCodes(
  apiBase: string,
  authToken: string,
  password: string,
  deps: BackupCodesDeps = {},
): Promise<BackupCodesResult<RecoveryCodesCreated>> {
  if (!password) return { ok: false, message: 'Enter your password' };
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url(apiBase), {
      method: 'POST',
      headers: sessionJsonHeaders(authToken),
      body: JSON.stringify({ password }),
    });
  } catch {
    return { ok: false, message: NO_CONNECTION };
  }
  const body = await readJson(res);
  if (!res.ok) return failure(res.status, body, "Couldn't make backup codes. Try again.");
  const codes = body?.codes;
  if (!Array.isArray(codes) || codes.length === 0 || !codes.every((c) => typeof c === 'string')) {
    return { ok: false, message: NOT_UNDERSTOOD };
  }
  return {
    ok: true,
    codes: codes.map(formatRecoveryCode),
    createdAt: typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString(),
  };
}

/**
 * The message to show when an authenticator setup request failed: the demo's plain text,
 * the server's error (e.g. "Sign in first, then ..."), or a fallback.
 */
export function totpSetupError(status: number, body: any, fallback: string): string {
  return (
    demoBlockedMessage(status, body) ??
    (typeof body?.error === 'string' && body.error.trim() ? body.error : fallback)
  );
}
