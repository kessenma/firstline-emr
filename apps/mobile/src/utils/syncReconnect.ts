// apps/mobile/src/utils/syncReconnect.ts
//
// When the phone asks PowerSync to connect again by itself, on top of the SDK's own retry
// (every 5 s while the app runs). iOS stops the app's JavaScript in the background, so a
// sync connection that died meanwhile is only noticed on return; reconnecting then means the
// person sees fresh data at once instead of after the next retry.

/** What the sync controller knows when the app changes state. */
export interface ForegroundSyncState {
  /** A local database is open: someone is signed in and their sync was started. */
  hasDatabase: boolean;
  /** The sync stream is connected right now. */
  connected: boolean;
  /** Sync was paused on purpose (Wi-Fi only, on a mobile network): leave it paused. */
  pausedByNetworkChoice: boolean;
}

/**
 * True when the app has just come back to the foreground and sync should be started again:
 * a database is open, the stream is down, and nobody paused it on purpose.
 */
export function shouldReconnectOnForeground(
  previous: string | null | undefined,
  next: string,
  state: ForegroundSyncState,
): boolean {
  if (next !== 'active' || previous === 'active') return false;
  if (!state.hasDatabase || state.connected || state.pausedByNetworkChoice) return false;
  return true;
}
