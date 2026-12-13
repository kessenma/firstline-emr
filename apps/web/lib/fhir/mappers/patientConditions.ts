// lib/fhir/mappers/patientConditions.ts
//
// Conditions built from the patient row (D3; fhir-mapping.md → From the patient row):
// - `diagnosis` + `icd10` → Condition, problem-list-item, coded ICD-10-CM when `icd10` is set;
// - `chief_complaint` → Condition, health-concern (file export only; sent as text in the
//   Firstline summary instead, V10, send/summary.ts).
// Ids are uuid v5 of `<patient id>:<field>`, so exporting twice gives the same ids.

import type { MapperContext } from "../jobs/types";
import type { Coding, Condition, Timestamp } from "./fhirTypes";
import { CATEGORY, CONDITION_CLINICAL, ICD10_CM } from "../systems";
import { PATIENT_FIELD, patientFieldId } from "../ids";
import { clean } from "../text";
import { conceptOf, patientReference, resourceMeta } from "./common";

export interface PatientConditionsInput {
  id: string;
  diagnosis?: string | null;
  icd10?: string | null;
  chiefComplaint?: string | null;
  updatedAt?: Timestamp | null;
}

/** `S82.201A, M25.561` → two codes. Separators: comma, semicolon, newline. */
export function splitIcd10(value: string | null | undefined): string[] {
  const seen = new Set<string>();
  for (const part of (value ?? "").split(/[,;\n]+/)) {
    const code = part.trim();
    if (code) seen.add(code);
  }
  return [...seen];
}

const ACTIVE = conceptOf({ system: CONDITION_CLINICAL, code: "active", display: "Active" });

function base(row: PatientConditionsInput, field: string, ctx: MapperContext): Condition {
  return {
    resourceType: "Condition",
    id: patientFieldId(row.id, field),
    meta: resourceMeta(ctx, row.updatedAt),
    clinicalStatus: structuredClone(ACTIVE),
    subject: patientReference(row.id),
  };
}

/** The patient-row diagnosis as a Condition, or null when neither diagnosis nor ICD-10 is set. */
export function diagnosisToFhir(row: PatientConditionsInput, ctx: MapperContext): Condition | null {
  const text = clean(row.diagnosis);
  const codes = splitIcd10(row.icd10);
  if (!text && codes.length === 0) return null;
  const condition = base(row, PATIENT_FIELD.primaryDiagnosis, ctx);
  condition.category = [conceptOf(CATEGORY.problemListItem)];
  condition.code = {
    ...(codes.length
      ? { coding: codes.map((code): Coding => ({ system: ICD10_CM, code })) }
      : {}),
    ...(text ? { text } : {}),
  };
  return condition;
}

/** The chief complaint as a health-concern Condition, or null when empty. */
export function chiefComplaintToFhir(
  row: PatientConditionsInput,
  ctx: MapperContext,
): Condition | null {
  const text = clean(row.chiefComplaint);
  if (!text) return null;
  const condition = base(row, PATIENT_FIELD.chiefComplaint, ctx);
  condition.category = [conceptOf(CATEGORY.healthConcern)];
  condition.code = { text };
  return condition;
}

/** Every Condition the patient row yields, diagnosis first. */
export function toFhir(row: PatientConditionsInput, ctx: MapperContext): Condition[] {
  return [diagnosisToFhir(row, ctx), chiefComplaintToFhir(row, ctx)].filter(
    (c): c is Condition => c !== null,
  );
}
