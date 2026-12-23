// apps/mobile/src/i18n/words.ts
//
// English labels the phone shows but does not write itself: they live in lists of constants
// (`@firstline/shared/visits`, `@firstline/shared/clinical`, the visit lists of this app) or
// are stored with a reading ("Temperature"). The stored or shared text stays as it is; these
// helpers give the text to draw (docs/features/languages, contract.md → How a string is marked).
//
//   shown(label)             the label in the language in use; a label with no translation
//                            (a lab test's name, anything a person typed) comes back unchanged
//   shownInSentence(label)   the same for the middle of a sentence: English lower-cases it
//                            ("Remove this pulse reading?"), other languages keep the noun
//
// `LISTED_LABELS` marks every such label once so the translation tool gives it a row. A test
// holds the list against the constants it copies.
import { clinicalNumber, currentI18n, getLanguage, msg, t, type MessageDescriptor } from '@firstline/shared/i18n';

/**
 * A stored or shared English label in the language in use. Unknown text comes back as it is.
 * `context` tells two meanings of one English word apart ("Open" a file, an "Open" visit).
 */
export function shown(label: string, context?: string): string {
  if (!label) return label;
  try {
    const opts = context ? { context } : undefined;
    return currentI18n().has(label, opts) ? t(label, undefined, opts) : label;
  } catch {
    return label;
  }
}

// Contexts are the web's (apps/web/lib/i18n/labels.ts), so one meaning has one translation row
// on both apps. A patient's priority is marked plainly there, and so it is here.

/** Context of the words that say what state a visit is in (`STATUS_LABELS`). */
export const VISIT_STATUS = 'visit';

/** Context of how bad an allergy is ("Moderate" alone is a patient's priority). */
export const SEVERITY = 'severity';

/** The label inside a sentence. English output is the lower-cased label, as before. */
export function shownInSentence(label: string): string {
  return getLanguage() === 'en' ? label.toLowerCase() : shown(label);
}

/**
 * A count that is not a clinical value (rows synced, files). English keeps the device's
 * grouping, as before; Arabic and German get plain Latin digits, never the device's own.
 */
export function countShown(n: number): string {
  return getLanguage() === 'en' ? n.toLocaleString() : clinicalNumber(n);
}

/** Every label drawn through `shown()`, marked for the translation tool. Order has no meaning. */
export const LISTED_LABELS: readonly MessageDescriptor[] = [
  // Vital signs (`VITAL_SIGNS` in @firstline/shared/visits).
  msg('Temperature'),
  msg('Pulse'),
  msg('Respiration'),
  msg('Blood pressure'),
  msg('SpO2'),
  msg('Height'),
  msg('Weight'),
  msg('BMI'),
  // Kinds and states of a visit (`CLASS_LABELS`, `STATUS_LABELS`, `VISIT_NOUNS` in visitsLogic).
  msg('In person'),
  msg('Video'),
  msg('Home visit'),
  msg('Field visit'),
  msg('in-person visit'),
  msg('video visit'),
  msg('home visit'),
  msg('field visit'),
  msg('Planned', { context: 'visit' }),
  msg('Open', { context: 'visit' }),
  msg('Finished', { context: 'visit' }),
  msg('Cancelled', { context: 'visit' }),
  msg('Removed', { context: 'visit' }),
  // A patient's status and priority (`PATIENT_STATUS_VALUES`, `PATIENT_PRIORITY_VALUES` in
  // @firstline/shared/patient). The stored value is the English text and stays so.
  msg('Pre-Op / Not Cleared'),
  msg('Pre-Op / Cleared'),
  msg('Peri-Op / In Surgery'),
  msg('Post-Op / In-Patient'),
  msg('Post-Op / Discharged'),
  msg('Not Selected'),
  msg('Routine'),
  msg('Moderate'),
  msg('Urgent'),
  msg('Emergency'),
  // The anesthesia record: its tabs (AnesthesiaCaseScreen). The state of a case ("Signed",
  // "Running", "Planned") is a word of the record: @firstline/shared/anesthesia reader.ts
  // marks it, and utils/anesthesia/reader.ts draws it.
  msg('Watcher'),
  msg('Now'),
  msg('Page'),
  msg('After'),
  msg('Summary'),
  msg('During'),
  msg('Waiting to sync'),
  // A person's gender as stored (profile and patient details).
  msg('Male'),
  msg('Female'),
  msg('Other'),
  msg('Prefer not to say'),
  // Notes from video calls (`CALL_TRANSCRIPTION_MODE_LABELS` and `…_DESCRIPTIONS` in
  // @firstline/shared/user), drawn in Settings.
  msg('Off'),
  msg('After the call'),
  msg('During the call'),
  msg('No recording or transcription.'),
  msg('Records the call and writes notes after you hang up. Audio stays on this phone and is deleted once the notes are written.'),
  msg('Transcribes as you talk and shows captions. Uses more battery during the call.'),
  // The kind of account as a word (`ACCOUNT_TYPE_WORDS` in @firstline/shared/patient).
  msg('Clinician'),
  // The word people read for a triage account. This file spells it once, with an entry in
  // the guard's list (testing/accountWords.allow.ts), as the web's labels.ts does: it is only
  // drawn through `shown()`, never stored, sent or compared.
  msg('Triage'),
  msg('Admin'),
  msg('Nurse'),
  msg('Coordinator'),
  msg('Evac'),
  // The chart's lists (`KIND_COPY`, `SEVERITY_LABELS` in @firstline/shared/clinical).
  msg('Problems'),
  msg('Problem'),
  msg('e.g. Type 2 diabetes'),
  msg('No problems recorded.'),
  msg('Resolved'),
  msg('Mark resolved'),
  msg('Mark active'),
  msg('Onset'),
  msg('Surgeries'),
  msg('Surgery'),
  msg('e.g. Appendectomy'),
  msg('No surgeries recorded.'),
  msg('Inactive'),
  msg('Mark inactive'),
  msg('Date'),
  msg('Family history'),
  msg('Condition'),
  msg('e.g. Heart disease'),
  msg('No family history recorded.'),
  msg('Allergies'),
  msg('Allergy'),
  msg('e.g. Penicillin'),
  msg('No allergies recorded. Ask the patient and record the answer.'),
  msg('Medicines'),
  msg('Medicine'),
  msg('e.g. Metformin'),
  msg('No current medicines recorded.'),
  msg('Previous medicines'),
  msg('Mark stopped'),
  msg('Mark current'),
  msg('Started'),
  msg('Stopped'),
  msg('Mild', { context: 'severity' }),
  msg('Moderate', { context: 'severity' }),
  msg('Severe', { context: 'severity' }),
  // Titles of the chart's sections (`SECTION_CONFIG`, `VISITS_TITLE`, `CLINICAL_LISTS_TITLE`).
  msg('Patient Info'),
  msg('Medications'),
  msg('Media'),
  msg('Messages'),
  msg('Visits'),
  msg('History, Allergies & Medicines'),
  // The button that puts the keyboard away (`HIDE_KEYBOARD_LABEL` in components/form/keyboard).
  msg('Hide keyboard'),
];
