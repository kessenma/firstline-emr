// packages/shared/src/anesthesia/listLine.ts
// The line a running or recovering case carries on the theatre list, and the shape of the route
// that answers its facts (docs/features/anesthesia/round-2: theatre list facts).
//
// Read, never worked out: every part is a fact that listFacts (facts.ts) read from the record,
// in the record's own words. No part is coloured, ordered, marked or left out because of a value,
// and the last round never goes without its age. Pure.
import type { AnesthesiaAssessmentRow } from './api';
import { formatClock, formatMinutes, toMs } from './clock';
import { keyFacts, type ListFacts } from './facts';
import { lastReadingLine } from './rounds';
import { AIRWAY_EXPECTED_DIFFICULT_KEY } from './webAssessment';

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
  /**
   * The lead label of the person charting, when they hold a lead's marker on the case's mission
   * (leadLabelOf); null otherwise. Words from my-cases/missionRoleLabels.ts. A label: it
   * says who the person is on the mission and decides nothing.
   */
  chartingLead?: string | null;
  /**
   * "Airway expected to be difficult", in the key facts line's own words, when the assessment the
   * case reads has that tick answered yes; null for a no and for no answer. Read, never worked out.
   */
  airway?: string | null;
}

/**
 * The tick "Airway expected to be difficult" of the assessment a case reads, as the chart's key
 * facts line words it: the words when it was answered yes, null otherwise (a no, no answer, no
 * assessment). The words and the rule are keyFacts' own; nothing here looks at another finding.
 */
export function listAirwayFact(
  assessment: Pick<AnesthesiaAssessmentRow, 'id' | 'happenedAt' | 'enteredAt' | 'status' | 'asaClass' | 'asaEmergency' | 'airway' | 'history'> | null | undefined,
): string | null {
  if (!assessment) return null;
  return keyFacts([assessment]).airway.find((fact) => fact.key === AIRWAY_EXPECTED_DIFFICULT_KEY)?.text ?? null;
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

export type ListLinePartKey = 'clock' | 'charting' | 'missing' | 'asa' | 'airway' | 'round';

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
 *   42 min since anesthesia start · Dr Made-up (their lead label) charting · 2 missing · ASA IV ·
 *   Airway expected to be difficult · 14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago
 *
 * The lead's label and the airway words show only when the answer carries them.
 * The round is one part: its time, its values as the now view writes them, and its age.
 * `clock` writes a moment as a time of day (this device's clock unless given).
 */
export function listFactsLine(input: {
  entry: Pick<CaseListFacts, 'caseStartedAt' | 'lastRoundShown' | 'facts' | 'chartingLead' | 'airway'>;
  /** The moment the facts were read (the route's `readAt`). */
  readAtMs: number;
  clock?: (iso: string) => string;
}): ListLinePart[] {
  const { facts, caseStartedAt, lastRoundShown, chartingLead, airway } = input.entry;
  const clock = input.clock ?? formatClock;
  const parts: ListLinePart[] = [];

  if (facts.sinceStart !== null) {
    parts.push({ key: 'clock', text: `${facts.sinceStart} since anesthesia start` });
  } else {
    const startedMs = toMs(caseStartedAt);
    if (startedMs !== null) parts.push({ key: 'clock', text: `started ${formatMinutes(input.readAtMs - startedMs)} ago` });
  }

  const who = facts.chartingBy && chartingLead ? `${facts.chartingBy} (${chartingLead})` : facts.chartingBy;
  parts.push({ key: 'charting', text: who ? `${who} charting` : LIST_LINE_NOBODY_CHARTING });
  parts.push({ key: 'missing', text: facts.missingCount > 0 ? `${facts.missingCount} missing` : LIST_LINE_NOTHING_MISSING });
  if (facts.asa) parts.push({ key: 'asa', text: `ASA ${facts.asa}` });
  if (airway) parts.push({ key: 'airway', text: airway });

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
