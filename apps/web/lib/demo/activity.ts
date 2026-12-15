// apps/web/lib/demo/activity.ts
//
// "Someone is using the demo": demo_state.last_activity_at. The session check
// in lib/dal.ts calls noteDemoActivity() for every signed-in request; the
// reset-on-entry rule reads the time (lib/demo/resetPlan.ts).
//
// Without DEMO_MODE this returns at once: no promise, no query, no timer.
// On a demo it writes at most once a minute per process, and never makes the
// request that triggered it wait or fail.

import { demoEnvOn, isDemo } from "./config";
import { activityTouchDue } from "./resetPlan";

// Process-wide, like the demo answer itself (lib/demo/config.ts): a bundler
// may load this module more than once.
const globalForActivity = globalThis as unknown as {
  __firstlineDemoActivity?: { lastTouchMs: number | null };
};

function touchState() {
  if (!globalForActivity.__firstlineDemoActivity) {
    globalForActivity.__firstlineDemoActivity = { lastTouchMs: null };
  }
  return globalForActivity.__firstlineDemoActivity;
}

/** After a reset: the next signed-in request writes again straight away. */
export function forgetActivityTouch(): void {
  touchState().lastTouchMs = null;
}

async function touch(): Promise<void> {
  if (!(await isDemo())) return;
  const { getPool } = await import("@/db/connection");
  await getPool().query("update demo_state set last_activity_at = now() where id = 1");
}

/** Call for a signed-in request. Returns immediately; the write is not awaited. */
export function noteDemoActivity(nowMs: number = Date.now()): void {
  if (!demoEnvOn()) return;
  const state = touchState();
  if (!activityTouchDue(state.lastTouchMs, nowMs)) return;
  const previous = state.lastTouchMs;
  state.lastTouchMs = nowMs;
  touch().catch((error) => {
    // Try again on the next request rather than waiting out the minute.
    state.lastTouchMs = previous;
    console.warn(
      `[demo] could not record activity: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
}
