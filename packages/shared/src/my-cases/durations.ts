// packages/shared/src/my-cases/durations.ts
// How long a case is expected to take (round 2, Q38; contract: Round 2, Durations). The median
// minutes of the last finished cases of the same operation and surgeon once there are
// `DURATION_MIN_CASES`, else of the same operation, else the mission's specialty default, else
// 60. Operations are free text, so they are compared after `normaliseOperation`. Pure: the
// server builds the table, web and phone read it.

import type { DurationStat, DurationsResponse, ExpectedMinutes, SpecialtyMinutes } from './api';

/** Cases of one operation and surgeon needed before their own median is used. */
export const DURATION_MIN_CASES = 3;
/** At most this many of the latest finished cases count per operation (and surgeon). */
export const DURATION_SAMPLE = 20;
/** When nothing else is known. */
export const DURATION_FALLBACK_MINUTES = 60;
/** Finished cases longer than this are left out (a case left running overnight). */
export const DURATION_MAX_MINUTES = 1440;

/** Same words, lower case, single spaces: "  Knee  Arthroscopy " → "knee arthroscopy". */
export function normaliseOperation(operation: string | null | undefined): string {
  return (operation ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The median, rounded to whole minutes (the lower middle's and upper middle's mean). */
export function medianMinutes(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

export interface FinishedCase {
  operation: string;
  /** Surgeons on the case (live `surgeon` assignments); empty when none was recorded. */
  surgeonIds: readonly string[];
  startedAt: string;
  endedAt: string;
}

/** Minutes from start to end, or null when the times are missing, reversed or too long. */
export function finishedCaseMinutes(startedAt: string | null | undefined, endedAt: string | null | undefined): number | null {
  if (!startedAt || !endedAt) return null;
  const m = (Date.parse(endedAt) - Date.parse(startedAt)) / 60000;
  if (!Number.isFinite(m) || m < 1 || m > DURATION_MAX_MINUTES) return null;
  return Math.round(m);
}

/**
 * The durations table from finished cases. Per operation: the latest `DURATION_SAMPLE` cases.
 * Per operation and surgeon: the same, listed only from `DURATION_MIN_CASES` cases.
 */
export function durationStats(finished: readonly FinishedCase[]): Pick<DurationsResponse, 'operation' | 'operationSurgeon'> {
  const byOp = new Map<string, Array<{ at: number; m: number }>>();
  const byOpSurgeon = new Map<string, Array<{ at: number; m: number }>>();
  for (const c of finished) {
    const key = normaliseOperation(c.operation);
    const m = finishedCaseMinutes(c.startedAt, c.endedAt);
    if (!key || m == null) continue;
    const at = Date.parse(c.endedAt);
    (byOp.get(key) ?? byOp.set(key, []).get(key)!).push({ at, m });
    for (const s of new Set(c.surgeonIds)) {
      const k2 = `${key}\u0000${s}`;
      (byOpSurgeon.get(k2) ?? byOpSurgeon.set(k2, []).get(k2)!).push({ at, m });
    }
  }
  const latest = (list: Array<{ at: number; m: number }>) =>
    [...list].sort((a, b) => b.at - a.at).slice(0, DURATION_SAMPLE).map((x) => x.m);
  const operation: DurationStat[] = [...byOp.entries()]
    .map(([operationKey, list]) => {
      const ms = latest(list);
      return { operationKey, surgeonId: null, minutes: medianMinutes(ms), count: ms.length };
    })
    .sort((a, b) => a.operationKey.localeCompare(b.operationKey));
  const operationSurgeon: DurationStat[] = [...byOpSurgeon.entries()]
    .map(([k, list]) => {
      const [operationKey, surgeonId] = k.split('\u0000');
      const ms = latest(list);
      return { operationKey, surgeonId, minutes: medianMinutes(ms), count: ms.length };
    })
    .filter((s) => s.count >= DURATION_MIN_CASES)
    .sort((a, b) => a.operationKey.localeCompare(b.operationKey) || a.surgeonId!.localeCompare(b.surgeonId!));
  return { operation, operationSurgeon };
}

export interface ExpectedMinutesQuery {
  /** Minutes the planner typed: they win when set. */
  plannedMinutes?: number | null;
  operation: string | null | undefined;
  /** The case's surgeon (or the room team's), when known. */
  surgeonId?: string | null;
  /** The patient's specialties, in order: the first with a default counts. */
  specialties?: readonly string[] | null;
}

export type DurationsTable = Pick<DurationsResponse, 'operation' | 'operationSurgeon'> & {
  specialtyMinutes?: SpecialtyMinutes;
};

/** The expected minutes of a case and where they came from. */
export function expectedMinutes(q: ExpectedMinutesQuery, table: DurationsTable): ExpectedMinutes {
  if (q.plannedMinutes != null && q.plannedMinutes > 0) return { minutes: q.plannedMinutes, source: 'planned', basedOn: 0 };
  const key = normaliseOperation(q.operation);
  if (key && q.surgeonId) {
    const s = table.operationSurgeon.find((x) => x.operationKey === key && x.surgeonId === q.surgeonId);
    if (s && s.count >= DURATION_MIN_CASES) return { minutes: s.minutes, source: 'operation_surgeon', basedOn: s.count };
  }
  if (key) {
    const o = table.operation.find((x) => x.operationKey === key);
    if (o && o.count > 0) return { minutes: o.minutes, source: 'operation', basedOn: o.count };
  }
  const defaults = table.specialtyMinutes ?? {};
  const lower = new Map(Object.entries(defaults).map(([k, v]) => [k.trim().toLowerCase(), v]));
  for (const sp of q.specialties ?? []) {
    const v = lower.get(sp.trim().toLowerCase());
    if (v) return { minutes: v, source: 'specialty', basedOn: 0 };
  }
  return { minutes: DURATION_FALLBACK_MINUTES, source: 'default', basedOn: 0 };
}
