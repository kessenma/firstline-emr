// apps/mobile/src/utils/sessionUser.ts
//
// Rules for the signed-in user that AuthContext keeps (the one copy the app reads):
// what a usable stored user is, that tokens never ride on it, and how a fresh answer
// from the server (GET /api/user/{id}) changes the rights the phone acts on.

import {
  EVAC,
  isKnownAccountType,
  sessionEndReasonFromCode,
  UNKNOWN_ACCOUNT_TYPE,
  type SessionEndReason,
} from '@firstline/shared/user';

/** How often, at most, the rights are re-read when the app comes to the foreground. */
export const RIGHTS_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

/** Fields the phone decides access with. The server is the source for all four. */
export interface SessionRights {
  id: string;
  isAdmin?: boolean;
  accountType?: string;
  doctorSpecialty?: string[];
  authorized?: boolean;
}

const TOKEN_FIELDS = ['token', 'authToken', 'powerSyncToken'] as const;

/**
 * The account type the phone keeps for what a server sent. A word for a clinician or for
 * triage (the helpers of @firstline/shared/user decide, under the word stored today or after
 * the rename) and `Evac` are kept as sent. Any other word is kept as `Unknown`, which is also
 * what the server's session says for a stored word it does not know: an account of a type
 * this app does not know has no clinician right and opens no chart (plan
 * docs/features/specialties-and-demo-entry, D23). It is never dropped in favour of the type
 * the phone held before.
 */
export function keptAccountType(sent: string): string {
  return isKnownAccountType(sent) || sent === EVAC ? sent : UNKNOWN_ACCOUNT_TYPE;
}

/**
 * The account type the shared rules are asked with for the signed-in account. The session's
 * own, and `Unknown` when it has none (missing, empty, not a text): the shared chart rule
 * opens every chart for "no account type given", which is meant for a server-side caller
 * that always has one, so the phone never passes that on.
 */
export function accountTypeForRules(user: { accountType?: unknown } | null | undefined): string {
  const type = user?.accountType;
  return typeof type === 'string' && type.trim() !== '' ? type : UNKNOWN_ACCOUNT_TYPE;
}

/** The user as kept in memory and storage: tokens live in TokenStorage only. */
export function withoutTokens<T extends object>(user: T): T {
  const copy: Record<string, unknown> = { ...(user as Record<string, unknown>) };
  for (const field of TOKEN_FIELDS) delete copy[field];
  return copy as T;
}

/** A stored user is usable only with an id and an email. */
export function isUsableSessionUser(user: unknown): user is { id: string; email: string } {
  if (!user || typeof user !== 'object') return false;
  const { id, email } = user as { id?: unknown; email?: unknown };
  return typeof id === 'string' && id.length > 0 && typeof email === 'string' && email.length > 0;
}

/** True when the rights were never read, or were read longer ago than the interval. */
export function shouldRefreshRights(
  lastAt: number | null,
  now: number,
  interval: number = RIGHTS_REFRESH_INTERVAL_MS,
): boolean {
  return lastAt === null || now - lastAt >= interval;
}

/** The server's answer to GET /api/user/{id}; null when it couldn't be reached. */
export type ServerUserReply = { status: number; body: unknown } | null;

/** Why the server ended the session; 'unknown' when its answer didn't say. */
export type SignOutReason = SessionEndReason | 'unknown';

export type RightsDecision<T> =
  | { kind: 'keep' }
  | { kind: 'update'; user: T }
  | { kind: 'signOut'; reason: SignOutReason };

/** The reason a 401 body names (`code`, see @firstline/shared/user SESSION_END_CODES). */
function reasonFrom401(body: unknown): SignOutReason {
  if (!body || typeof body !== 'object') return 'unknown';
  return sessionEndReasonFromCode((body as { code?: unknown }).code) ?? 'unknown';
}

function sameList(a: string[] | undefined, b: string[] | undefined): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return left.length === right.length && left.every((value, i) => value === right[i]);
}

/**
 * What to do with the signed-in user after asking the server for it.
 * - 401 (token refused, account removed, denied or no longer approved) or an answer
 *   saying `authorized: false`: sign out, with the reason the 401's `code` gives
 *   ('not_approved' for `authorized: false`, 'unknown' when the server didn't say).
 * - 200 for this user: take isAdmin, accountType, doctorSpecialty and authorized from it
 *   ("update" only when one of them changed). A field the server didn't send stays.
 * - Anything else (offline, server error, another user's row): keep what the phone has.
 */
export function decideRightsRefresh<T extends SessionRights>(
  current: T,
  reply: ServerUserReply,
): RightsDecision<T> {
  if (!reply) return { kind: 'keep' };
  if (reply.status === 401) return { kind: 'signOut', reason: reasonFrom401(reply.body) };
  if (reply.status !== 200 || !reply.body || typeof reply.body !== 'object') {
    return { kind: 'keep' };
  }

  const body = reply.body as Record<string, unknown>;
  if (body.id !== undefined && body.id !== current.id) return { kind: 'keep' };
  if (body.authorized === false) return { kind: 'signOut', reason: 'not_approved' };

  const next: T = { ...current };
  if (typeof body.isAdmin === 'boolean') next.isAdmin = body.isAdmin;
  if (typeof body.accountType === 'string' && body.accountType.trim() !== '') {
    next.accountType = keptAccountType(body.accountType);
  }
  if (Array.isArray(body.doctorSpecialty)) {
    next.doctorSpecialty = body.doctorSpecialty.filter(
      (s): s is string => typeof s === 'string',
    );
  } else if (body.doctorSpecialty === null) {
    next.doctorSpecialty = [];
  }
  if (body.authorized === true) next.authorized = true;

  const changed =
    next.isAdmin !== current.isAdmin ||
    next.accountType !== current.accountType ||
    next.authorized !== current.authorized ||
    !sameList(next.doctorSpecialty, current.doctorSpecialty);

  return changed ? { kind: 'update', user: next } : { kind: 'keep' };
}
