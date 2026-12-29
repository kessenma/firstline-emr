// packages/shared/src/anesthesia/listLine.ts
// The line a running or recovering case carries on the theatre list, and the shape of the route
// that answers its facts (docs/features/anesthesia/round-2: theatre list facts).
//
// Read, never worked out: every part is a fact that listFacts (facts.ts) read from the record,
// in the record's own words. No part is coloured, ordered, marked or left out because of a value,
// and the last round never goes without its age. Pure.
import { formatClock, formatMinutes, toMs } from './clock';
import type { ListFacts } from './facts';
import { lastReadingLine } from './rounds';

/** The cases that carry the line: started and not yet signed. */
export const LIST_FACTS_STATUSES = ['running', 'recovery'] as const;

export function carriesListFacts(c: { status?: string | null; cancelledAt?: unknown }): boolean {
  return !c.cancelledAt && (LIST_FACTS_STATUSES as readonly string[]).includes(c.status ?? '');
}

/** One case's facts, as the route answers them. */
export interface CaseListFacts {
  caseId: string;
  /**
   * When the case began to run (ISO). The line's clock only while the "Anesthesia start" step is
   * not charted, and then in other words, so the two clocks are never shown as one.
   */
  caseStartedAt: string | null;
  /** False when the mission's Anesthesia settings leave the last round off the list. */
  lastRoundShown: boolean;
  /** listFacts of the record. `lastRound` is null when `lastRoundShown` is false. */
  facts: ListFacts;
}

/** What GET /api/anesthesia/list-facts answers. */
export interface ListFactsResponse {
  /** The moment the facts were read (ISO). Every age in them counts up to this moment. */
  readAt: string;
  /**
   * The list's running and recovering cases whose record the caller may open. A case the caller
   * may not open is not here, and neither is any case while the feature is off.
   */
  cases: CaseListFacts[];
}

export type ListLinePartKey = 'clock' | 'charting' | 'missing' | 'asa' | 'round';

export interface ListLinePart {
  key: ListLinePartKey;
  text: string;
}

/** "Nobody charting": the record's lock is free. */
export const LIST_LINE_NOBODY_CHARTING = 'Nobody charting';
export const LIST_LINE_NOTHING_MISSING = 'Nothing missing';

/**
 * The parts of the line, in a fixed order:
 *
 *   42 min since anesthesia start · Dr Made-up charting · 2 missing · ASA IV ·
 *   14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago
 *
 * The round is one part: its time, its values as the now view writes them, and its age.
 * `clock` writes a moment as a time of day (this device's clock unless given).
 */
export function listFactsLine(input: {
  entry: Pick<CaseListFacts, 'caseStartedAt' | 'lastRoundShown' | 'facts'>;
  /** The moment the facts were read (the route's `readAt`). */
  readAtMs: number;
  clock?: (iso: string) => string;
}): ListLinePart[] {
  const { facts, caseStartedAt, lastRoundShown } = input.entry;
  const clock = input.clock ?? formatClock;
  const parts: ListLinePart[] = [];

  if (facts.sinceStart !== null) {
    parts.push({ key: 'clock', text: `${facts.sinceStart} since anesthesia start` });
  } else {
    const startedMs = toMs(caseStartedAt);
    if (startedMs !== null) parts.push({ key: 'clock', text: `started ${formatMinutes(input.readAtMs - startedMs)} ago` });
  }

  parts.push({ key: 'charting', text: facts.chartingBy ? `${facts.chartingBy} charting` : LIST_LINE_NOBODY_CHARTING });
  parts.push({ key: 'missing', text: facts.missingCount > 0 ? `${facts.missingCount} missing` : LIST_LINE_NOTHING_MISSING });
  if (facts.asa) parts.push({ key: 'asa', text: `ASA ${facts.asa}` });

  if (lastRoundShown) {
    const round = facts.lastRound;
    parts.push({ key: 'round', text: round ? `${clock(round.at)} · ${round.text} · ${round.age}` : lastReadingLine(null) });
  }
  return parts;
}

/** The whole line as one text, for a label or a reader that takes text. */
export function listFactsLineText(input: Parameters<typeof listFactsLine>[0]): string {
  return listFactsLine(input)
    .map((part) => part.text)
    .join(' · ');
}
