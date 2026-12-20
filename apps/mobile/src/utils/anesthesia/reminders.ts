// apps/mobile/src/utils/anesthesia/reminders.ts
// The quiet chips on the "now" view. A reminder comes from a timer or from something not
// charted yet, never from a reading and never from a dose (plan D9). No sound, no alarm.
import { drugByKey, type CaseTemplate } from './catalog';
import { formatElapsed, toMs } from './clock';
import { active } from './entries';
import { stepTimes } from './steps';
import { caseTimers } from './timers';
import type { CaseDose, CaseRecord, ReminderKey, StaffingMode } from './types';

export interface Reminder {
  key: ReminderKey;
  text: string;
}

export function isAntibioticDose(dose: Pick<CaseDose, 'drugKey'>): boolean {
  return drugByKey(dose.drugKey)?.antibiotic === true;
}

/** True when an antibiotic dose that counts was charted at or before `beforeMs` (or at all). */
export function antibioticCharted(record: CaseRecord, beforeMs?: number | null): boolean {
  return active(record.doses).some((d) => {
    if (!isAntibioticDose(d)) return false;
    if (beforeMs === null || beforeMs === undefined) return true;
    const at = toMs(d.happenedAt);
    return at !== null && at <= beforeMs;
  });
}

/** Rounds are optional in a local-only case, so nothing reminds about them there. */
export function roundsExpected(mode: StaffingMode): boolean {
  return mode !== 'local_only';
}

export function reminders(input: {
  mode: StaffingMode;
  template: Pick<CaseTemplate, 'reminders'>;
  record: CaseRecord;
  nowMs: number;
}): Reminder[] {
  const { mode, template, record, nowMs } = input;
  const out: Reminder[] = [];
  const timers = caseTimers(record, nowMs);
  if (timers.startMs === null || timers.endMs !== null) return out;

  if (
    template.reminders.includes('round_overdue') &&
    roundsExpected(mode) &&
    timers.nextRoundInMs !== null &&
    timers.nextRoundInMs < 0
  ) {
    out.push({ key: 'round_overdue', text: `Round overdue by ${formatElapsed(-timers.nextRoundInMs)}` });
  }

  if (template.reminders.includes('antibiotic_before_incision') && !antibioticCharted(record)) {
    const incised = stepTimes(record).incision !== undefined;
    out.push({
      key: 'antibiotic_before_incision',
      text: incised ? 'No antibiotic charted' : 'Antibiotic not charted yet',
    });
  }
  return out;
}
