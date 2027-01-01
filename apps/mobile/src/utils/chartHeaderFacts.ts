// apps/mobile/src/utils/chartHeaderFacts.ts
// What the patient chart's header says about the patient besides the name: age and sex, and
// the allergy line / marker (design-system Phase 4b). Pure, so the words are tested once.
//
// Allergies are clinical text that is never cut off (plan Q11): the open header shows every
// active allergy; the compact row shows a marker (count) whenever there are allergies, or when
// the list could not be read, because a missing marker reads as "no allergies".
//
// Languages: the words are marked here ("y", the sexes, "Allergies"). On a right-to-left
// screen each part of the age/sex line is held as one run and the line starts with a
// right-to-left mark, so "33 y" and "Male" keep their order and the separators stay between
// them. English text is as it was.

import { allergyState, SEVERITY_LABELS, type ListItemRow } from '@firstline/shared/clinical';
import { getLanguage, isolate, isRtl, msg, plural, t, type MessageDescriptor } from '@firstline/shared/i18n';
import { ageFromDob, localDateToDateOnly } from '@firstline/shared/patient-utils';
import { SEVERITY, shown } from '../i18n/words';

/** Sex letters for the compact row; anything else is shown as written. */
const SEX_SHORT: Record<string, MessageDescriptor> = {
  male: msg('M', { context: 'sex, short' }),
  female: msg('F', { context: 'sex, short' }),
};

/** Starts a right-to-left line, so its direction never hangs on an English part. */
const RLM = '\u200F';

/** Parts joined with a separator; on a right-to-left screen each part is its own run. */
function line(parts: string[], separator: string): string {
  const kept = parts.filter(Boolean);
  if (!isRtl()) return kept.join(separator);
  return RLM + kept.map((p) => isolate(p)).join(separator);
}

export interface AgeSex {
  /** "34 y · Female" (open header) */
  long: string;
  /** "34 y · F" (compact row) */
  short: string;
  /** "34 years, Female" (screen readers) */
  spoken: string;
}

/** Age in years and sex, or null when neither is known. */
export function ageSexFacts(dob: Date | null | undefined, gender: string | null | undefined, today: Date = new Date()): AgeSex | null {
  const age = dob ? ageFromDob(localDateToDateOnly(dob), today) : null;
  const sex = (gender ?? '').trim();
  const knownSex = sex !== '' && sex.toLowerCase() !== 'not selected' ? sex : '';
  const ageText = age === null || age < 0 ? '' : age < 1 ? t('under 1 y') : t('{age} y', { age });
  const ageSpoken =
    age === null || age < 0 ? '' : age < 1 ? t('under 1 year') : plural(age, { one: '# year', other: '# years' });
  if (!ageText && !knownSex) return null;
  // The stored word stays as it is; "Male", "Female", "Other" are drawn in the language in use.
  const sexWord = knownSex ? shown(knownSex) : '';
  const letter = SEX_SHORT[knownSex.toLowerCase()];
  const shortSex = letter ? t(letter) : sexWord;
  return {
    long: line([ageText, sexWord], ' · '),
    short: line([ageText, shortSex], ' · '),
    spoken: line([ageSpoken, sexWord], ', '),
  };
}

export type ChartAllergies =
  | { kind: 'allergies'; names: string[]; line: string }
  | { kind: 'none-known' }
  | { kind: 'not-recorded' }
  | { kind: 'unreadable' }
  | { kind: 'loading' };

/** How bad an allergy is, inside the line: lower case in English, as before. */
function severityWord(label: string): string {
  return getLanguage() === 'en' ? label.toLowerCase() : shown(label, SEVERITY);
}

/** The patient's allergy answer from the chart's list rows. */
export function chartAllergies(
  items: readonly ListItemRow[],
  loading: boolean,
  error: string | null | undefined,
): ChartAllergies {
  if (error) return { kind: 'unreadable' };
  const { realActive, activeNka } = allergyState(items);
  if (realActive.length > 0) {
    const names = realActive.map((a) =>
      a.severity ? `${a.text} (${severityWord(SEVERITY_LABELS[a.severity])})` : a.text,
    );
    return { kind: 'allergies', names, line: names.join(', ') };
  }
  if (loading) return { kind: 'loading' };
  return activeNka ? { kind: 'none-known' } : { kind: 'not-recorded' };
}

/** The open header's allergy line, or null when it shows none (still loading). */
export function allergyLine(a: ChartAllergies): string | null {
  switch (a.kind) {
    case 'allergies':
      return t('Allergies: {list}', { list: a.line });
    case 'none-known':
      return t('No known allergies');
    case 'not-recorded':
      return t('Allergies not recorded');
    case 'unreadable':
      return t("Allergies: couldn't read the list on this phone");
    default:
      return null;
  }
}

/** The compact row's marker text, or null when the compact row shows no marker. */
export function allergyMarker(a: ChartAllergies): { text: string; spoken: string } | null {
  if (a.kind === 'allergies') {
    return {
      text: plural(a.names.length, { one: '# allergy', other: '# allergies' }),
      spoken: t('Allergies: {list}', { list: a.line }),
    };
  }
  if (a.kind === 'unreadable') {
    return { text: t('Allergies?'), spoken: t("Allergies couldn't be read on this phone") };
  }
  return null;
}
