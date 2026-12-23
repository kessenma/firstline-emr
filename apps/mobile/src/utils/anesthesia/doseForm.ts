// apps/mobile/src/utils/anesthesia/doseForm.ts
// What the dose form counts while it is open, and what it holds as the drug changes. Pure.
//
// A correction ("strike and chart the right one") opens the dose form for an entry that is
// still on the record as given: it is struck only when the new entry is saved. Until then the
// form must not count it, or a 1 g correction of an 11 g slip reads "Total so far: 11 g" and
// the limit check adds the slip to the dose being typed.
//
// The number belongs to the drug it was typed under (plan D9: the app never fills in a dose):
// - typed while no drug was chosen, it stays when the drug is picked;
// - changing from one drug to another empties it, since a number carried over to another drug
//   is a wrong dose waiting to happen;
// - a correction opens with the struck entry's drug and route, and no number.
import {
  doseDraftFor,
  doseDraftTyped,
  type CaseDose,
  type DoseDraft,
  type DrugDef,
} from '@firstline/shared/anesthesia';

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

/** True when the form has a drug: one picked from the list, or a name typed. */
export function draftHasDrug(draft: Pick<DoseDraft, 'drugKey' | 'drug'>): boolean {
  return draft.drugKey !== null || draft.drug.trim() !== '';
}

/**
 * The form after a drug is picked from the list.
 * - No drug was chosen yet: everything the person entered stays (the number, the strength, a
 *   unit or route they chose); the drug fills in its usual unit and route only where none is
 *   chosen, so a unit chosen first is never swapped under the number.
 * - The same drug again: nothing changes.
 * - Another drug: a new form for it, with its usual unit and route and an empty dose.
 */
export function draftAfterPick(previous: DoseDraft, picked: DrugDef): DoseDraft {
  const fresh = doseDraftFor(picked);
  if (previous.drugKey === picked.key) return previous;
  if (draftHasDrug(previous)) return fresh;
  return {
    ...fresh,
    strength: previous.strength,
    dose: previous.dose,
    unit: previous.unit.trim() !== '' ? previous.unit : fresh.unit,
    route: previous.route.trim() !== '' ? previous.route : fresh.route,
  };
}

/**
 * The form after the drug's name is typed or edited.
 * - From a drug of the list to a typed name: another drug, so a new form with an empty dose.
 * - A typed name erased: the number typed under it goes with it, so it cannot reach the next
 *   drug by way of an empty field.
 * - Otherwise (the first name typed, or a name being spelled out): what was entered stays.
 */
export function draftAfterTyping(previous: DoseDraft, name: string): DoseDraft {
  if (previous.drugKey !== null) return doseDraftTyped(name);
  if (previous.drug.trim() !== '' && name.trim() === '') return { ...doseDraftTyped(name, previous), dose: '' };
  return doseDraftTyped(name, previous);
}

/**
 * The form a correction opens with ("Strike and chart the right one"): the struck entry's drug
 * and route chosen, and the dose EMPTY. The number, the strength and (for a typed drug) the unit
 * are entered again; a drug of the list starts on its usual unit, as it does when picked.
 * `drugOf` finds the drug in the list in use; a drug typed by hand, or one whose row is gone,
 * opens as a typed name.
 */
export function draftForCorrection(
  struck: Pick<CaseDose, 'drug' | 'drugKey' | 'route'>,
  drugOf: (key: string | null) => DrugDef | undefined,
): DoseDraft {
  const route = struck.route?.trim() ?? '';
  const def = drugOf(struck.drugKey);
  if (!def) return { ...doseDraftTyped(struck.drug.trim()), route };
  const fresh = doseDraftFor(def);
  // "Antibiotic: cefazolin" was charted from the Antibiotic button with which one typed.
  const prefix = `${def.name}: `;
  const which = def.antibiotic && struck.drug.startsWith(prefix) ? struck.drug.slice(prefix.length).trim() : '';
  return { ...fresh, which, route: route || fresh.route };
}
