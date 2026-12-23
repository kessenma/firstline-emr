// packages/shared/src/anesthesia/reminders.ts
// The quiet chips on the "now" view. A reminder comes from a timer or from something not
// charted yet, never from a reading and never from a dose (plan D9). No sound, no alarm.
import { isAntibioticKey, type CaseTemplate, type DrugMark } from './catalog';
import { formatElapsed, toMs } from './clock';
import type { I18n } from '../i18n';
import { active } from './entries';
import { RECORD_ENGLISH, i18nFor } from './reader';
import { stepTimes } from './steps';
import { caseTimers } from './timers';
import type { CaseDose, CaseRecord, ReminderKey, StaffingMode } from './types';

export interface Reminder {
  key: ReminderKey;
  text: string;
}

/**
 * True for a dose charted from a drug the list in use marks as an antibiotic: the built-in
 * "Antibiotic" button, or a drug the organization marked on its own list. A dose typed free has
 * no key, so the app cannot know what it was and does not count it.
 */
export function isAntibioticDose(dose: Pick<CaseDose, 'drugKey'>, drugs: readonly DrugMark[]): boolean {
  return isAntibioticKey(dose.drugKey, drugs);
}

/**
 * True when a dose marked as an antibiotic was charted at or before `beforeMs` (or at all).
 * `drugs` is the drug list in use (drugListInUse in catalog.ts).
 */
export function antibioticCharted(record: CaseRecord, drugs: readonly DrugMark[], beforeMs?: number | null): boolean {
  return active(record.doses).some((d) => {
    if (!isAntibioticDose(d, drugs)) return false;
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
  /** The drug list in use: the organization's when it has one, else the built-in drafts. */
  drugs: readonly DrugMark[];
  nowMs: number;
}, i18n: I18n = RECORD_ENGLISH): Reminder[] {
  const { t } = i18nFor(i18n);
  const { mode, template, record, drugs, nowMs } = input;
  const out: Reminder[] = [];
  const timers = caseTimers(record, nowMs);
  if (timers.startMs === null || timers.endMs !== null) return out;

  if (
    template.reminders.includes('round_overdue') &&
    roundsExpected(mode) &&
    timers.nextRoundInMs !== null &&
    timers.nextRoundInMs < 0
  ) {
    out.push({ key: 'round_overdue', text: t('Round overdue by {time}', { time: formatElapsed(-timers.nextRoundInMs) }) });
  }

  if (template.reminders.includes('antibiotic_before_incision') && !antibioticCharted(record, drugs)) {
    const incised = stepTimes(record).incision !== undefined;
    out.push({
      key: 'antibiotic_before_incision',
      text: incised ? t('No antibiotic charted') : t('Antibiotic not charted yet'),
    });
  }
  return out;
}
