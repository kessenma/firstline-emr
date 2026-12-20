// apps/mobile/src/utils/anesthesia/running.ts
// "What is running", for the person taking over charting (plan, Handover between providers):
// the last readings, the timers, the open reminders and the totals, as lines of text. Pure.
//
// It lists what was charted and counts time. It says nothing about what to do next beyond the
// template's own next step.
import {
  caseTimers,
  doseTotals,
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
  type CaseRecord,
  type CaseTemplate,
  type DrugMark,
} from '@firstline/shared/anesthesia';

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
  nowMs: number;
}): RunningNow {
  const { anesCase, template, record, drugs, nowMs } = input;
  const timers = caseTimers(record, nowMs);
  const now: string[] = [];
  if (anesCase.technique) now.push(`Technique: ${anesCase.technique}`);
  if (timers.sinceStartMs !== null) {
    now.push(timers.endMs === null ? `${formatElapsed(timers.sinceStartMs)} since anesthesia start` : `Anesthesia ended after ${formatElapsed(timers.sinceStartMs)}`);
  } else {
    now.push('Anesthesia start not charted yet');
  }
  const last = latest(record.readings);
  now.push(last ? `Last round ${formatClock(last.happenedAt)}: ${lastReadingLine(last)}` : 'No round yet');
  if (roundsExpected(anesCase.staffingMode) && timers.nextRoundInMs !== null && timers.nextRoundInMs >= 0) {
    now.push(`Next round in ${formatElapsed(timers.nextRoundInMs)}`);
  }
  if (timers.sinceSpinalMs !== null) now.push(`${formatElapsed(timers.sinceSpinalMs)} since the spinal`);
  if (timers.tourniquetUpMs !== null) now.push(`Tourniquet up ${formatElapsed(timers.tourniquetUpMs)}`);
  const next = nextStep(template, record, anesCase.skippedSteps);
  if (next) now.push(`Next step: ${stepLabel(next)}`);

  const totals = doseTotals(record.doses).map((d) => `${d.drug} ${totalText(d)}`);
  const fluids = fluidTotals(record.fluids);
  for (const k of FLUID_KINDS) if (fluids[k.key] > 0) totals.push(`${k.total} ${formatAmount(fluids[k.key])} ml`);

  return {
    now,
    reminders: reminders({ mode: anesCase.staffingMode, template, record, drugs, nowMs }).map((r) => r.text),
    totals,
  };
}
