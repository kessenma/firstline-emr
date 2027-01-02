// apps/mobile/src/utils/anesthesia/running.ts
// "What is running", for the person taking over charting (plan, Handover between providers):
// the last readings, the timers, the open reminders and the totals, as lines of text. Pure.
//
// It lists what was charted and counts time. It says nothing about what to do next beyond the
// template's own next step.
import {
  caseTimers,
  doseTotals,
  dripTotalLines,
  fluidTotals,
  FLUID_KINDS,
  formatAmount,
  formatClock,
  formatElapsed,
  lastReadingLine,
  latest,
  nextStep,
  reminders,
  roundsExpected,
  stepLabel,
  totalText,
  type AnesCase,
  type CaseInfusionStep,
  type CaseRecord,
  type CaseTemplate,
  type DrugMark,
} from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { recordValue, recordWord, screenReader } from './reader';
import { dripLine, runningDrips } from './drips';

export interface RunningNow {
  /** Timers and the last readings. */
  now: string[];
  /** Reminders that are open: things not charted yet, or a round overdue. */
  reminders: string[];
  /** Totals so far. */
  totals: string[];
}

export function runningNow(input: {
  anesCase: Pick<AnesCase, 'staffingMode' | 'skippedSteps' | 'technique'>;
  template: CaseTemplate;
  record: CaseRecord;
  /** The marks of the drug list in use (lists.drugMarks), for the open reminders. */
  drugs: readonly DrugMark[];
  /** Round 2: the case's drip entries. A drip with no stop is listed with its rate and time; nothing stops it. */
  infusionSteps?: readonly CaseInfusionStep[];
  nowMs: number;
}): RunningNow {
  const { anesCase, template, record, drugs, nowMs } = input;
  const steps = input.infusionSteps ?? [];
  const timers = caseTimers(record, nowMs);
  const now: string[] = [];
  const reader = screenReader();
  if (anesCase.technique) now.push(t('Technique: {technique}', { technique: recordWord(anesCase.technique) }));
  if (timers.sinceStartMs !== null) {
    now.push(
      timers.endMs === null
        ? t('{time} since anesthesia start', { time: formatElapsed(timers.sinceStartMs) })
        : t('Anesthesia ended after {time}', { time: formatElapsed(timers.sinceStartMs) }),
    );
  } else {
    now.push(t('Anesthesia start not charted yet'));
  }
  const last = latest(record.readings);
  now.push(last ? t('Last round {time}: {readings}', { time: formatClock(last.happenedAt), readings: lastReadingLine(last, reader) }) : t('No round yet'));
  if (roundsExpected(anesCase.staffingMode) && timers.nextRoundInMs !== null && timers.nextRoundInMs >= 0) {
    now.push(t('Next round in {time}', { time: formatElapsed(timers.nextRoundInMs) }));
  }
  if (timers.sinceSpinalMs !== null) now.push(t('{time} since the spinal', { time: formatElapsed(timers.sinceSpinalMs) }));
  if (timers.tourniquetUpMs !== null) now.push(t('Tourniquet up {time}', { time: formatElapsed(timers.tourniquetUpMs) }));
  // After the end a drip with no stop is not read as running: "no stop charted", no minutes.
  for (const drip of runningDrips(steps)) now.push(timers.endMs === null ? `Drip: ${dripLine(drip, nowMs, false)}` : dripLine(drip, nowMs, true));
  const next = nextStep(template, record, anesCase.skippedSteps);
  if (next) now.push(t('Next step: {step}', { step: recordWord(stepLabel(next)) }));

  // A drug with its sum is one value: the name, the amount and the unit stay in this order.
  const totals = doseTotals(record.doses).map((d) => recordValue(`${d.drug} ${totalText(d)}`));
  const fluids = fluidTotals(record.fluids);
  for (const k of FLUID_KINDS) if (fluids[k.key] > 0) totals.push(`${recordWord(k.total)} ${recordValue(`${formatAmount(fluids[k.key])} ml`)}`);
  // A stopped drip's total as a person entered it, under its own unit (never added to the doses).
  const running = new Set(runningDrips(steps).map((d) => d.infusionId));
  for (const d of dripTotalLines(steps)) if (!running.has(d.id)) totals.push(`${d.label} ${d.total}`);

  return {
    now,
    reminders: reminders({ mode: anesCase.staffingMode, template, record, drugs, nowMs }, reader).map((r) => r.text),
    totals,
  };
}
