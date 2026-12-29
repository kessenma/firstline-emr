// apps/mobile/src/services/updateRequired.ts
//
// One fact, kept in memory: the server's sync token route answered that this app's build is
// below its minimum (HTTP 426, code UPDATE_REQUIRED; @firstline/shared/version, PRG10). While it
// holds:
// - App.tsx shows the full-screen "Update Firstline" notice (screens/UpdateRequiredScreen.tsx)
//   in place of the signed-in screens, with the store link the server named;
// - the sync connector asks for no token and hands the sync service none
//   (PowerSyncService.fetchCredentials calls stopSyncIfHeld), and the notice disconnects sync.
// Nothing on the phone is deleted: changes not yet sent stay queued and go out after the update.
//
// Not stored: an updated app is a new process, and an app restarted without updating asks the
// server again at its first sync (askServerOnce), which answers the same. Choosing another
// server clears it (App.tsx).
//
// A small external store (subscribe/getSnapshot), so the connector, outside React, can set it
// and App.tsx can follow it.

import { readUpdateRequired, type UpdateRequiredBody } from '@firstline/shared/version';

type Listener = () => void;

let held: UpdateRequiredBody | null = null;
let askedThisLaunch = false;
const listeners = new Set<Listener>();

function set(next: UpdateRequiredBody | null) {
  if (next === held) return;
  held = next;
  listeners.forEach((listener) => listener());
}

/** Thrown by the sync connector while the notice holds, so the sync service gets no token. */
export class UpdateRequiredError extends Error {
  constructor() {
    super('Update Firstline to keep syncing.');
    this.name = 'UpdateRequiredError';
  }
}

export const updateRequired = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** What the server said (store link, minimum build), or null. */
  getSnapshot(): UpdateRequiredBody | null {
    return held;
  },
  isHeld(): boolean {
    return held !== null;
  },
  /**
   * Reads a refused sync token answer. True (and the notice holds) when it is "update
   * required"; false for any other answer, which is left to the caller.
   */
  async noteAnswer(response: { status: number; json(): Promise<unknown> }): Promise<boolean> {
    if (response.status !== 426) return false;
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const answer = readUpdateRequired(response.status, body);
    if (!answer) return false;
    set(answer);
    return true;
  },
  /**
   * True once per app launch: the connector then asks the server for a fresh sync token even
   * when the stored one is still good, so a minimum set since the last launch is seen now
   * rather than when the stored token runs out (up to a day later).
   */
  askServerOnce(): boolean {
    if (askedThisLaunch) return false;
    askedThisLaunch = true;
    return true;
  },
  /** Throws UpdateRequiredError while the notice holds. */
  stopSyncIfHeld(): void {
    if (held) throw new UpdateRequiredError();
  },
  /** Another server was chosen: what the last one said no longer stands. */
  clear(): void {
    set(null);
  },
  /** Tests only: as at a fresh launch. */
  _reset(): void {
    askedThisLaunch = false;
    set(null);
  },
};
