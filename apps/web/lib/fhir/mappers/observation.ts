// lib/fhir/mappers/observation.ts
//
// A vital sign or lab result (`patient_observations`) → Observation, and a visit's computed BMI
// → Observation 39156-5 for files only (fhir-mapping.md → Visits, vitals and labs).
// P4-0 contract: input shapes, ids and signatures. P4-B writes the bodies; until then they throw.
// Input fixture: `__fixtures__/firstline/observations.json`.

import type { Observation } from "fhir/r4";
import type {
  ObservationCategory,
  ObservationComponent,
  ObservationStatus,
  VisitBmi,
} from "@firstline/shared/visits";
import type { MapperContext } from "../jobs/types";
import type { Timestamp } from "./fhirTypes";
import { derivedUuid } from "../ids";

export interface ObservationRowInput {
  id: string;
  patientId: string;
  encounterId?: string | null;
  category: ObservationCategory;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay?: string | null;
  text: string;
  valueNum?: number | null;
  unit?: string | null;
  valueText?: string | null;
  components?: ObservationComponent[] | null;
  referenceRangeText?: string | null;
  effectiveAt: Timestamp;
  status: ObservationStatus;
  note?: string | null;
  recordedByName?: string | null;
  updatedAt?: Timestamp | null;
}

/** Firstline category → `http://terminology.hl7.org/CodeSystem/observation-category` code. */
export const OBSERVATION_CATEGORY_CODE: Record<ObservationCategory, string> = {
  vital_signs: "vital-signs",
  laboratory: "laboratory",
};

/** Firstline status → FHIR R4 `Observation.status`. */
export function observationStatusToFhir(status: ObservationStatus): Observation["status"] {
  return status === "entered_in_error" ? "entered-in-error" : status;
}

/** Id of a visit's computed BMI: uuid v5 of `<visit id>:bmi` (stable across exports). */
export function bmiObservationId(encounterId: string): string {
  return derivedUuid(`${encounterId.toLowerCase()}:bmi`);
}

/** One row → one Observation (vital-signs or laboratory). */
export function toFhir(row: ObservationRowInput, ctx: MapperContext): Observation {
  void row;
  void ctx;
  throw new Error("observation mapper: not built yet (P4-B)");
}

export interface BmiInput {
  patientId: string;
  encounterId: string;
  bmi: VisitBmi;
  effectiveAt: Timestamp;
}

/** A visit's computed BMI → Observation 39156-5. Files only: never sent to OpenEMR (E2). */
export function bmiToFhir(input: BmiInput, ctx: MapperContext): Observation {
  void input;
  void ctx;
  throw new Error("BMI mapper: not built yet (P4-B)");
}
