// lib/fhir/mappers/allergy.ts
//
// List item `kind = allergy` → AllergyIntolerance (fhir-mapping.md → Field rules → List items).
//
// "No known allergies" carries HL7's own IPS code (absent-unknown-uv-ips#no-known-allergies)
// and, second, SNOMED CT 716186003 |No known allergy (situation)|. That SNOMED concept is in
// the International Edition, and since March 2026 SNOMED International's Global Patient Set
// holds every active International Edition concept, free to use under CC BY-ND 4.0
// (https://www.snomed.org/gps, https://docs.snomed.org/implementation-guides/gps-implementation-guide/global-patient-set-content).

import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import type { MapperContext } from "../jobs/types";
import type { AllergyIntolerance, AllergyIntoleranceReaction, Coding } from "./fhirTypes";
import { ALLERGY_CLINICAL, ALLERGY_VERIFICATION, SNOMED } from "../systems";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import {
  annotations,
  conceptOf,
  displayReference,
  fhirDay,
  itemCode,
  patientReference,
  resourceMeta,
  type ListItemRowInput,
} from "./common";

/** SNOMED CT's "No known allergy", sent as a second coding next to HL7's IPS code. */
export const SNOMED_NO_KNOWN_ALLERGY: Readonly<Required<Pick<Coding, "system" | "code" | "display">>> = {
  system: SNOMED,
  code: "716186003",
  display: "No known allergy",
};

/** True for the reserved "No known allergies" row. */
export function isNoKnownAllergies(row: Pick<ListItemRowInput, "code" | "codeSystem">): boolean {
  return row.code === NO_KNOWN_ALLERGIES.code && row.codeSystem === NO_KNOWN_ALLERGIES.codeSystem;
}

const SEVERITIES = new Set(["mild", "moderate", "severe"]);

export function toFhir(row: ListItemRowInput, ctx: MapperContext): AllergyIntolerance {
  if (row.kind !== "allergy") throw new Error("allergy.toFhir: not an allergy item");
  const code = itemCode(row);
  if (isNoKnownAllergies(row)) {
    code.coding = [...(code.coding ?? []), { ...SNOMED_NO_KNOWN_ALLERGY }];
  }

  const allergy: AllergyIntolerance = {
    resourceType: "AllergyIntolerance",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    code,
    patient: patientReference(row.patientId),
  };

  if (row.status === "entered_in_error") {
    // ait-2: no clinicalStatus on an entered-in-error AllergyIntolerance.
    allergy.verificationStatus = conceptOf({
      system: ALLERGY_VERIFICATION,
      code: "entered-in-error",
      display: "Entered in Error",
    });
  } else {
    const inactive = row.status === "inactive";
    allergy.clinicalStatus = conceptOf({
      system: ALLERGY_CLINICAL,
      code: inactive ? "inactive" : "active",
      display: inactive ? "Inactive" : "Active",
    });
  }

  const onset = fhirDay(row.startDate);
  if (onset) allergy.onsetDateTime = onset;
  const recorded = toFhirInstant(row.createdAt);
  if (recorded) allergy.recordedDate = recorded;
  const recorder = displayReference(row.recordedByName);
  if (recorder) allergy.recorder = recorder;

  const reactionText = clean(row.reaction);
  const severity = clean(row.severity)?.toLowerCase();
  const knownSeverity = severity && SEVERITIES.has(severity) ? severity : undefined;
  if (reactionText) {
    const reaction: AllergyIntoleranceReaction = { manifestation: [{ text: reactionText }] };
    if (knownSeverity) reaction.severity = knownSeverity as AllergyIntoleranceReaction["severity"];
    allergy.reaction = [reaction];
  }

  // A reaction needs a manifestation, so a severity without reaction text, an unknown severity
  // word and a stop date (AllergyIntolerance has no end date) travel in the note.
  const extra: string[] = [];
  if (severity && (!reactionText || !knownSeverity)) extra.push(`Severity: ${clean(row.severity)}`);
  const ended = fhirDay(row.endDate);
  if (ended && row.status === "inactive") extra.push(`Inactive since ${ended}`);
  const note = annotations(row.note, extra.join(". ") || undefined);
  if (note) allergy.note = note;
  return allergy;
}
