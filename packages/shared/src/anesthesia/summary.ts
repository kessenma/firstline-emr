// packages/shared/src/anesthesia/summary.ts
// The record read top to bottom: every entry as one line, oldest first. Struck entries stay in
// the list (plan D8) and are marked so the screen can draw them struck through.
import type { I18n } from '../i18n';
import { fluidLabel, STEP_LABELS } from './catalog';
import { pauseByKey, pauseSummary } from './checklist';
import { entryTimeLabel, toMs } from './clock';
import { isStruck } from './entries';
import { RECORD_ENGLISH, i18nFor } from './reader';
import { formatAmount } from './totals';
import type {
  CaseChecklist,
  CaseDose,
  CaseEvent,
  CaseFluid,
  CaseReading,
  CaseRecord,
  EntryBase,
  StepKind,
} from './types';

export type EntryTable = 'events' | 'doses' | 'fluids' | 'readings' | 'checklists';

export interface RecordLine {
  id: string;
  table: EntryTable;
  happenedAt: string;
  /** "14:05", or "14:05, typed 14:31" for a late entry. */
  time: string;
  text: string;
  /** Who typed it. */
  by: string;
  struck: boolean;
  /** "Struck by Dr X at 14:40", when struck. */
  struckNote: string | null;
}

/** "Ketamine 50 mg IV": a dose as read back and as written on the record. */
export function doseText(d: Pick<CaseDose, 'drug' | 'dose' | 'unit' | 'route'>): string {
  const route = d.route ? ` ${d.route}` : '';
  return `${d.drug.trim()} ${formatAmount(d.dose)} ${d.unit.trim()}${route}`;
}

/**
 * What a dose line says after the dose itself: the strength, or the working when the dose was
 * entered as a volume and a strength, and "with epinephrine".
 */
export function doseDetail(
  d: {
    strength?: string | null;
    volumeMl?: number | null;
    mgPerMl?: number | null;
    withEpinephrine?: boolean;
  },
  i18n: I18n = RECORD_ENGLISH,
): string {
  const { t, value } = i18nFor(i18n);
  const parts: string[] = [];
  if (d.volumeMl != null && d.strength) {
    const perMl = d.mgPerMl != null && !d.strength.includes('mg/mL') ? ` (${formatAmount(d.mgPerMl)} mg/mL)` : '';
    parts.push(value(`${formatAmount(d.volumeMl)} mL × ${d.strength}${perMl}`));
  } else if (d.strength) parts.push(t('strength {strength}', { strength: d.strength }));
  if (d.withEpinephrine) parts.push(t('with epinephrine'));
  return parts.join(' · ');
}

export function doseLine(d: CaseDose, i18n: I18n = RECORD_ENGLISH): string {
  const { t, value } = i18nFor(i18n);
  // The dose itself is never translated or reordered: drug, amount, unit, route.
  const parts = [value(doseText(d))];
  const detail = doseDetail(d, i18n);
  if (detail) parts.push(detail);
  if (d.calledOutBy) parts.push(t('called out by {name}', { name: d.calledOutBy }));
  if (d.readBack) parts.push(t('read back'));
  return parts.join(' · ');
}

export function eventLine(e: CaseEvent, i18n: I18n = RECORD_ENGLISH): string {
  const { t, word, value } = i18nFor(i18n);
  if (e.kind === 'note') return t('Note: {text}', { text: e.detail ?? '' }).trim();
  if (e.kind === 'help_called') return t('Call for help');
  const label = word(STEP_LABELS[e.kind as StepKind] ?? e.kind);
  return e.detail ? `${label}: ${value(e.detail)}` : label;
}

export function fluidLine(f: CaseFluid, i18n: I18n = RECORD_ENGLISH): string {
  const { word, value } = i18nFor(i18n);
  const what = f.label ? ` (${value(f.label)})` : '';
  return `${word(fluidLabel(f.kind))} ${value(`${formatAmount(f.volumeMl)} ml`)}${what}`;
}

export function readingLine(r: CaseReading, i18n: I18n = RECORD_ENGLISH): string {
  const { t } = i18nFor(i18n);
  const parts: string[] = [];
  if (r.pulse !== null) parts.push(t('pulse {value}', { value: formatAmount(r.pulse) }));
  if (r.systolic !== null || r.diastolic !== null) {
    parts.push(t('BP {value}', { value: `${r.systolic !== null ? formatAmount(r.systolic) : '?'}/${r.diastolic !== null ? formatAmount(r.diastolic) : '?'}` }));
  }
  if (r.spo2 !== null) parts.push(t('SpO2 {value}', { value: formatAmount(r.spo2) }));
  if (r.etco2 !== null) parts.push(t('EtCO2 {value}', { value: formatAmount(r.etco2) }));
  if (r.respiration !== null) parts.push(t('resp {value}', { value: formatAmount(r.respiration) }));
  if (r.temperature !== null) parts.push(t('temp {value}', { value: formatAmount(r.temperature) }));
  if (r.respondsToVoice === 'yes') parts.push(t('responds to voice: yes'));
  else if (r.respondsToVoice === 'no') parts.push(t('responds to voice: no'));
  else if (r.respondsToVoice) parts.push(t('responds to voice: {answer}', { answer: r.respondsToVoice }));
  return t('Round: {readings}', { readings: parts.join(' · ') });
}

export function checklistLine(c: CaseChecklist, i18n: I18n = RECORD_ENGLISH): string {
  const pause = pauseByKey(c.pause);
  return `${i18nFor(i18n).word(pause.title)}: ${pauseSummary(pause, c.answers, i18n)}`;
}

function struckNoteOf(e: EntryBase, i18n: I18n): string {
  const { t } = i18nFor(i18n);
  const time = e.struckAt ? entryTimeLabel(e.struckAt, e.struckAt, i18n) : null;
  if (e.struckByName) {
    return time ? t('Struck through by {name} at {time}', { name: e.struckByName, time }) : t('Struck through by {name}', { name: e.struckByName });
  }
  return time ? t('Struck through by someone at {time}', { time }) : t('Struck through by someone');
}

/** One entry as a line of the record, for any of its tables. */
export function lineOfEntry<T extends string>(
  table: T,
  e: EntryBase,
  text: string,
  i18n: I18n = RECORD_ENGLISH,
): Omit<RecordLine, 'table'> & { table: T } {
  const struck = isStruck(e);
  return {
    id: e.id,
    table,
    happenedAt: e.happenedAt,
    time: entryTimeLabel(e.happenedAt, e.enteredAt, i18n),
    text,
    by: e.authorName,
    struck,
    struckNote: struck ? struckNoteOf(e, i18n) : null,
  };
}

const line = (table: EntryTable, e: EntryBase, text: string, i18n: I18n): RecordLine => lineOfEntry(table, e, text, i18n);

/**
 * Every entry on the record, struck ones included, oldest first. In the record's own English
 * unless a reader is given (reader.ts).
 */
export function recordLines(record: CaseRecord, i18n: I18n = RECORD_ENGLISH): RecordLine[] {
  const lines: RecordLine[] = [
    ...record.events.map((e) => line('events', e, eventLine(e, i18n), i18n)),
    ...record.doses.map((d) => line('doses', d, doseLine(d, i18n), i18n)),
    ...record.fluids.map((f) => line('fluids', f, fluidLine(f, i18n), i18n)),
    ...record.readings.map((r) => line('readings', r, readingLine(r, i18n), i18n)),
    ...record.checklists.map((c) => line('checklists', c, checklistLine(c, i18n), i18n)),
  ];
  return lines
    .map((l, i) => ({ l, i, ms: toMs(l.happenedAt) ?? 0 }))
    .sort((a, b) => a.ms - b.ms || a.i - b.i)
    .map((x) => x.l);
}
