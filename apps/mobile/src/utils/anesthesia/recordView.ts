// apps/mobile/src/utils/anesthesia/recordView.ts
// The record as the Summary reads it top to bottom: one line per entry, oldest first, with the
// marks the synced record adds. Pure.
//
//   "Not on the server"       the server refused the entry; it is kept on this phone
//   "Waiting to sync"         charted here, not yet stored by the server
//   "Late entry"              entered after the case was signed (an addendum)
//   "Corrects an earlier entry"
//
// The lines of the five entry tables come from @firstline/shared/anesthesia (recordLines). This
// file adds the notes after, the controlled-drug log, and the events the server writes when
// charting changes hands, which it words itself ("B took over charting from A").
import {
  entryTimeLabel,
  handoffEntryLine,
  infusionStepLine,
  isStruck,
  recordLines,
  toMs,
  type CaseRecord,
  type EntryBase,
} from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import type { MarkerOfPerson } from '@firstline/shared/my-cases';
import { recoveryNoteLine } from './after';
import { said, screenReader } from './reader';
import { controlledEntryText } from './controlledDrugs';
import type { EntryExtras, PhoneControlledDrug, PhoneEntryTable, PhoneEvent, PhoneHandoff, PhoneInfusionStep } from './rows';
import { unsentMark, type UnsentChange } from './unsent';

export interface PhoneLine {
  id: string;
  /** Which table the entry is in. `charting`: written by the server, not an entry to strike. */
  table: PhoneEntryTable | 'charting';
  happenedAt: string;
  time: string;
  text: string;
  by: string;
  struck: boolean;
  struckNote: string | null;
  marks: string[];
  /** True while the server does not have the entry (waiting, or refused). */
  notOnServer: boolean;
  /** True for a note that a struck entry can be replaced by (not a late one). Its text is in the screen's language. */
  note?: boolean;
}

export const WAITING_TO_SYNC = 'Waiting to sync';
export const LATE_ENTRY = 'Late entry';
export const CORRECTION = 'Corrects an earlier entry';

type Marked = Pick<EntryBase, 'id'> & Partial<EntryExtras>;

function marksOf(e: Marked, unsent: ReadonlyMap<string, UnsentChange>): { marks: string[]; notOnServer: boolean } {
  const marks: string[] = [];
  const held = unsent.get(e.id);
  if (held) marks.push(unsentMark(held.code));
  else if (e.receivedAt === null) marks.push(said(WAITING_TO_SYNC));
  if (e.addendum) marks.push(said(LATE_ENTRY));
  if (e.replaces) marks.push(said(CORRECTION));
  return { marks, notOnServer: !!held || e.receivedAt === null };
}

function struckNoteOf(e: Pick<EntryBase, 'status' | 'struckAt' | 'struckByName'>): string | null {
  if (!isStruck(e)) return null;
  const time = e.struckAt ? entryTimeLabel(e.struckAt, e.struckAt, screenReader()) : null;
  if (e.struckByName) {
    return time ? t('Struck through by {name} at {time}', { name: e.struckByName, time }) : t('Struck through by {name}', { name: e.struckByName });
  }
  return time ? t('Struck through by someone at {time}', { time }) : t('Struck through by someone');
}

export function phoneRecordLines(input: {
  record: CaseRecord;
  afterNotes?: readonly PhoneEvent[];
  controlledDrugs?: readonly PhoneControlledDrug[];
  chartingEvents?: readonly PhoneEvent[];
  /** Round 2: each step of a drip is a line of its own, in the web record's words. */
  infusionSteps?: readonly PhoneInfusionStep[];
  /** Round 2: where the patient went and who took over. */
  handoffs?: readonly PhoneHandoff[];
  /** The markers of the case's mission, for a lead's label after a receiver's name. */
  leads?: readonly MarkerOfPerson[] | null;
  unsent?: ReadonlyMap<string, UnsentChange>;
}): PhoneLine[] {
  const { record, afterNotes = [], controlledDrugs = [], chartingEvents = [], unsent = new Map() } = input;
  const extras = new Map<string, Marked>();
  for (const list of [record.events, record.doses, record.fluids, record.readings, record.checklists]) {
    for (const e of list as readonly Marked[]) extras.set(e.id, e);
  }

  // A note is told by its kind, not by its words: the line is in the screen's language.
  const typedNotes = new Map<string, string>();
  for (const e of record.events) if (e.kind === 'note' && (e.detail ?? '').trim() !== '') typedNotes.set(e.id, (e.detail ?? '').trimEnd());
  const reader = screenReader();

  const lines: PhoneLine[] = recordLines(record, reader).map((l) => {
    const source = extras.get(l.id) ?? { id: l.id };
    const typed = l.table === 'events' ? typedNotes.get(l.id) : undefined;
    const late = typed !== undefined && !!source.addendum;
    return { ...l, text: late ? t('Late note: {text}', { text: typed }) : l.text, ...marksOf(source, unsent), note: typed !== undefined && !late };
  });

  const own = (table: PhoneLine['table'], e: EntryBase & Partial<EntryExtras>, text: string): PhoneLine => ({
    id: e.id,
    table,
    happenedAt: e.happenedAt,
    time: entryTimeLabel(e.happenedAt, e.enteredAt, reader),
    text,
    by: e.authorName,
    struck: isStruck(e),
    struckNote: struckNoteOf(e),
    ...marksOf(e, unsent),
  });

  for (const e of afterNotes) lines.push(own('events', e, recoveryNoteLine(e)));
  for (const e of controlledDrugs) lines.push(own('controlledDrugs', e, t('Controlled drug log. {entry}', { entry: controlledEntryText(e) })));
  for (const e of input.infusionSteps ?? []) lines.push(own('infusionSteps', e, infusionStepLine(e)));
  for (const e of input.handoffs ?? []) lines.push(own('handoffs', e, handoffEntryLine(e, input.leads)));
  for (const e of chartingEvents) {
    // The server's own event: its sentence is the line, and it is on the server by definition.
    lines.push({ ...own('charting', e, chartingEventShown(e.detail)), marks: [], notOnServer: false });
  }

  return lines
    .map((l, i) => ({ l, i, ms: toMs(l.happenedAt) ?? 0 }))
    .sort((a, b) => a.ms - b.ms || a.i - b.i)
    .map((x) => x.l);
}

/**
 * The server's sentence for a change of who is charting, as the screen shows it. What is stored
 * is English always ("A handed charting to B", "B took over charting from A"); the names are
 * values and stay as written. A sentence in another shape comes back as stored.
 */
export function chartingEventShown(detail: string | null | undefined): string {
  const stored = detail?.trim() ?? '';
  if (!stored) return t('Charting changed hands');
  const handed = /^(.+) handed charting to (.+)$/.exec(stored);
  if (handed) return t('{from} handed charting to {to}', { from: handed[1], to: handed[2] });
  const took = /^(.+) took over charting from (.+)$/.exec(stored);
  if (took) return t('{name} took over charting from {from}', { name: took[1], from: took[2] });
  return stored;
}

/** Which forms can chart the replacement of a struck entry. Steps and pauses are charted again from Now. */
export type ReplaceForm = 'round' | 'dose' | 'fluid' | 'note';

export function replaceFormFor(line: Pick<PhoneLine, 'table' | 'text' | 'note'>): ReplaceForm | null {
  if (line.table === 'readings') return 'round';
  if (line.table === 'doses') return 'dose';
  if (line.table === 'fluids') return 'fluid';
  // `note` is set on a line of the record; a line made elsewhere is told by the record's English.
  if (line.table === 'events' && (line.note ?? line.text.startsWith('Note: '))) return 'note';
  return null;
}
