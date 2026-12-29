// packages/shared/src/anesthesia/missing.ts
// The Missing list on the summary: what the record lacks, worked out from the case's staffing
// mode and the monitors ticked at the start (plan D7). It lists gaps in the record. It never
// judges a value: a round is "not charted", never "too low".
import { MONITORS, STEP_LABELS, type CaseTemplate, type DrugMark } from './catalog';
import { MINUTE_MS, formatClock, formatMinutes, isoAt, toMs } from './clock';
import { active, byHappened } from './entries';
import { antibioticCharted, roundsExpected } from './reminders';
import { asksRespondsToVoice } from './rounds';
import { isPause, stepTimes, tourniquetIsUp } from './steps';
import { ROUND_INTERVAL_MS } from './timers';
import { SHORT_CASE_MISSING, SHORT_KINDS_THAT_NEED_A_DOSE, type CaseKind, type ShortCaseKind } from './shortCase';
import type { AnesCase, CaseReading, CaseRecord, RoundNumberKey } from './types';

export interface MissingItem {
  key: string;
  text: string;
}

/**
 * A round typed a little after the 5 minutes isn't a gap: by hand, rounds land 5 to 6 minutes
 * apart. A stretch longer than the interval plus this grace is listed.
 */
export const ROUND_GAP_GRACE_MS = MINUTE_MS;

export interface RoundGap {
  fromMs: number;
  toMs: number;
}

/**
 * Stretches during the case with no round: between anesthesia start, each round, and
 * anesthesia end (or now, while the case runs).
 */
export function roundGaps(record: CaseRecord, nowMs: number): RoundGap[] {
  const steps = stepTimes(record);
  const start = toMs(steps.anesthesia_start);
  if (start === null) return [];
  const end = toMs(steps.anesthesia_end);
  const stop = end !== null ? end : nowMs;
  if (stop <= start) return [];
  const marks = active(record.readings)
    .map((r) => toMs(r.happenedAt))
    .filter((ms): ms is number => ms !== null && ms >= start && ms <= stop)
    .sort((a, b) => a - b);
  const points = [start, ...marks, stop];
  const gaps: RoundGap[] = [];
  for (let i = 1; i < points.length; i++) {
    if (points[i] - points[i - 1] > ROUND_INTERVAL_MS + ROUND_GAP_GRACE_MS) {
      gaps.push({ fromMs: points[i - 1], toMs: points[i] });
    }
  }
  return gaps;
}

function countWithout(rounds: readonly CaseReading[], keys: readonly RoundNumberKey[]): number {
  return rounds.filter((r) => keys.some((k) => r[k] === null)).length;
}

/**
 * The line for a record with no antibiotic it can recognize before incision. It says what the
 * app knows: no dose was charted from a drug marked as an antibiotic. A dose typed free is not
 * recognized, so the line does not claim that no antibiotic was given.
 */
export const NO_ANTIBIOTIC_BEFORE_INCISION = 'No dose marked as an antibiotic before incision';

/**
 * The Missing list of a short case (plan D9; the rules are shortCase.ts's draft): no start or
 * end time, no dose for a block or a sedation, no note. Nothing else is asked of a short case.
 * `hasDrip`: the case has a drip entry that counts; a block or a sedation given as a drip is
 * not listed as having no dose.
 */
export function shortMissingList(input: { shortKind: ShortCaseKind | null; record: CaseRecord; hasDrip?: boolean }): MissingItem[] {
  const { shortKind, record } = input;
  const out: MissingItem[] = [];
  const steps = stepTimes(record);
  const add = (key: keyof typeof SHORT_CASE_MISSING) => out.push({ key, text: SHORT_CASE_MISSING[key] });
  if (steps.anesthesia_start === undefined) add('anesthesia_start');
  if (steps.anesthesia_end === undefined) add('anesthesia_end');
  if (shortKind !== null && SHORT_KINDS_THAT_NEED_A_DOSE.includes(shortKind) && active(record.doses).length === 0 && !input.hasDrip) add('no_dose');
  if (!active(record.events).some((e) => e.kind === 'note' && (e.detail ?? '').trim() !== '')) add('no_note');
  return out;
}

export function missingList(input: {
  /** Round 2: a short case gets the short list (shortMissingList). Left out: an operation. */
  kind?: CaseKind;
  shortKind?: ShortCaseKind | null;
  /** A short case with a drip entry that counts. */
  hasDrip?: boolean;
  anesCase: Pick<AnesCase, 'staffingMode' | 'monitors'>;
  template: Pick<CaseTemplate, 'steps' | 'reminders'>;
  record: CaseRecord;
  /** The drug list in use: the organization's when it has one, else the built-in drafts. */
  drugs: readonly DrugMark[];
  /** The chart's weight in kg, or null when there is none. */
  weightKg: number | null;
  nowMs: number;
}): MissingItem[] {
  const { anesCase, template, record, drugs, weightKg, nowMs } = input;
  if (input.kind === 'short') return shortMissingList({ shortKind: input.shortKind ?? null, record, hasDrip: input.hasDrip });
  const out: MissingItem[] = [];
  const steps = stepTimes(record);
  const mode = anesCase.staffingMode;

  if (weightKg === null) out.push({ key: 'weight', text: 'No weight on the chart' });
  if (steps.anesthesia_start === undefined) out.push({ key: 'anesthesia_start', text: 'No anesthesia start' });
  if (steps.anesthesia_end === undefined) out.push({ key: 'anesthesia_end', text: 'No anesthesia end' });

  for (const m of MONITORS) {
    const state = anesCase.monitors[m.key];
    if (!state.inUse && state.reason.trim() === '') {
      out.push({ key: `monitor_reason:${m.key}`, text: `${m.label}: no reason given for not using it` });
    }
  }

  for (const s of template.steps) {
    if (isPause(s) && steps[s] === undefined) {
      out.push({ key: s, text: `${STEP_LABELS[s]} not done` });
    }
  }

  if (active(record.doses).length === 0) out.push({ key: 'no_dose', text: 'No dose charted' });

  if (template.reminders.includes('antibiotic_before_incision') && steps.incision !== undefined) {
    if (!antibioticCharted(record, drugs, toMs(steps.incision))) {
      out.push({ key: 'antibiotic', text: NO_ANTIBIOTIC_BEFORE_INCISION });
    }
  }

  if (roundsExpected(mode)) {
    for (const gap of roundGaps(record, nowMs)) {
      out.push({
        key: `round_gap:${gap.fromMs}`,
        text: `No round for ${formatMinutes(gap.toMs - gap.fromMs)} (${formatClock(isoAt(gap.fromMs))} to ${formatClock(isoAt(gap.toMs))})`,
      });
    }

    const rounds = byHappened(active(record.readings));
    const of = `of ${rounds.length} round${rounds.length === 1 ? '' : 's'}`;
    if (rounds.length > 0) {
      const noPulse = countWithout(rounds, ['pulse']);
      if (noPulse > 0) out.push({ key: 'pulse', text: `Pulse not charted in ${noPulse} ${of}` });
      if (anesCase.monitors.bp_cuff.inUse) {
        const n = countWithout(rounds, ['systolic', 'diastolic']);
        if (n > 0) out.push({ key: 'bp', text: `Blood pressure not charted in ${n} ${of}` });
      }
      if (anesCase.monitors.pulse_oximeter.inUse) {
        const n = countWithout(rounds, ['spo2']);
        if (n > 0) out.push({ key: 'spo2', text: `SpO2 not charted in ${n} ${of}` });
      }
      if (anesCase.monitors.capnography.inUse) {
        const n = countWithout(rounds, ['etco2']);
        if (n > 0) out.push({ key: 'etco2', text: `EtCO2 not charted in ${n} ${of}` });
      }
      if (anesCase.monitors.temperature.inUse && rounds.every((r) => r.temperature === null)) {
        out.push({ key: 'temperature', text: 'No temperature charted' });
      }
      if (asksRespondsToVoice(mode)) {
        const n = rounds.filter((r) => r.respondsToVoice === null).length;
        if (n > 0) out.push({ key: 'voice', text: `"Responds to voice?" not answered in ${n} ${of}` });
      }
    }
  }

  if (steps.anesthesia_end !== undefined && tourniquetIsUp(record)) {
    out.push({ key: 'tourniquet', text: 'Tourniquet up with no time down' });
  }

  return out;
}
