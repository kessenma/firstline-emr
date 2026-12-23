// apps/web/lib/demo/activity.ts
//
// "Someone is using the demo": demo_state.last_activity_at. The session check
// in lib/dal.ts calls noteDemoActivity() for every signed-in request; the
// reset-on-entry rule reads the time (lib/demo/resetPlan.ts).
//
// "This visitor still uses their own account": demo_visitors.last_seen_at
// (lib/demo/visitors.ts), from the same call, at most every 10 minutes per
// account and process. A copy unused for a day goes at the next cleanup.
//
// "Someone changed something": demo_state.last_write_at. The proxy calls
// noteDemoWrite() for every request that can change data and that the demo
// lets through; a reset with nothing to undo is then skipped (resetPlan.ts).
//
// Without DEMO_MODE both return at once: no promise, no query, no timer.
// On a demo each runs a statement at most once a minute per process, and
// never makes the request that triggered it wait or fail.

import { demoEnvOn, isDemo } from "./config";
import { activityTouchDue, writeMarkDue } from "./resetPlan";
import { visitorTouchDue } from "./visitorRules";

// Process-wide, like the demo answer itself (lib/demo/config.ts): a bundler
// may load this module more than once, and the proxy and the routes must
// share one state.
const globalForActivity = globalThis as unknown as {
  __firstlineDemoActivity?: {
    lastTouchMs: number | null;
    lastWriteMarkMs: number | null;
    /** Per signed-in account: when this process last moved its visitor copy's "last used". */
    visitorTouches: Map<string, number>;
  };
};

/** Accounts remembered for the visitor touch; the map starts over beyond this. */
const VISITOR_TOUCHES_KEPT = 2_000;

function touchState() {
  if (!globalForActivity.__firstlineDemoActivity) {
    globalForActivity.__firstlineDemoActivity = {
      lastTouchMs: null,
      lastWriteMarkMs: null,
      visitorTouches: new Map(),
    };
  }
  return globalForActivity.__firstlineDemoActivity;
}

/**
 * After a reset: the next signed-in request records activity straight away,
 * and the next change is marked straight away.
 */
export function forgetActivityTouch(): void {
  const state = touchState();
  state.lastTouchMs = null;
  state.lastWriteMarkMs = null;
}

async function markWritten(at: Date): Promise<void> {
  if (!(await isDemo())) return;
  const { getPool } = await import("@/db/connection");
  // Changes the row once per reset: after that the condition is false and
  // nothing is written. The time comes from this process, like last_reset_at,
  // so the two compare on one clock.
  await getPool().query(
    `update demo_state set last_write_at = $1
      where id = 1
        and (last_write_at is null or last_reset_at is null or last_write_at <= last_reset_at)`,
    [at],
  );
}

/**
 * Call for a request that can change data (countsAsDemoWrite in
 * resetPlan.ts) once the demo has let it through. Returns immediately; the
 * write is not awaited.
 */
export function noteDemoWrite(nowMs: number = Date.now()): void {
  if (!demoEnvOn()) return;
  const state = touchState();
  if (!writeMarkDue(state.lastWriteMarkMs, nowMs)) return;
  const previous = state.lastWriteMarkMs;
  state.lastWriteMarkMs = nowMs;
  markWritten(new Date(nowMs)).catch((error) => {
    // Try again on the next request rather than waiting out the minute.
    state.lastWriteMarkMs = previous;
    console.warn(
      `[demo] could not record a change: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
}

async function touch(): Promise<void> {
  if (!(await isDemo())) return;
  const { getPool } = await import("@/db/connection");
  await getPool().query("update demo_state set last_activity_at = now() where id = 1");
}

async function touchVisitor(userId: string): Promise<void> {
  if (!(await isDemo())) return;
  const { getPool } = await import("@/db/connection");
  // Changes nothing for an account that isn't a visitor's copy.
  await getPool().query(
    `update demo_visitors set last_seen_at = now()
      where left_at is null
        and id = (select demo_visitor_id from users where id = $1)`,
    [userId],
  );
}

function noteVisitorUse(userId: string, nowMs: number): void {
  const { visitorTouches } = touchState();
  if (!visitorTouchDue(visitorTouches.get(userId), nowMs)) return;
  if (visitorTouches.size >= VISITOR_TOUCHES_KEPT) visitorTouches.clear();
  const previous = visitorTouches.get(userId);
  visitorTouches.set(userId, nowMs);
  touchVisitor(userId).catch((error) => {
    if (previous === undefined) visitorTouches.delete(userId);
    else visitorTouches.set(userId, previous);
    console.warn(
      `[demo] could not record a visitor's use: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
}

/**
 * Call for a signed-in request, with the account it is for. Returns immediately; the writes
 * are not awaited.
 */
export function noteDemoActivity(userId?: string | null, nowMs: number = Date.now()): void {
  if (!demoEnvOn()) return;
  if (userId) noteVisitorUse(userId, nowMs);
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
