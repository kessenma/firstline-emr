// apps/mobile/src/utils/anesthesia/doseForm.ts
// What the dose form counts while it is open. Pure.
//
// A correction ("strike and chart the right one") opens the dose form for an entry that is
// still on the record as given: it is struck only when the new entry is saved. Until then the
// form must not count it, or a 1 g correction of an 11 g slip reads "Total so far: 11 g" and
// the limit check adds the slip to the dose being typed.
import type { CaseDose } from '@firstline/shared/anesthesia';

/**
 * The doses the form's total and its limit check are worked out from: everything on the record,
 * less the entry this dose replaces. Nothing is removed from the record itself.
 */
export function dosesCounted<T extends Pick<CaseDose, 'id'>>(doses: readonly T[], replacesId?: string | null): readonly T[] {
  if (!replacesId) return doses;
  return doses.filter((d) => d.id !== replacesId);
}

/** The entry being replaced, to name it on the form; undefined when it is not among the doses. */
export function replacedDose<T extends Pick<CaseDose, 'id'>>(doses: readonly T[], replacesId?: string | null): T | undefined {
  return replacesId ? doses.find((d) => d.id === replacesId) : undefined;
}
