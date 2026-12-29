// packages/shared/src/anesthesia/summary.ts
// The record read top to bottom: every entry as one line, oldest first. Struck entries stay in
// the list (plan D8) and are marked so the screen can draw them struck through.
import { fluidLabel, STEP_LABELS } from './catalog';
import { pauseByKey, pauseSummary } from './checklist';
import { entryTimeLabel, toMs } from './clock';
import { isStruck } from './entries';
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
export function doseDetail(d: {
  strength?: string | null;
  volumeMl?: number | null;
  mgPerMl?: number | null;
  withEpinephrine?: boolean;
}): string {
  const parts: string[] = [];
  if (d.volumeMl != null && d.strength) {
    const perMl = d.mgPerMl != null && !d.strength.includes('mg/mL') ? ` (${formatAmount(d.mgPerMl)} mg/mL)` : '';
    parts.push(`${formatAmount(d.volumeMl)} mL × ${d.strength}${perMl}`);
  } else if (d.strength) parts.push(`strength ${d.strength}`);
  if (d.withEpinephrine) parts.push('with epinephrine');
  return parts.join(' · ');
}

export function doseLine(d: CaseDose): string {
  const parts = [doseText(d)];
  const detail = doseDetail(d);
  if (detail) parts.push(detail);
  if (d.calledOutBy) parts.push(`called out by ${d.calledOutBy}`);
  if (d.readBack) parts.push('read back');
  return parts.join(' · ');
}

export function eventLine(e: CaseEvent): string {
  if (e.kind === 'note') return `Note: ${e.detail ?? ''}`.trim();
  if (e.kind === 'help_called') return 'Call for help';
  const label = STEP_LABELS[e.kind as StepKind] ?? e.kind;
  return e.detail ? `${label}: ${e.detail}` : label;
}

export function fluidLine(f: CaseFluid): string {
  const what = f.label ? ` (${f.label})` : '';
  return `${fluidLabel(f.kind)} ${formatAmount(f.volumeMl)} ml${what}`;
}

export function readingLine(r: CaseReading): string {
  const parts: string[] = [];
  if (r.pulse !== null) parts.push(`pulse ${formatAmount(r.pulse)}`);
  if (r.systolic !== null || r.diastolic !== null) {
    parts.push(`BP ${r.systolic !== null ? formatAmount(r.systolic) : '?'}/${r.diastolic !== null ? formatAmount(r.diastolic) : '?'}`);
  }
  if (r.spo2 !== null) parts.push(`SpO2 ${formatAmount(r.spo2)}`);
  if (r.etco2 !== null) parts.push(`EtCO2 ${formatAmount(r.etco2)}`);
  if (r.respiration !== null) parts.push(`resp ${formatAmount(r.respiration)}`);
  if (r.temperature !== null) parts.push(`temp ${formatAmount(r.temperature)}`);
  if (r.respondsToVoice) parts.push(`responds to voice: ${r.respondsToVoice}`);
  return `Round: ${parts.join(' · ')}`;
}

export function checklistLine(c: CaseChecklist): string {
  const pause = pauseByKey(c.pause);
  return `${pause.title}: ${pauseSummary(pause, c.answers)}`;
}

/** One entry as a line of the record, for any of its tables. */
export function lineOfEntry<T extends string>(table: T, e: EntryBase, text: string): Omit<RecordLine, 'table'> & { table: T } {
  const struck = isStruck(e);
  return {
    id: e.id,
    table,
    happenedAt: e.happenedAt,
    time: entryTimeLabel(e.happenedAt, e.enteredAt),
    text,
    by: e.authorName,
    struck,
    struckNote: struck
      ? `Struck through by ${e.struckByName ?? 'someone'}${e.struckAt ? ` at ${entryTimeLabel(e.struckAt, e.struckAt)}` : ''}`
      : null,
  };
}

const line = (table: EntryTable, e: EntryBase, text: string): RecordLine => lineOfEntry(table, e, text);

/** Every entry on the record, struck ones included, oldest first. */
export function recordLines(record: CaseRecord): RecordLine[] {
  const lines: RecordLine[] = [
    ...record.events.map((e) => line('events', e, eventLine(e))),
    ...record.doses.map((d) => line('doses', d, doseLine(d))),
    ...record.fluids.map((f) => line('fluids', f, fluidLine(f))),
    ...record.readings.map((r) => line('readings', r, readingLine(r))),
    ...record.checklists.map((c) => line('checklists', c, checklistLine(c))),
  ];
  return lines
    .map((l, i) => ({ l, i, ms: toMs(l.happenedAt) ?? 0 }))
    .sort((a, b) => a.ms - b.ms || a.i - b.i)
    .map((x) => x.l);
}
