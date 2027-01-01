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
import type { MarkerOfPerson } from '@firstline/shared/my-cases';
import { recoveryNoteLine } from './after';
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
}

export const WAITING_TO_SYNC = 'Waiting to sync';
export const LATE_ENTRY = 'Late entry';
export const CORRECTION = 'Corrects an earlier entry';

type Marked = Pick<EntryBase, 'id'> & Partial<EntryExtras>;

function marksOf(e: Marked, unsent: ReadonlyMap<string, UnsentChange>): { marks: string[]; notOnServer: boolean } {
  const marks: string[] = [];
  const held = unsent.get(e.id);
  if (held) marks.push(unsentMark(held.code));
  else if (e.receivedAt === null) marks.push(WAITING_TO_SYNC);
  if (e.addendum) marks.push(LATE_ENTRY);
  if (e.replaces) marks.push(CORRECTION);
  return { marks, notOnServer: !!held || e.receivedAt === null };
}

function struckNoteOf(e: Pick<EntryBase, 'status' | 'struckAt' | 'struckByName'>): string | null {
  if (!isStruck(e)) return null;
  return `Struck through by ${e.struckByName ?? 'someone'}${e.struckAt ? ` at ${entryTimeLabel(e.struckAt, e.struckAt)}` : ''}`;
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

  const lines: PhoneLine[] = recordLines(record).map((l) => {
    const source = extras.get(l.id) ?? { id: l.id };
    const late = l.table === 'events' && source.addendum && l.text.startsWith('Note: ');
    return { ...l, text: late ? `Late note: ${l.text.slice('Note: '.length)}` : l.text, ...marksOf(source, unsent) };
  });

  const own = (table: PhoneLine['table'], e: EntryBase & Partial<EntryExtras>, text: string): PhoneLine => ({
    id: e.id,
    table,
    happenedAt: e.happenedAt,
    time: entryTimeLabel(e.happenedAt, e.enteredAt),
    text,
    by: e.authorName,
    struck: isStruck(e),
    struckNote: struckNoteOf(e),
    ...marksOf(e, unsent),
  });

  for (const e of afterNotes) lines.push(own('events', e, recoveryNoteLine(e)));
  for (const e of controlledDrugs) lines.push(own('controlledDrugs', e, `Controlled drug log. ${controlledEntryText(e)}`));
  for (const e of input.infusionSteps ?? []) lines.push(own('infusionSteps', e, infusionStepLine(e)));
  for (const e of input.handoffs ?? []) lines.push(own('handoffs', e, handoffEntryLine(e, input.leads)));
  for (const e of chartingEvents) {
    // The server's own event: its sentence is the line, and it is on the server by definition.
    lines.push({ ...own('charting', e, e.detail?.trim() || 'Charting changed hands'), marks: [], notOnServer: false });
  }

  return lines
    .map((l, i) => ({ l, i, ms: toMs(l.happenedAt) ?? 0 }))
    .sort((a, b) => a.ms - b.ms || a.i - b.i)
    .map((x) => x.l);
}

/** Which forms can chart the replacement of a struck entry. Steps and pauses are charted again from Now. */
export type ReplaceForm = 'round' | 'dose' | 'fluid' | 'note';

export function replaceFormFor(line: Pick<PhoneLine, 'table' | 'text'>): ReplaceForm | null {
  if (line.table === 'readings') return 'round';
  if (line.table === 'doses') return 'dose';
  if (line.table === 'fluids') return 'fluid';
  if (line.table === 'events' && line.text.startsWith('Note: ')) return 'note';
  return null;
}
