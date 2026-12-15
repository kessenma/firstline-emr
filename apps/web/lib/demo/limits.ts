// apps/web/lib/demo/limits.ts
//
// The limits on what a demo visitor can start, in one place
// (docs/features/demo-telegram-plan.md, D15). Plain code with no imports:
// the routes use it and the tests run it with their own clock.
//
// The counters live in this process's memory (one web container today). A
// request over a limit is refused with a short message, never held open.

export const DEMO_LIMITS = {
  /** Starting a form-only patient: this many per address in the window. */
  formStart: { max: 5, windowMs: 10 * 60_000 },
  /**
   * Form-only patients whose form has not been sent. When a new one starts
   * and this many exist, the oldest go, so the dashboard stays tidy.
   */
  unfinishedFormPatients: 20,
} as const;

export const DEMO_LIMIT_MESSAGE = "Too many tries. Wait a few minutes.";

export interface WindowLimit {
  /** Counts this try. False when `key` has used up its tries for now. */
  allow(key: string, nowMs?: number): boolean;
  /** Forget everything (after a reset, and in tests). */
  clear(): void;
}

/**
 * At most `max` tries per key in any stretch of `windowMs`. A refused try is
 * not counted, so hammering does not push the wait further out.
 */
export function createWindowLimit(rule: { max: number; windowMs: number }): WindowLimit {
  const tries = new Map<string, number[]>();
  return {
    allow(key, nowMs = Date.now()) {
      const recent = (tries.get(key) ?? []).filter((at) => nowMs - at < rule.windowMs);
      if (recent.length >= rule.max) {
        tries.set(key, recent);
        return false;
      }
      recent.push(nowMs);
      tries.set(key, recent);
      // Keys that went quiet are dropped, so the map can't grow without end.
      if (tries.size > 5000) {
        for (const [other, times] of tries) {
          if (times.every((at) => nowMs - at >= rule.windowMs)) tries.delete(other);
        }
      }
      return true;
    },
    clear() {
      tries.clear();
    },
  };
}
