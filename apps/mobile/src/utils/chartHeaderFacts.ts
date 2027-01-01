// apps/mobile/src/utils/chartHeaderFacts.ts
// What the patient chart's header says about the patient besides the name: age and sex, and
// the allergy line / marker (design-system Phase 4b). Pure, so the words are tested once.
//
// Allergies are clinical text that is never cut off (plan Q11): the open header shows every
// active allergy; the compact row shows a marker (count) whenever there are allergies, or when
// the list could not be read, because a missing marker reads as "no allergies".

import { allergyState, SEVERITY_LABELS, type ListItemRow } from '@firstline/shared/clinical';
import { ageFromDob, localDateToDateOnly } from '@firstline/shared/patient-utils';

/** Sex letters for the compact row; anything else is shown as written. */
const SEX_SHORT: Record<string, string> = { male: 'M', female: 'F' };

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
  const ageText = age === null || age < 0 ? '' : age < 1 ? 'under 1 y' : `${age} y`;
  const ageSpoken = age === null || age < 0 ? '' : age < 1 ? 'under 1 year' : age === 1 ? '1 year' : `${age} years`;
  if (!ageText && !knownSex) return null;
  const shortSex = SEX_SHORT[knownSex.toLowerCase()] ?? knownSex;
  return {
    long: [ageText, knownSex].filter(Boolean).join(' · '),
    short: [ageText, shortSex].filter(Boolean).join(' · '),
    spoken: [ageSpoken, knownSex].filter(Boolean).join(', '),
  };
}

export type ChartAllergies =
  | { kind: 'allergies'; names: string[]; line: string }
  | { kind: 'none-known' }
  | { kind: 'not-recorded' }
  | { kind: 'unreadable' }
  | { kind: 'loading' };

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
      a.severity ? `${a.text} (${SEVERITY_LABELS[a.severity].toLowerCase()})` : a.text,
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
      return `Allergies: ${a.line}`;
    case 'none-known':
      return 'No known allergies';
    case 'not-recorded':
      return 'Allergies not recorded';
    case 'unreadable':
      return "Allergies: couldn't read the list on this phone";
    default:
      return null;
  }
}

/** The compact row's marker text, or null when the compact row shows no marker. */
export function allergyMarker(a: ChartAllergies): { text: string; spoken: string } | null {
  if (a.kind === 'allergies') {
    const n = a.names.length;
    return {
      text: n === 1 ? '1 allergy' : `${n} allergies`,
      spoken: `Allergies: ${a.line}`,
    };
  }
  if (a.kind === 'unreadable') {
    return { text: 'Allergies?', spoken: "Allergies couldn't be read on this phone" };
  }
  return null;
}
