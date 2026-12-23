// apps/mobile/src/utils/localDataDecision.ts
//
// One organization's data on the phone at a time (organization sign-in plan, D3). Decides,
// before a server switch or a sign-in, whether the local database can stay, must be cleared,
// or holds unsent changes that someone has to decide about first. Pure, so it is tested.

import { isSameServer } from './serverAddress';
import { plural } from '@firstline/shared/i18n';

export type LocalDataReason =
  /** The next server isn't the one the local data came from. */
  | 'server'
  /** Same server, a different person than the one the local data belongs to. */
  | 'user';

export type LocalDataChoice =
  /** Connect and upload first (only while the owner is still signed in and online). */
  | 'send'
  /** Delete the unsent changes with the rest of the local data (asks a second time). */
  | 'discard'
  /** Don't switch, don't sign in. */
  | 'cancel';

export type LocalDataDecision =
  | { action: 'keep' }
  | { action: 'clear'; reason: LocalDataReason }
  | { action: 'ask'; reason: LocalDataReason; pendingCount: number; choices: LocalDataChoice[] };

export interface LocalDataInputs {
  /** The server the local database's data came from; null when it is empty or unknown. */
  lastServer: string | null;
  /** The server about to be used. */
  nextServer: string;
  /** The last user who signed in on each server (keyed by base URL). */
  lastUserByServer: Record<string, string>;
  /** Who is signing in; undefined while only the server is being chosen. */
  nextUserId?: string | null;
  /** Unsent changes in the local database (ps_crud rows). */
  pendingCount: number;
  /** The phone has a connection. */
  online: boolean;
  /** The owner of the local data is still signed in, so their changes can be sent. */
  ownerSignedIn: boolean;
}

function lastUserFor(map: Record<string, string>, server: string): string | null {
  for (const [k, v] of Object.entries(map)) {
    if (isSameServer(k, server)) return v || null;
  }
  return null;
}

export function decideLocalData(input: LocalDataInputs): LocalDataDecision {
  // Nothing from a known server on the phone: nothing to protect.
  if (!input.lastServer) return { action: 'keep' };

  let reason: LocalDataReason | null = null;
  if (!isSameServer(input.lastServer, input.nextServer)) {
    reason = 'server';
  } else if (input.nextUserId) {
    const lastUser = lastUserFor(input.lastUserByServer, input.nextServer);
    // An unknown previous user (an install from before this version, signed out at the
    // time) keeps its data, as before: we can't tell whose it is.
    if (lastUser && lastUser !== input.nextUserId) reason = 'user';
  }

  if (!reason) return { action: 'keep' };
  if (input.pendingCount <= 0) return { action: 'clear', reason };

  const canSend = input.ownerSignedIn && input.online && reason === 'server';
  return {
    action: 'ask',
    reason,
    pendingCount: input.pendingCount,
    choices: canSend ? ['send', 'discard', 'cancel'] : ['discard', 'cancel'],
  };
}

/** "1 change" / "3 changes". */
export function changesLabel(count: number): string {
  return plural(count, { one: '# change', other: '# changes' });
}
