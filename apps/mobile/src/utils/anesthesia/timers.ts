// apps/mobile/src/utils/anesthesia/timers.ts
// The clocks on the "now" view. They count time and nothing else: no limit, no colour, no
// sound (plan D9). `nowMs` comes in, so the same record always gives the same answer.
import { ROUND_INTERVAL_MIN, SPINAL_ROUTE } from './catalog';
import { MINUTE_MS, toMs } from './clock';
import { active, byHappened } from './entries';
import { stepTimes } from './steps';
import type { CaseRecord } from './types';

export const ROUND_INTERVAL_MS = ROUND_INTERVAL_MIN * MINUTE_MS;

export interface CaseTimers {
  /** Anesthesia start, or null before it is charted. */
  startMs: number | null;
  /** Anesthesia end, or null while the case runs. */
  endMs: number | null;
  /** Since anesthesia start; stops at anesthesia end. Null before the start. */
  sinceStartMs: number | null;
  /** Since the last round. Null when no round was charted. */
  sinceLastRoundMs: number | null;
  /**
   * Time left until the next round is due: counted from the last round, or from anesthesia start
   * when there is none yet. Negative once it is overdue. Null before the start, after the end.
   */
  nextRoundInMs: number | null;
  /** Since the spinal went in (a "Spinal given" step or a dose by the spinal route). */
  sinceSpinalMs: number | null;
  /** How long the tourniquet has been up. Null while it is down. */
  tourniquetUpMs: number | null;
}

/** When the spinal went in: the earliest of the step and any dose given by the spinal route. */
export function spinalAtMs(record: CaseRecord): number | null {
  const times: number[] = [];
  const step = toMs(stepTimes(record).spinal);
  if (step !== null) times.push(step);
  for (const d of active(record.doses)) {
    if (d.route === SPINAL_ROUTE) {
      const ms = toMs(d.happenedAt);
      if (ms !== null) times.push(ms);
    }
  }
  return times.length ? Math.min(...times) : null;
}

/** When the tourniquet last went up, if it is still up. */
export function tourniquetUpSinceMs(record: CaseRecord): number | null {
  let upAt: number | null = null;
  for (const e of byHappened(active(record.events))) {
    if (e.kind === 'tourniquet_up') upAt = toMs(e.happenedAt);
    else if (e.kind === 'tourniquet_down') upAt = null;
  }
  return upAt;
}

export function lastRoundMs(record: CaseRecord): number | null {
  let last: number | null = null;
  for (const r of active(record.readings)) {
    const ms = toMs(r.happenedAt);
    if (ms !== null && (last === null || ms > last)) last = ms;
  }
  return last;
}

export function caseTimers(record: CaseRecord, nowMs: number): CaseTimers {
  const steps = stepTimes(record);
  const startMs = toMs(steps.anesthesia_start);
  const endMs = toMs(steps.anesthesia_end);
  const stopMs = endMs !== null ? Math.min(endMs, nowMs) : nowMs;
  const last = lastRoundMs(record);
  const spinal = spinalAtMs(record);
  const tourniquet = tourniquetUpSinceMs(record);

  let nextRoundInMs: number | null = null;
  if (startMs !== null && endMs === null) {
    const from = last !== null && last > startMs ? last : startMs;
    nextRoundInMs = from + ROUND_INTERVAL_MS - nowMs;
  }

  return {
    startMs,
    endMs,
    sinceStartMs: startMs === null ? null : Math.max(0, stopMs - startMs),
    sinceLastRoundMs: last === null ? null : Math.max(0, nowMs - last),
    nextRoundInMs,
    sinceSpinalMs: spinal === null ? null : Math.max(0, stopMs - spinal),
    tourniquetUpMs: tourniquet === null ? null : Math.max(0, stopMs - tourniquet),
  };
}
