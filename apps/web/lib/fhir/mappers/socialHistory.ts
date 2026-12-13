// lib/fhir/mappers/socialHistory.ts
//
// `smoke_count`, `drink_count`, `other_drugs` on the patient row → Observation, category
// social-history, `code.text` naming the field and `valueString` = the text as typed. No LOINC
// code: the values are free text, not coded answers (fhir-mapping.md → From the patient row).

import type { MapperContext } from "../jobs/types";
import type { Observation, Timestamp } from "./fhirTypes";
import { CATEGORY } from "../systems";
import { PATIENT_FIELD, patientFieldId } from "../ids";
import { clean } from "../text";
import { conceptOf, patientReference, resourceMeta } from "./common";

export interface SocialHistoryInput {
  id: string;
  smokeCount?: string | null;
  drinkCount?: string | null;
  otherDrugs?: string | null;
  updatedAt?: Timestamp | null;
}

/** The three fields in export order, with the name each Observation's `code.text` carries. */
export const SOCIAL_HISTORY_FIELDS = [
  { key: "smokeCount", field: PATIENT_FIELD.smoking, label: "Smoking" },
  { key: "drinkCount", field: PATIENT_FIELD.drinking, label: "Alcohol use" },
  { key: "otherDrugs", field: PATIENT_FIELD.otherDrugs, label: "Other drug use" },
] as const;

export function toFhir(row: SocialHistoryInput, ctx: MapperContext): Observation[] {
  const out: Observation[] = [];
  for (const { key, field, label } of SOCIAL_HISTORY_FIELDS) {
    const value = clean(row[key]);
    if (!value) continue;
    out.push({
      resourceType: "Observation",
      id: patientFieldId(row.id, field),
      meta: resourceMeta(ctx, row.updatedAt),
      status: "final",
      category: [conceptOf(CATEGORY.socialHistory)],
      code: { text: label },
      subject: patientReference(row.id),
      valueString: value,
    });
  }
  return out;
}
