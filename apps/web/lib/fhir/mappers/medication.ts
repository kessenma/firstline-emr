// lib/fhir/mappers/medication.ts
//
// List item `kind = medication` (a medicine the patient takes) → MedicationRequest with
// `intent` plan and `reportedBoolean` true (fhir-mapping.md → Field rules → List items).

import type { MapperContext } from "../jobs/types";
import type { Dosage, MedicationRequest } from "./fhirTypes";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import {
  annotations,
  displayReference,
  fhirDay,
  itemCode,
  patientReference,
  resourceMeta,
  type ListItemRowInput,
} from "./common";

const STATUS: Record<ListItemRowInput["status"], MedicationRequest["status"]> = {
  active: "active",
  inactive: "stopped",
  entered_in_error: "entered-in-error",
};

export function toFhir(row: ListItemRowInput, ctx: MapperContext): MedicationRequest {
  if (row.kind !== "medication") throw new Error("medication.toFhir: not a medication item");
  const request: MedicationRequest = {
    resourceType: "MedicationRequest",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    status: STATUS[row.status],
    intent: "plan",
    reportedBoolean: true,
    medicationCodeableConcept: itemCode(row),
    subject: patientReference(row.patientId),
  };

  const authored = toFhirInstant(row.createdAt);
  if (authored) request.authoredOn = authored;
  const requester = displayReference(row.recordedByName);
  if (requester) request.requester = requester;

  // Dose text, and the started / stopped dates as the dosage's bounds.
  const dosage: Dosage = {};
  const doseText = clean(row.doseText);
  if (doseText) dosage.text = doseText;
  const start = fhirDay(row.startDate);
  const end = fhirDay(row.endDate);
  if (start || end) {
    dosage.timing = {
      repeat: { boundsPeriod: { ...(start ? { start } : {}), ...(end ? { end } : {}) } },
    };
  }
  if (Object.keys(dosage).length) request.dosageInstruction = [dosage];

  const note = annotations(row.note);
  if (note) request.note = note;
  return request;
}
