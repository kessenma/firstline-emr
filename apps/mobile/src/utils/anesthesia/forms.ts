// apps/mobile/src/utils/anesthesia/forms.ts
// The dose, fluid and note forms: what they start with and what they save.
//
// A dose form starts with the drug's usual unit and route selected and NO number: the dose is
// always typed (plan D9: no preset or suggested doses). The unit is saved as chosen and never
// converted.
import { drugByKey, type DrugDef } from './catalog';
import { padNumber } from './rounds';
import type { DoseValue } from './rows';
import type { FluidKind } from './types';

export interface DoseDraft {
  /** Drug list key, or null for a typed name. */
  drugKey: string | null;
  /** The name: from the list, or typed. */
  drug: string;
  /** For "Antibiotic": which one, as typed. */
  which: string;
  strength: string;
  dose: string;
  unit: string;
  route: string;
}

export function emptyDoseDraft(): DoseDraft {
  return { drugKey: null, drug: '', which: '', strength: '', dose: '', unit: '', route: '' };
}

/** The form after picking a drug from the list: its usual unit and route, no dose. */
export function doseDraftFor(def: DrugDef): DoseDraft {
  return { ...emptyDoseDraft(), drugKey: def.key, drug: def.name, unit: def.unit, route: def.route };
}

/** The form after typing a drug that isn't on the list. */
export function doseDraftTyped(name: string, previous?: DoseDraft): DoseDraft {
  return { ...(previous ?? emptyDoseDraft()), drugKey: null, drug: name, which: '' };
}

export function readDose(draft: DoseDraft): { ok: true; value: DoseValue } | { ok: false; error: string } {
  const def = drugByKey(draft.drugKey);
  let drug = (def ? def.name : draft.drug).trim();
  if (drug === '') return { ok: false, error: 'Choose or type the drug.' };
  if (def?.antibiotic && draft.which.trim() !== '') drug = `${def.name}: ${draft.which.trim()}`;
  const dose = padNumber(draft.dose);
  if (dose === null) return { ok: false, error: 'Enter the dose.' };
  if (dose <= 0) return { ok: false, error: 'Enter a dose above 0.' };
  const unit = draft.unit.trim();
  if (unit === '') return { ok: false, error: 'Choose the unit.' };
  const route = draft.route.trim();
  if (route === '') return { ok: false, error: 'Choose the route.' };
  return {
    ok: true,
    value: {
      drug,
      drugKey: def ? def.key : null,
      strength: draft.strength.trim() || null,
      dose,
      unit,
      route,
    },
  };
}

export function readFluid(
  kind: FluidKind | null,
  volume: string,
  label: string,
): { ok: true; value: { kind: FluidKind; volumeMl: number; label: string | null } } | { ok: false; error: string } {
  if (!kind) return { ok: false, error: 'Choose what this is.' };
  const volumeMl = padNumber(volume);
  if (volumeMl === null) return { ok: false, error: 'Enter the volume in ml.' };
  if (volumeMl <= 0) return { ok: false, error: 'Enter a volume above 0.' };
  return { ok: true, value: { kind, volumeMl, label: label.trim() || null } };
}

export function readNote(noteText: string): { ok: true; value: string } | { ok: false; error: string } {
  const t = noteText.trim();
  if (t === '') return { ok: false, error: 'Type the note.' };
  return { ok: true, value: t };
}
