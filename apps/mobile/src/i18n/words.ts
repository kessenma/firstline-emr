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

/** A stored or shared English label in the language in use. Unknown text comes back as it is. */
export function shown(label: string): string {
  if (!label) return label;
  try {
    return currentI18n().has(label) ? t(label) : label;
  } catch {
    return label;
  }
}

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
  msg('Planned'),
  msg('Open'),
  msg('Finished'),
  msg('Cancelled'),
  msg('Removed'),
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
  msg('Mild'),
  msg('Moderate'),
  msg('Severe'),
  // Titles of the chart's sections (`SECTION_CONFIG`, `VISITS_TITLE`, `CLINICAL_LISTS_TITLE`).
  msg('Patient Info'),
  msg('Medications'),
  msg('Media'),
  msg('Messages'),
  msg('Visits'),
  msg('History, Allergies & Medicines'),
];
