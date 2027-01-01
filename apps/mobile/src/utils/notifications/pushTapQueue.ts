// apps/mobile/src/utils/notifications/pushTapQueue.ts
//
// Holds a tapped notification until the app can open it, then hands it on once
// (docs/features/notification-taps/plan.md, D8 and the Phase 3 edge cases):
// - before sign-in (or approval) it waits; `setReady(true)` comes from the main navigator;
// - while a call screen is up it waits too, and goes once the call screen closes (the call wins);
// - several taps while waiting: only the newest is opened (the last thing the person asked for);
// - a tap that waited longer than `ttlMs` is dropped (an old tap shouldn't jump a screen later);
// - the same tap reported twice within `dedupeMs` (notifee's press and its initial
//   notification, the scene and the delegate) is taken once.
//
// Pure: no React Native imports. The app's one queue lives in services/noticeTaps.ts.

/** A tap on a server push or on one of the app's own (notifee) alerts. */
export interface PushTap {
  /** The notification's id (request id or notifee id), for spotting the same tap twice. */
  id?: string;
  /** Push data, strings only. */
  data: Record<string, string>;
  title?: string;
  body?: string;
  /** When the tap happened, ms. */
  at: number;
  source: 'push' | 'local';
}

export interface PushTapQueueDeps {
  route: (tap: PushTap) => void | Promise<void>;
  now?: () => number;
  /** How long a tap may wait. Default 15 minutes, as Telegram notice links (GoLinkService). */
  ttlMs?: number;
  /** A second report of the same id within this is ignored. Default 60 s. */
  dedupeMs?: number;
}

export const PUSH_TAP_TTL_MS = 15 * 60 * 1000;
export const PUSH_TAP_DEDUPE_MS = 60 * 1000;

export type ReceiveResult = 'routed' | 'held' | 'duplicate' | 'older';

export function createPushTapQueue(deps: PushTapQueueDeps) {
  const now = deps.now ?? Date.now;
  const ttlMs = deps.ttlMs ?? PUSH_TAP_TTL_MS;
  const dedupeMs = deps.dedupeMs ?? PUSH_TAP_DEDUPE_MS;

  let held: PushTap | null = null;
  let ready = false;
  let callOpen = false;
  const seen = new Map<string, number>();

  const canRoute = () => ready && !callOpen;

  function flush(): boolean {
    if (!held || !canRoute()) return false;
    const tap = held;
    held = null;
    if (now() - tap.at > ttlMs) return false;
    void Promise.resolve()
      .then(() => deps.route(tap))
      .catch(() => {
        // route reports its own failures.
      });
    return true;
  }

  return {
    receive(tap: PushTap): ReceiveResult {
      const t = now();
      if (tap.id) {
        for (const [id, when] of seen) if (t - when > dedupeMs) seen.delete(id);
        if (seen.has(tap.id)) return 'duplicate';
        seen.set(tap.id, t);
      }
      // A tap that waited in the native module can come after a newer one: keep the newer.
      if (held && held.at > tap.at) return 'older';
      held = tap;
      return flush() ? 'routed' : 'held';
    },

    /** Signed in, approved and the navigator up (true), or not any more (false). */
    setReady(value: boolean): void {
      ready = value;
      flush();
    },

    /** A call screen is up (true) or closed (false). */
    setCallOpen(value: boolean): void {
      callOpen = value;
      flush();
    },

    /** For tests and logs. */
    state(): { held: PushTap | null; ready: boolean; callOpen: boolean } {
      return { held, ready, callOpen };
    },

    /** Forget everything (tests). */
    reset(): void {
      held = null;
      ready = false;
      callOpen = false;
      seen.clear();
    },
  };
}

export type PushTapQueue = ReturnType<typeof createPushTapQueue>;
