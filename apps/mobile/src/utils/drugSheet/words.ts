// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/utils/drugSheet/words.ts
// The words of a mission's drugs sheet on the phone (docs/features/anesthesia/
// drugs-on-a-mission, phase DR3). They are the web page's, letter for letter and in the same
// order (apps/web/components/anesthesia-drugs/MissionDrugSheetView.tsx and
// MissionDrugSheetPage.tsx), so one row of the translators' list serves both apps; a test
// reads the web's files and holds them equal (utils/__tests__/drugSheetWords.test.ts).
//
// The ONE thing worked out of the sheet's numbers is asked of the shared `shortBy` (D13), here
// and nowhere else on the phone: the line "short by N <unit>" with the age of both numbers.
// Everything else draws what a person typed: a number as its own digits with the row's unit
// beside it, an age as text in the same type whatever it is. Nothing is coloured, marked or
// ordered by a value or by its age.
//
// Never translated: a drug's name, a strength, a unit, a note, a person's name, and a sentence
// the server sent.
import {
  SHEET_NEEDED_NUMBER_MESSAGE,
  SHEET_NUMBER_MESSAGE,
  SHEET_NUMBER_NEEDS_UNIT_MESSAGE,
  SHEET_ON_SITE_NUMBER_MESSAGE,
  SHEET_READ_ONLY,
  agoWords,
  partStamp,
  shortBy,
  type DrugSheetChange,
  type DrugSheetRow,
  type SheetFilter,
  type SheetPart,
} from '@firstline/shared/anesthesia';
import { currentI18n, msg, t, type MessageDescriptor } from '@firstline/shared/i18n';
import type { DraftQuestion } from './form';
import type { SaidNote } from './rows';

export function onSiteWord(value: unknown): string {
  if (value === 'yes') return t('Yes');
  if (value === 'no') return t('No');
  return t('Not known');
}

export function filterWord(filter: SheetFilter): string {
  if (filter === 'needed') return t('Needed');
  if (filter === 'needed_not_on_site') return t('Needed, not on site');
  if (filter === 'short') return t('Short');
  return t('All');
}

export function partWord(part: SheetPart): string {
  if (part === 'on_site') return t('On site');
  if (part === 'needed') return t('Needed');
  return t('Row');
}

/** A part's values as plain words, exactly as stored: "Yes · 20 ampoules · in the cupboard". */
export function partValueWords(part: SheetPart, values: Record<string, unknown> | null | undefined): string {
  const v = values ?? {};
  const said = (x: unknown) => (x === null || x === undefined || x === '' ? null : String(x));
  const unit = said(v.unit);
  const pieces: (string | null)[] = [];
  if (part === 'on_site') {
    pieces.push(onSiteWord(v.onSite));
    if (said(v.amount)) pieces.push(unit ? `${said(v.amount)} ${unit}` : said(v.amount));
    pieces.push(said(v.amountNote));
  } else if (part === 'needed') {
    pieces.push(v.needed === true ? t('Needed') : t('Not needed'));
    if (said(v.neededAmount)) pieces.push(unit ? `${said(v.neededAmount)} ${unit}` : said(v.neededAmount));
    pieces.push(said(v.neededNote));
  } else {
    if ('name' in v) pieces.push([said(v.name), said(v.strength)].filter(Boolean).join(' '));
    if (typeof v.copiedFrom === 'string') pieces.push(t('copied from {mission}', { mission: v.copiedFrom }));
    if (v.fromList === true) pieces.push(t('from the drug list'));
    if ('amountUnit' in v) pieces.push(said(v.amountUnit) ? t('unit: {unit}', { unit: String(v.amountUnit) }) : t('no unit'));
    if ('note' in v) pieces.push(said(v.note) ?? t('no note'));
  }
  // A number taken off the row because its unit was changed: the line says so, in words.
  if ('unitChangedTo' in v) pieces.push(said(v.unitChangedTo) ? t('number cleared: the unit is now {unit}', { unit: String(v.unitChangedTo) }) : t('number cleared: the row has no unit now'));
  return pieces.filter((p): p is string => !!p).join(' · ');
}

/** A part of a row as it is drawn in the list. */
export function rowPartWords(row: DrugSheetRow, part: 'on_site' | 'needed'): string {
  return partValueWords(part, { ...row, unit: row.amountUnit });
}

/** Who typed a value and how long ago: "Omar · 6 days ago". The same words whatever the age. */
export function stampWords(byName: string | null, at: string | null, now: Date): string | null {
  if (!at) return null;
  const ago = agoWords(at, now, currentI18n());
  return byName ? `${byName} · ${ago}` : ago;
}

export function rowStampWords(row: DrugSheetRow, part: SheetPart, now: Date): string | null {
  const stamp = partStamp(row, part);
  return stampWords(stamp.byName, stamp.at, now);
}

/**
 * The one line the app works out (D13), asked of the shared function: how many more are needed
 * than are on site, on this row, with the age of both numbers. Null where it gives nothing.
 */
export function shortByWords(row: DrugSheetRow, now: Date): string | null {
  const n = shortBy(row);
  if (n === null) return null;
  const i18n = currentI18n();
  const unit = row.amountUnit ?? '';
  return row.neededAt && row.onSiteAt
    ? t('short by {n} {unit} · needed typed {neededAge}, on site typed {onSiteAge}', { n: String(n), unit, neededAge: agoWords(row.neededAt, now, i18n), onSiteAge: agoWords(row.onSiteAt, now, i18n) })
    : t('short by {n} {unit}', { n: String(n), unit });
}

/** One line of the day's clashes, as the web's history line says it. */
export interface ChangeWords {
  head: string;
  /** "Before: …" for a kept change, "Stands: …" for one that was not kept. */
  was: string | null;
  stamp: string | null;
  /** Said when the device's time was not used. */
  clock: string | null;
}

export function changeWords(change: DrugSheetChange, now: Date): ChangeWords {
  const before = change.before;
  const was = before ? partValueWords(change.part, before) : null;
  const wasBy = typeof before?.byName === 'string' ? before.byName : null;
  const unseen = before?.unseen === true;
  let head = `${partWord(change.part)}: ${partValueWords(change.part, change.after)}`;
  if (!change.kept) head += ` (${t('not kept: an entry typed later stands')})`;
  if (change.kept && unseen) head += ` (${t('typed while someone else had changed it')})`;
  return {
    head,
    was: was === null ? null : `${change.kept ? t('Before') : t('Stands')}: ${was}${wasBy ? ` · ${wasBy}` : ''}`,
    stamp: stampWords(change.byName, change.typedAt ?? change.at, now),
    clock: change.typedAt === null ? t("The device's clock was ahead, so the time it arrived is shown.") : null,
  };
}

/**
 * What the screen says about a change of this phone the server did not store. A refusal is the
 * server's own sentence, as it came. What was typed is said after it, to be typed again.
 */
export function saidNoteLines(note: SaidNote): string[] {
  const part = partWord(note.part);
  const typed = t('You typed: {value}', { value: partValueWords(note.part, { ...note.typed.values, unit: note.typed.unit }) });
  if (note.kind === 'unit_changed') {
    return [
      note.unit
        ? t('{part}: the unit of this row is now {unit}. Your number was not stored. Type it again in that unit. What you typed is in the history.', { part, unit: note.unit })
        : t('{part}: this row has no unit any more. Your number was not stored. What you typed is in the history.', { part }),
      typed,
    ];
  }
  return [t('Not saved on the server'), ...(note.message ? [note.message] : []), typed];
}

/** The form's question before it takes a typed number away. */
export function questionWords(question: DraftQuestion): string {
  if (question === 'unit') return t('Changing the unit clears both numbers of this row. The history keeps them. Change the unit?');
  if (question === 'on_site') return t('A number on site goes with Yes only. Clear the number?');
  return t('A needed number goes with the Needed tick. Clear the number?');
}

/** Said when a save could not be written on this phone. The web page's sentence for the same. */
export const SHEET_SAVE_FAILED = 'Could not save. What you typed is still here.';

/**
 * The sentences kept in constants, which the phone draws through `said()`
 * (utils/anesthesia/reader.ts). Each is written out once more here for the translators' list;
 * a test holds this list against the constants. The line naming who keeps the sheet
 * (`SHEET_KEEPERS_WORDS`) is not here: it names a mission's mark, which is spelt in one shared
 * file only, and is drawn as that file gives it.
 */
export const SHEET_SENTENCES: readonly MessageDescriptor[] = [
  msg('You can read this sheet. Only the people who keep it can change it.'),
  msg('A number is a whole number from 1 to 999999, typed in digits. Anything else goes in the note.'),
  msg("A number needs the row's count unit. Choose the unit first."),
  msg('A number on site goes with Yes only.'),
  msg('A needed number goes with the Needed tick.'),
  msg('Could not save. What you typed is still here.'),
];

/** The constants the list above writes out, in the same order. */
export const SHEET_SENTENCE_CONSTANTS: readonly string[] = [
  SHEET_READ_ONLY,
  SHEET_NUMBER_MESSAGE,
  SHEET_NUMBER_NEEDS_UNIT_MESSAGE,
  SHEET_ON_SITE_NUMBER_MESSAGE,
  SHEET_NEEDED_NUMBER_MESSAGE,
  SHEET_SAVE_FAILED,
];
