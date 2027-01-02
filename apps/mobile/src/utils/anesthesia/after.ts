// apps/mobile/src/utils/anesthesia/after.ts
// After "Anesthesia end" (plan Phase 3, phone part): the handover summary, rounds on a slower
// timer, and the short note with "any complication? yes / no". Pure.
//
// Like the rest of the record it counts time and lists what was charted. No reading is judged
// and nothing sounds: the slower timer is a line of text.
import {
  MINUTE_MS,
  active,
  afterLines,
  byHappened,
  currentHandoff,
  doseTotals,
  dripTotalLines,
  fluidTotals,
  formatClock,
  formatMinutes,
  FLUID_KINDS,
  formatAmount,
  lastReadingLine,
  stepTimes,
  toMs,
  totalText,
  type CaseHandoff,
  type CaseInfusionStep,
  type CaseReading,
  type CaseRecord,
} from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { recordValue, recordWord, screenReader } from './reader';
import type { MarkerOfPerson } from '@firstline/shared/my-cases';
import { dripLine, runningDrips } from './drips';
import type { PhoneEvent } from './rows';

/** The event kind of the note after. `case_events.kind` is text; this one is the phone's. */
export const RECOVERY_NOTE_KIND = 'recovery_note';

/**
 * Minutes between rounds in recovery. DRAFT, NOT YET CHECKED BY A CLINICIAN: a slower timer
 * than the 5 minutes of the case, for a practitioner to correct. It is the default: a mission's
 * Anesthesia settings can hold another number, and the After tab then counts with that one.
 */
export const RECOVERY_ROUND_INTERVAL_MIN = 15;

export function isRecoveryNote(e: Pick<PhoneEvent, 'kind'>): boolean {
  return (e.kind as string) === RECOVERY_NOTE_KIND;
}

/** The notes after on one side, everything else on the other. */
export function splitAfterNotes(events: readonly PhoneEvent[]): { charted: PhoneEvent[]; afterNotes: PhoneEvent[] } {
  const charted: PhoneEvent[] = [];
  const afterNotes: PhoneEvent[] = [];
  for (const e of events) (isRecoveryNote(e) ? afterNotes : charted).push(e);
  return { charted, afterNotes };
}

export interface AfterView {
  /** Anesthesia end, or null while the case runs. */
  endMs: number | null;
  /** Rounds charted at or after anesthesia end, oldest first. */
  rounds: CaseReading[];
  /** Time left until the next recovery round is due; negative once it is overdue. */
  nextRoundInMs: number | null;
  sinceEndMs: number | null;
}

export function afterView(record: CaseRecord, nowMs: number, roundMinutes: number = RECOVERY_ROUND_INTERVAL_MIN): AfterView {
  const endMs = toMs(stepTimes(record).anesthesia_end);
  if (endMs === null) return { endMs: null, rounds: [], nextRoundInMs: null, sinceEndMs: null };
  const rounds = byHappened(active(record.readings)).filter((r) => (toMs(r.happenedAt) ?? 0) >= endMs);
  const last = rounds.length > 0 ? toMs(rounds[rounds.length - 1].happenedAt) : null;
  const from = last !== null ? last : endMs;
  return {
    endMs,
    rounds,
    nextRoundInMs: from + roundMinutes * MINUTE_MS - nowMs,
    sinceEndMs: Math.max(0, nowMs - endMs),
  };
}

/** "next round in 12 min" or "round due 3 min ago". A line of text, never an alarm. */
export function recoveryRoundLine(view: AfterView): string | null {
  if (view.nextRoundInMs === null) return null;
  return view.nextRoundInMs >= 0
    ? t('Next round in {time}', { time: formatMinutes(view.nextRoundInMs) })
    : t('Round due {time} ago', { time: formatMinutes(-view.nextRoundInMs) });
}

/**
 * The handover summary for recovery: what was done and what was given, as charted. One fact per
 * line, in the order a handover is spoken.
 */
export function handoverSummary(input: {
  operation: string;
  technique: string;
  record: CaseRecord;
  /** Round 2: the case's drip entries. A running drip is listed with its rate and time, a stopped one with the total a person entered. */
  infusionSteps?: readonly CaseInfusionStep[];
  /** Round 2: where the patient went and who took over, when it is charted. */
  handoffs?: readonly CaseHandoff[];
  /** The markers of the case's mission, for a lead's label after the receiver's name. A label only. */
  leads?: readonly MarkerOfPerson[] | null;
  /** For how long a running drip has run. Left out: the line has no time. */
  nowMs?: number;
}): string[] {
  const { record } = input;
  const steps = stepTimes(record);
  const out: string[] = [];
  out.push(`${input.operation}${input.technique ? ` · ${recordWord(input.technique)}` : ''}`);
  const start = toMs(steps.anesthesia_start);
  const end = toMs(steps.anesthesia_end);
  if (start !== null && end !== null) {
    out.push(
      t('Anesthesia {from} to {until} ({length})', {
        from: formatClock(steps.anesthesia_start),
        until: formatClock(steps.anesthesia_end),
        length: formatMinutes(end - start),
      }),
    );
  } else if (start !== null) {
    out.push(t('Anesthesia start {time}', { time: formatClock(steps.anesthesia_start) }));
  }
  if (steps.surgery_end) out.push(t('Surgery end {time}', { time: formatClock(steps.surgery_end) }));
  if (steps.airway_out) out.push(t('Airway out {time}', { time: formatClock(steps.airway_out) }));
  // The drug, the amount and the unit go in as values: never translated or reordered.
  for (const d of doseTotals(record.doses)) out.push(t('{drug}: {total} in all', { drug: d.drug, total: totalText(d) }));
  const fluids = fluidTotals(record.fluids);
  for (const k of FLUID_KINDS) if (fluids[k.key] > 0) out.push(`${recordWord(k.total)}: ${recordValue(`${formatAmount(fluids[k.key])} ml`)}`);
  const dripSteps = input.infusionSteps ?? [];
  // A drip with no stop. While the case runs it is read as running, with its rate and time. Once
  // the end is charted nobody here knows that it runs: it reads "no stop charted" and when it
  // was started, and no minutes count.
  for (const drip of runningDrips(dripSteps)) {
    if (end !== null) out.push(dripLine(drip, end, true));
    else out.push(`Drip still running: ${input.nowMs === undefined ? drip.drug.trim() : dripLine(drip, input.nowMs, false)}`);
  }
  // A stopped drip under its own unit, never added to the drug's doses (plan D19).
  const running = new Set(runningDrips(dripSteps).map((d) => d.infusionId));
  for (const d of dripTotalLines(dripSteps)) if (!running.has(d.id)) out.push(`${d.label}: ${d.total}`);
  const before = byHappened(active(record.readings)).filter((r) => end === null || (toMs(r.happenedAt) ?? 0) <= end);
  const last = before.length > 0 ? before[before.length - 1] : null;
  if (last) {
    out.push(t('Last round of the case {time}: {readings}', { time: formatClock(last.happenedAt), readings: lastReadingLine(last, screenReader()) }));
  }
  const went = afterLines(input.handoffs ?? [], input.leads).current;
  if (went) out.push(went.text);
  return out;
}

// --- The note after ---

export interface RecoveryNoteDraft {
  /** Nothing is answered for the person. */
  complication: 'yes' | 'no' | null;
  text: string;
}

export function emptyRecoveryNote(): RecoveryNoteDraft {
  return { complication: null, text: '' };
}

/** The note as it is stored in the event's detail: "Complication: no" or "Complication: yes. …". */
export function readRecoveryNote(draft: RecoveryNoteDraft): { ok: true; detail: string } | { ok: false; error: string } {
  if (draft.complication === null) return { ok: false, error: t('Say whether there was any complication.') };
  const note = draft.text.trim();
  if (draft.complication === 'yes' && note === '') return { ok: false, error: t('Say what the complication was.') };
  // Stored on the record: English whatever the screen reads in. `recoveryDetailShown` draws it.
  return { ok: true, detail: `Complication: ${draft.complication}${note ? `. ${note}` : ''}` };
}

/**
 * A note after as the screen shows it. What is stored is "Complication: no. <what was typed>",
 * in English always; the answer is drawn in the screen's language and the typed text as typed.
 */
export function recoveryDetailShown(detail: string | null | undefined): string {
  const stored = detail ?? '';
  const parts = /^Complication: (yes|no)(?:\. ([\s\S]*))?$/.exec(stored);
  if (!parts) return stored;
  const answer = parts[1] === 'yes' ? t('Complication: yes') : t('Complication: no');
  return parts[2] ? `${answer}. ${recordValue(parts[2])}` : answer;
}

export function recoveryNoteLine(e: Pick<PhoneEvent, 'detail'>): string {
  return t('Note after: {text}', { text: recoveryDetailShown(e.detail) }).trim();
}

/** What the After part lacks, for the Missing list: gaps only. */
export function afterMissing(
  record: CaseRecord,
  afterNotes: readonly PhoneEvent[],
  round2: { handoffs?: readonly CaseHandoff[] } = {},
): { key: string; text: string }[] {
  if (stepTimes(record).anesthesia_end === undefined) return [];
  const out: { key: string; text: string }[] = [];
  if (active(afterNotes).length === 0) out.push({ key: 'recovery_note', text: t('No note after the case (any complication?)') });
  // Round 2. Nothing charted about where the patient went. Gaps only: the record can still be
  // signed. (A drip with no stop is listed by the shared Missing list, for every kind of case.)
  if (round2.handoffs && currentHandoff(round2.handoffs) === null) {
    out.push({ key: 'handoff', text: 'Where the patient went is not charted' });
  }
  return out;
}
