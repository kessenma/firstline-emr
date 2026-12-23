// apps/mobile/src/utils/anesthesia/reader.ts
// Who reads the anesthesia record on this phone: the person holding it, in the language the
// app is set to.
//
// The shared builders (@firstline/shared/anesthesia) write the record's own English unless
// they are told the reader. A screen passes `screenReader()` as their last argument and gets
// the same lines in its language. What is stored or sent is made without it and stays English.
//
// Whoever reads, these are never translated or reordered: drug names, doses, units, routes,
// times, the page's short marks (C1, AS, IND) and what a person typed.
//
//   recordWord(text)   the screen's word for a word of the record's lists (a step, a monitor,
//                      a technique, a built-in template); anything else comes back as given
//   recordValue(text)  a value with its unit, or typed text: kept whole inside right-to-left text
//   said(text)         one of the fixed sentences kept in constants (`RECORD_SENTENCES`)
import { currentI18n, msg, type I18n, type MessageDescriptor } from '@firstline/shared/i18n';
import { RECORD_WORD_CONTEXT, i18nFor } from '@firstline/shared/anesthesia';
import { shown } from '../../i18n/words';

/** The reader of this phone's screen: the last argument of a shared builder. */
export function screenReader(): I18n {
  return currentI18n();
}

/**
 * The screen's word for a word of the record's lists. The shared list is asked first, then the
 * words only the phone shows (`PHONE_RECORD_WORDS`). A typed reason, a renamed template and a
 * drug name are data: they come back unchanged.
 */
export function recordWord(text: string): string {
  if (!text) return text;
  const word = i18nFor(currentI18n()).word(text);
  return word !== text ? word : shown(text, RECORD_WORD_CONTEXT);
}

/** A value with its unit, or typed text, kept whole and left to right inside right-to-left text. */
export function recordValue(text: string): string {
  return i18nFor(currentI18n()).value(text);
}

/** A fixed sentence kept in a constant, in the screen's language. The constant stays English. */
export function said(text: string): string {
  return shown(text);
}

/**
 * Words of the record that only the phone shows, marked for the list of texts with the
 * record's context. The shared lists keep their English: it is their stored value or key.
 */
export const PHONE_RECORD_WORDS: readonly MessageDescriptor[] = [
  // What a way of staffing means (STAFFING_MODES help).
  msg('Someone trained in anesthesia stays with the patient and charts.', { context: 'anesthesia' }),
  msg('The surgeon directs the anesthetic. Someone else watches the patient and charts.', { context: 'anesthesia' }),
  msg('Local anesthetic by the surgeon, patient awake. A short record.', { context: 'anesthesia' }),
  // The checklist pause: who takes it, and the two paragraphs behind its info button.
  msg('With at least nurse and anaesthetist', { context: 'anesthesia' }),
  msg('With nurse, anaesthetist and surgeon', { context: 'anesthesia' }),
  msg('The checklist is three short pauses the whole team takes together: before the anesthetic, before the cut, and before the patient leaves the room. At each pause one person reads the questions aloud and the team answers.', { context: 'anesthesia' }),
  msg('It exists to catch the few things that are easy to miss when a team is busy: the wrong patient or site, an allergy nobody mentioned, a missing count. Tick what the team confirmed. Anything left unticked stays visible on the record.', { context: 'anesthesia' }),
  // A person's part in the case, on the summary, and a case with no template left.
  msg('Supervising', { context: 'anesthesia' }),
  msg('No template', { context: 'anesthesia' }),
];

/** Fixed sentences the record keeps in constants (tests compare the constants), marked here. */
export const RECORD_SENTENCES: readonly MessageDescriptor[] = [
  // parts.tsx: the question before a form with something in it is closed.
  msg('Close this form?'),
  msg('Leave without saving the note?'),
  msg('What you entered here is not saved yet.'),
  msg('Keep editing'),
  msg('Close without saving'),
  // recordView.ts: marks beside an entry of the record ("Waiting to sync" has its row already).
  msg('Late entry'),
  msg('Corrects an earlier entry'),
  // AnesthesiaCaseScreen, lists.ts, unsent.ts, feature.ts, and the shared rule for an account that may only read.
  msg('Only clinicians can add to an anesthesia record. This account can read it.'),
  msg('This replaces the entry you are striking. Both stay on the record.'),
  msg('Which drugs count differs by country. Your organization sets the marks.'),
  msg('Your organization switched the anesthesia record off. What you chart now stays on this phone, marked "Not on the server". Once an admin switches it on again, tap Send again.'),
  msg('The anesthesia record is switched off for your organization. Nothing recorded is removed. An admin can switch it on under Beta features.'),
  msg('Anesthesia record'),
  // The limit check (LimitCheck.tsx and @firstline/shared/anesthesia localAnestheticLimits.ts).
  msg('Over the limit in your table'),
  msg('A check, not advice. The clinician decides.'),
  msg("No weight: only the table's maximum in mg is checked"),
  msg('It uses the weight on the chart as recorded.'),
  msg('It does not adjust for age, pregnancy, or heart, liver or kidney disease.'),
  msg('It counts only doses charted in this case. It keeps no 24-hour total.'),
  msg('It counts only doses charted in mg, or as a volume and a strength. A dose in another unit is not counted.'),
  msg('It never stops a dose from being saved.'),
  // The frame around Stanford's manual (emergencyManual.ts). The manual, its title and the
  // way Stanford asks to be cited are Stanford's and are never translated.
  msg('Emergency manual'),
  msg("Stanford's manual, unchanged. It is not part of Firstline's anesthesia record or of its Beta review."),
  msg('Credits'),
  msg('Credits and licence'),
  msg('Stanford asks that the manual is cited as:'),
  msg('Open the licence'),
  msg("Open Stanford's site"),
  msg('Both open in the browser and need a connection. The manual itself does not.'),
  msg('Back to the manual'),
];
