// packages/shared/src/anesthesia/forms.ts
// The dose, fluid and note forms: what they start with and what they save.
//
// A dose form starts with the drug's usual unit and route selected and NO number: the dose is
// always typed (plan D9: no preset or suggested doses). The unit is saved as chosen and never
// converted.
import type { I18n } from '../i18n';
import { drugByKey, type DrugDef } from './catalog';
import { RECORD_ENGLISH, i18nFor } from './reader';
import type { VolumeDose } from './localAnestheticLimits';
import { padNumber, unclearPadValue } from './rounds';
import type { FluidKind } from './types';

/** What a dose form saves. The phone's local tables and the server's routes both take it. */
export interface DoseValue {
  drug: string;
  drugKey: string | null;
  strength: string | null;
  dose: number;
  unit: string;
  route: string | null;
  calledOutBy?: string | null;
  readBack?: boolean;
  withEpinephrine?: boolean;
  volumeMl?: number | null;
  mgPerMl?: number | null;
}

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

/**
 * What the limit check adds to a dose of a local anesthetic: whether it was given with
 * epinephrine, and, when the dose was entered as a volume and a strength, that entry. Then the
 * dose is the volume's milligrams (`volume` null: the two numbers aren't typed yet).
 */
export interface LocalAnestheticEntry {
  withEpinephrine: boolean;
  byVolume: boolean;
  volume: VolumeDose | null;
  /** The volume and strength as typed, so a number that can't be read gets its sentence. */
  typed?: { volume: string; strength: string };
}

export function readDose(
  draft: DoseDraft,
  local?: LocalAnestheticEntry,
  i18n: I18n = RECORD_ENGLISH,
): { ok: true; value: DoseValue } | { ok: false; error: string } {
  const { t } = i18nFor(i18n);
  const def = drugByKey(draft.drugKey);
  let drug = (def ? def.name : draft.drug).trim();
  if (drug === '') return { ok: false, error: t('Choose or type the drug.') };
  if (def?.antibiotic && draft.which.trim() !== '') drug = `${def.name}: ${draft.which.trim()}`;
  const route = draft.route.trim();
  if (local?.byVolume) {
    const unclear = local.typed
      ? (unclearPadValue('Volume', local.typed.volume, i18n) ?? unclearPadValue('Strength', local.typed.strength, i18n))
      : null;
    if (unclear) return { ok: false, error: unclear };
    if (!local.volume) return { ok: false, error: t('Enter the volume and the strength.') };
    if (route === '') return { ok: false, error: t('Choose the route.') };
    return {
      ok: true,
      value: {
        drug,
        drugKey: def ? def.key : null,
        strength: local.volume.strengthText,
        dose: local.volume.mg,
        unit: 'mg',
        route,
        withEpinephrine: local.withEpinephrine,
        volumeMl: local.volume.volumeMl,
        mgPerMl: local.volume.mgPerMl,
      },
    };
  }
  const dose = padNumber(draft.dose);
  if (dose === null) return { ok: false, error: unclearPadValue('Dose', draft.dose, i18n) ?? t('Enter the dose.') };
  if (dose <= 0) return { ok: false, error: t('Enter a dose above 0.') };
  const unit = draft.unit.trim();
  if (unit === '') return { ok: false, error: t('Choose the unit.') };
  if (route === '') return { ok: false, error: t('Choose the route.') };
  return {
    ok: true,
    value: {
      drug,
      drugKey: def ? def.key : null,
      strength: draft.strength.trim() || null,
      dose,
      unit,
      route,
      ...(local ? { withEpinephrine: local.withEpinephrine } : {}),
    },
  };
}

export function readFluid(
  kind: FluidKind | null,
  volume: string,
  label: string,
  i18n: I18n = RECORD_ENGLISH,
): { ok: true; value: { kind: FluidKind; volumeMl: number; label: string | null } } | { ok: false; error: string } {
  const { t } = i18nFor(i18n);
  if (!kind) return { ok: false, error: t('Choose what this is.') };
  const volumeMl = padNumber(volume);
  if (volumeMl === null) return { ok: false, error: unclearPadValue('Volume', volume, i18n) ?? t('Enter the volume in ml.') };
  if (volumeMl <= 0) return { ok: false, error: t('Enter a volume above 0.') };
  return { ok: true, value: { kind, volumeMl, label: label.trim() || null } };
}

export function readNote(noteText: string, i18n: I18n = RECORD_ENGLISH): { ok: true; value: string } | { ok: false; error: string } {
  const { t } = i18nFor(i18n);
  const typed = noteText.trim();
  if (typed === '') return { ok: false, error: t('Type the note.') };
  return { ok: true, value: typed };
}
