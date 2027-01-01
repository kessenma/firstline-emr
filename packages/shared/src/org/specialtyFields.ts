// packages/shared/src/org/specialtyFields.ts
//
// The specialties an organization offers, as the organization profile carries them
// (`specialtyFields` in GET /api/org/profile and the web's `useOrg()`). Shape of the specialties
// plan's T2 (docs/features/specialties-and-demo-entry, "The catalogue and the pickers"), built
// early by org-modules Phase 4 (docs/features/org-modules/README.md, D7): fields in use, each
// with its specialties that are not retired, in the catalogue's order.
//
// Every picker reads `offeredSpecialtyNames(profile, holder)`: the same names the server's
// writer accepts as new (lib/specialties/assign.ts: not retired, of a field in use, and for a
// patient one that goes on patients). A profile without `specialtyFields` (an older server, or
// a server that could not read its catalogue) offers the eight orthopedic names, as every
// screen did before.
//
// Arrays still store names until the specialties cutover; ids ride along for the pickers that
// will send them (that plan's D26).

import { DoctorSpecialties } from '../constants/doctor-specialties';

/** One specialty a field offers. */
export interface ProfileSpecialty {
  /** The catalogue id (the same on every server for a built-in name). */
  id: string;
  /** Stable name for code, e.g. `medicine_family`. */
  key: string;
  /** The name stored on people and patients. */
  name: string;
  /** May be put on a patient. */
  onPatients: boolean;
}

/** A specialty field in use, with the specialties it offers. */
export interface ProfileSpecialtyField {
  /** e.g. `orthopedics`, `medicine`, `mental_health`. */
  key: string;
  name: string;
  /** Carries the Beta mark (a part of the field still needs review). */
  beta: boolean;
  /** Not retired, in the catalogue's order. */
  specialties: ProfileSpecialty[];
}

/** Who a specialty is for: a person (sign-up, profile, admin) or a patient (triage, filters). */
export type SpecialtyHolder = 'people' | 'patients';

/** What the readers below take: the organization profile, or the part they need. */
export interface SpecialtyFieldsSource {
  /** Missing or null: the eight orthopedic names, as before this field existed. */
  specialtyFields?: readonly ProfileSpecialtyField[] | null;
}

/** What a profile without `specialtyFields` offers: today's eight orthopedic names. */
export const FALLBACK_SPECIALTY_FIELDS: readonly ProfileSpecialtyField[] = [
  {
    key: 'orthopedics',
    name: 'Orthopedics',
    beta: false,
    specialties: DoctorSpecialties.map((name) => ({ id: '', key: '', name, onPatients: true })),
  },
];

/** A name as names are compared everywhere (outer white space and case ignored). */
export function specialtyNameKey(name: string): string {
  return name.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '').toLowerCase();
}

/**
 * The fields in use and the specialties each offers to `holder`, fields with none left out.
 * Pickers in two levels (field, then specialty) read this.
 */
export function offeredSpecialtyFields(
  profile: SpecialtyFieldsSource | null | undefined,
  holder: SpecialtyHolder = 'patients',
): ProfileSpecialtyField[] {
  const fields = Array.isArray(profile?.specialtyFields)
    ? (profile!.specialtyFields as readonly ProfileSpecialtyField[])
    : FALLBACK_SPECIALTY_FIELDS;
  return fields
    .map((f) => ({
      ...f,
      specialties: (Array.isArray(f.specialties) ? f.specialties : []).filter(
        (s) => typeof s?.name === 'string' && s.name.trim() !== '' && (holder === 'people' || s.onPatients !== false),
      ),
    }))
    .filter((f) => f.specialties.length > 0);
}

/**
 * The specialty names a picker offers to `holder`, in the catalogue's order, each once. The
 * server's twin is the writer's rule in lib/specialties/assign.ts.
 */
export function offeredSpecialtyNames(
  profile: SpecialtyFieldsSource | null | undefined,
  holder: SpecialtyHolder = 'patients',
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const f of offeredSpecialtyFields(profile, holder)) {
    for (const s of f.specialties) {
      const k = specialtyNameKey(s.name);
      if (seen.has(k)) continue;
      seen.add(k);
      names.push(s.name);
    }
  }
  return names;
}

/**
 * The choices of a picker for someone who already holds names: the offered names, then each
 * held name that is not offered (retired, of a field switched off, or from before), so it stays
 * visible and can be taken off. Blank and repeated names are left out.
 */
export function specialtyChoices(
  offered: readonly string[],
  held: readonly (string | null | undefined)[] = [],
): string[] {
  const seen = new Set(offered.map(specialtyNameKey));
  const extra: string[] = [];
  for (const name of held) {
    if (typeof name !== 'string' || name.trim() === '') continue;
    const k = specialtyNameKey(name);
    if (seen.has(k)) continue;
    seen.add(k);
    extra.push(name);
  }
  return [...offered, ...extra];
}
