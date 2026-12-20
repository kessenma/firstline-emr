// apps/mobile/src/utils/anesthesia/entries.ts
// Charted entries: which ones count, in what order, and how a correction works.
//
// Nothing is deleted (plan D8). A correction marks the entry `entered_in_error` with who struck
// it and when; the entry stays on the record, struck through, and is left out of every sum,
// timer and graph.
import { toMs } from './clock';
import type { CaseRecord, EntryBase } from './types';

export function isStruck(entry: Pick<EntryBase, 'status'>): boolean {
  return entry.status === 'entered_in_error';
}

/** Entries that count: not struck through. */
export function active<T extends Pick<EntryBase, 'status'>>(entries: readonly T[]): T[] {
  return entries.filter((e) => !isStruck(e));
}

/** Oldest first by when it happened, then by when it was typed (stable for equal times). */
export function byHappened<T extends Pick<EntryBase, 'happenedAt' | 'enteredAt'>>(entries: readonly T[]): T[] {
  return entries
    .map((e, i) => ({ e, i, h: toMs(e.happenedAt) ?? 0, t: toMs(e.enteredAt) ?? 0 }))
    .sort((a, b) => a.h - b.h || a.t - b.t || a.i - b.i)
    .map((x) => x.e);
}

/** The latest active entry by when it happened, or null. */
export function latest<T extends EntryBase>(entries: readonly T[]): T | null {
  const sorted = byHappened(active(entries));
  return sorted.length ? sorted[sorted.length - 1] : null;
}

export interface StrikePatch {
  status: 'entered_in_error';
  struckAt: string;
  struckByName: string;
}

/** What a correction writes. A struck or signed entry can't be struck again. */
export function strikePatch(
  entry: Pick<EntryBase, 'status'>,
  who: string,
  nowIso: string,
  caseSigned: boolean,
): { ok: true; patch: StrikePatch } | { ok: false; error: string } {
  if (caseSigned) return { ok: false, error: 'This record is signed. Entries can no longer be struck.' };
  if (isStruck(entry)) return { ok: false, error: 'This entry is already struck through.' };
  return { ok: true, patch: { status: 'entered_in_error', struckAt: nowIso, struckByName: who } };
}

/** The same record with only the entries that count. */
export function activeRecord(record: CaseRecord): CaseRecord {
  return {
    events: active(record.events),
    doses: active(record.doses),
    fluids: active(record.fluids),
    readings: active(record.readings),
    checklists: active(record.checklists),
  };
}

/** How many entries of any kind were charted (struck ones included: they stay on the record). */
export function entryCount(record: CaseRecord): number {
  return (
    record.events.length +
    record.doses.length +
    record.fluids.length +
    record.readings.length +
    record.checklists.length
  );
}
