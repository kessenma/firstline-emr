// lib/fhir/mappers/observation.ts
//
// A vital sign or lab result (`patient_observations`) → Observation, and a visit's computed BMI
// → Observation 39156-5 for files only (fhir-mapping.md → Visits, vitals and labs). Pure.
// Input fixture: `__fixtures__/firstline/observations.json`.

import type { Observation, ObservationComponent as FhirComponent, Quantity } from "fhir/r4";
import {
  LOINC_SYSTEM,
  PRE_OP_LABS,
  UCUM_SYSTEM,
  VITAL_SIGNS,
  vitalSignByCode,
  type ObservationCategory,
  type ObservationComponent,
  type ObservationStatus,
  type VisitBmi,
} from "@firstline/shared/visits";
import type { MapperContext } from "../jobs/types";
import type { Timestamp } from "./fhirTypes";
import { derivedUuid } from "../ids";
import { CATEGORY } from "../systems";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import { annotations, codingOf, conceptOf, displayReference, patientReference, resourceMeta } from "./common";
import { encounterReference } from "./encounter";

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

const CATEGORY_CODING = {
  vital_signs: CATEGORY.vitalSigns,
  laboratory: CATEGORY.laboratory,
} as const;

/** HL7 data-absent-reason code system (a result with no value at all). */
export const DATA_ABSENT_REASON_SYSTEM = "http://terminology.hl7.org/CodeSystem/data-absent-reason";

/**
 * Codings the FHIR R4 vital-signs profiles also require next to a stored code: an SpO2 reading
 * (59408-5, pulse oximetry) must carry the general oxygen-saturation code 2708-6 too (OpenEMR
 * sends both). Import keeps the stored code (it prefers the vitals list's codes).
 */
export const REQUIRED_EXTRA_CODINGS: Record<string, Array<{ system: string; code: string; display: string }>> = {
  "59408-5": [{ system: LOINC_SYSTEM, code: "2708-6", display: "Oxygen saturation in Arterial blood" }],
};

/** Firstline status → FHIR R4 `Observation.status`. */
export function observationStatusToFhir(status: ObservationStatus): Observation["status"] {
  return status === "entered_in_error" ? "entered-in-error" : status;
}

/** Id of a visit's computed BMI: uuid v5 of `<visit id>:bmi` (stable across exports). */
export function bmiObservationId(encounterId: string): string {
  return derivedUuid(`${encounterId.toLowerCase()}:bmi`);
}

/** Short label of a UCUM code for `Quantity.unit` (the vitals' unit choices), else the code. */
export function unitLabel(ucum: string): string {
  for (const def of Object.values(VITAL_SIGNS)) {
    const hit = def.units.find((u) => u.ucum === ucum) ?? def.components?.find((c) => c.unit.ucum === ucum)?.unit;
    if (hit) return hit.label;
  }
  return ucum;
}

/** A number with its stored UCUM unit as a FHIR Quantity. */
export function quantity(value: number, unit: string | null | undefined): Quantity {
  const q: Quantity = { value };
  const u = clean(unit);
  if (u) {
    q.unit = unitLabel(u);
    q.system = UCUM_SYSTEM;
    q.code = u;
  }
  return q;
}

/** Display of a component's LOINC code (blood pressure parts), when the vitals list knows it. */
function componentDisplay(code: string): string | undefined {
  for (const def of Object.values(VITAL_SIGNS)) {
    const hit = def.components?.find((c) => c.code === code);
    if (hit) return hit.display;
  }
  return undefined;
}

/** Display of a code the vitals or pre-op lab constants know. */
function knownDisplay(code: string | null | undefined): string | undefined {
  if (!code) return undefined;
  return vitalSignByCode(code)?.display ?? PRE_OP_LABS.find((l) => l.code === code)?.display;
}

function components(list: ObservationComponent[] | null | undefined): FhirComponent[] {
  const out: FhirComponent[] = [];
  for (const c of list ?? []) {
    const code = clean(c?.code);
    if (!code) continue;
    const display = componentDisplay(code);
    const component: FhirComponent = {
      code: { coding: [{ system: LOINC_SYSTEM, code, ...(display ? { display } : {}) }] },
    };
    if (typeof c.value === "number" && Number.isFinite(c.value)) component.valueQuantity = quantity(c.value, c.unit);
    else component.dataAbsentReason = conceptOf({ system: DATA_ABSENT_REASON_SYSTEM, code: "unknown", display: "Unknown" });
    out.push(component);
  }
  return out;
}

/**
 * One row → one Observation (vital-signs or laboratory): coding when the row is coded (LOINC
 * for vitals), `code.text` = the label as shown; `valueQuantity` with the stored UCUM unit, or
 * `valueString`; blood pressure as components with no top-level value. A row with no value at
 * all says so with `dataAbsentReason`.
 */
export function toFhir(row: ObservationRowInput, ctx: MapperContext): Observation {
  const coding = codingOf(row.codeSystem, row.code, row.codeDisplay ?? knownDisplay(row.code));
  const text = clean(row.text);
  const obs: Observation = {
    resourceType: "Observation",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    status: observationStatusToFhir(row.status),
    category: [conceptOf(CATEGORY_CODING[row.category])],
    code: { ...(coding ? { coding: [coding] } : {}), ...(text ? { text } : {}) },
    subject: patientReference(row.patientId),
  };
  if (coding && clean(row.codeSystem) === LOINC_SYSTEM && row.category === "vital_signs") {
    const extra = REQUIRED_EXTRA_CODINGS[coding.code ?? ""];
    if (extra) obs.code.coding = [coding, ...extra.map((c) => ({ ...c }))];
  }
  const encounterId = clean(row.encounterId);
  if (encounterId) obs.encounter = encounterReference(encounterId);
  const effective = toFhirInstant(row.effectiveAt);
  if (effective) obs.effectiveDateTime = effective;
  const performer = displayReference(row.recordedByName);
  if (performer) obs.performer = [performer];

  const parts = components(row.components);
  const valueText = clean(row.valueText);
  if (typeof row.valueNum === "number" && Number.isFinite(row.valueNum)) {
    obs.valueQuantity = quantity(row.valueNum, row.unit);
  } else if (valueText) {
    obs.valueString = valueText;
  } else if (!parts.length) {
    obs.dataAbsentReason = conceptOf({ system: DATA_ABSENT_REASON_SYSTEM, code: "unknown", display: "Unknown" });
  }
  const note = annotations(
    // A number with a text beside it ("5.9, borderline"): the text travels as a note.
    typeof row.valueNum === "number" && valueText ? valueText : null,
    row.note,
  );
  if (note) obs.note = note;
  const range = clean(row.referenceRangeText);
  if (range) obs.referenceRange = [{ text: range }];
  if (parts.length) obs.component = parts;
  return obs;
}

export interface BmiInput {
  patientId: string;
  encounterId: string;
  bmi: VisitBmi;
  effectiveAt: Timestamp;
  /** The latest change of the rows it is built from (the visit, its height and weight). */
  updatedAt?: Timestamp | null;
}

/**
 * A visit's computed BMI → Observation 39156-5, derived from the height and weight it was
 * computed from. Files only: never sent to OpenEMR (it computes its own and refuses one, E2).
 */
export function bmiToFhir(input: BmiInput, ctx: MapperContext): Observation {
  const def = VITAL_SIGNS.bmi;
  const unit = def.units[0];
  const obs: Observation = {
    resourceType: "Observation",
    id: bmiObservationId(input.encounterId),
    meta: resourceMeta(ctx, input.updatedAt),
    status: "final",
    category: [conceptOf(CATEGORY.vitalSigns)],
    code: { coding: [{ system: LOINC_SYSTEM, code: def.code, display: def.display }], text: def.label },
    subject: patientReference(input.patientId),
    encounter: encounterReference(input.encounterId),
    valueQuantity: { value: input.bmi.value, unit: unit.ucum, system: UCUM_SYSTEM, code: unit.ucum },
    derivedFrom: [
      { reference: `Observation/${input.bmi.heightObservationId}` },
      { reference: `Observation/${input.bmi.weightObservationId}` },
    ],
  };
  const effective = toFhirInstant(input.effectiveAt);
  if (effective) obs.effectiveDateTime = effective;
  return obs;
}
