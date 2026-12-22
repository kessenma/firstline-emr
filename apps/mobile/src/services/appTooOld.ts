// apps/mobile/src/services/appTooOld.ts
//
// One fact, kept in memory: a server told this app it is too old for it (HTTP 426 at
// sign-in, or the 401 with the code APP_TOO_OLD for a session that was open; see
// utils/dataShape.ts). App.tsx shows the one full screen while it holds for the server the
// app points at. It is not stored: after a restart the server's profile says the same, or
// the next sign-in does.
//
// A small external store (subscribe/getSnapshot), so code outside React can set it
// (AuthService, AuthContext) and App.tsx can follow it.

import { normalizeServerKey } from '../utils/orgProfile';

type Listener = () => void;

let saidBy: string | null = null;
const listeners = new Set<Listener>();

function set(next: string | null) {
  if (next === saidBy) return;
  saidBy = next;
  listeners.forEach((listener) => listener());
}

export const appTooOld = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** The server (its normalized address) that said "too old", or null. */
  getSnapshot(): string | null {
    return saidBy;
  },
  /** The server at this address answered that the app is too old. */
  saidBy(baseUrl: string): void {
    const key = normalizeServerKey(baseUrl);
    if (key) set(key);
  },
  /** Another server was chosen: what the last one said no longer stands. */
  clear(): void {
    set(null);
  },
};
