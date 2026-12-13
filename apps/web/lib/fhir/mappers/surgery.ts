// lib/fhir/mappers/surgery.ts
//
// List item `kind = surgery` → Procedure, status completed (fhir-mapping.md → List items).
// The person who recorded the surgery goes in `recorder` (who wrote it down), not `performer`
// (who operated): Firstline doesn't know the surgeon of a past operation.

import type { MapperContext } from "../jobs/types";
import type { Procedure } from "./fhirTypes";
import {
  annotations,
  displayReference,
  fhirDay,
  itemCode,
  patientReference,
  resourceMeta,
  type ListItemRowInput,
} from "./common";

export function toFhir(row: ListItemRowInput, ctx: MapperContext): Procedure {
  if (row.kind !== "surgery") throw new Error("surgery.toFhir: not a surgery item");
  const procedure: Procedure = {
    resourceType: "Procedure",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    status: row.status === "entered_in_error" ? "entered-in-error" : "completed",
    code: itemCode(row),
    subject: patientReference(row.patientId),
  };
  const performed = fhirDay(row.startDate);
  if (performed) procedure.performedDateTime = performed;
  const recorder = displayReference(row.recordedByName);
  if (recorder) procedure.recorder = recorder;
  const note = annotations(row.note);
  if (note) procedure.note = note;
  return procedure;
}
