// apps/mobile/src/utils/patientInfoPatch.ts
// The Patient Info edit's PATCH body: only the fields the person changed (edge audit ST-12).
//
// The form sent every field from the values it copied when Edit was tapped, so a change a
// colleague made meanwhile (on the web or another phone) was written over, and a mission
// assigned meanwhile was cleared because the form still had none. Same rule as the Profile
// form (utils/profileSync.ts).

/** The text fields of the Patient Info edit form (body keys of PATCH /api/patient/{id}). */
export const PATIENT_INFO_FIELDS = [
  'bmi',
  'email',
  'country',
  'city',
  'language',
  'occupation',
  'drinkCount',
  'smokeCount',
  'otherDrugs',
  'missionId',
  'hospital',
] as const;

export type PatientInfoField = (typeof PATIENT_INFO_FIELDS)[number];
export type PatientInfoForm = Record<PatientInfoField, string>;

const norm = (v: string | null | undefined) => (v ?? '').trim();

/**
 * Changed fields only, compared with the values the form started from. A field the person
 * emptied is sent as null (cleared on the server); before, an emptied field was left out and
 * so could never be cleared.
 */
export function patientInfoPatchBody(
  started: PatientInfoForm,
  edited: PatientInfoForm,
): Partial<Record<PatientInfoField, string | null>> {
  const body: Partial<Record<PatientInfoField, string | null>> = {};
  for (const field of PATIENT_INFO_FIELDS) {
    const before = norm(started[field]);
    const after = norm(edited[field]);
    if (before !== after) body[field] = after === '' ? null : after;
  }
  return body;
}
