// lib/fhir/mappers/problem.ts
//
// List item `kind = problem` → Condition, category problem-list-item
// (fhir-mapping.md → Field rules → List items).

import type { MapperContext } from "../jobs/types";
import type { Condition } from "./fhirTypes";
import { CATEGORY, CONDITION_CLINICAL, CONDITION_VERIFICATION } from "../systems";
import { toFhirInstant } from "../dates";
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

export function toFhir(row: ListItemRowInput, ctx: MapperContext): Condition {
  if (row.kind !== "problem") throw new Error("problem.toFhir: not a problem item");
  const condition: Condition = {
    resourceType: "Condition",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    category: [conceptOf(CATEGORY.problemListItem)],
    code: itemCode(row),
    subject: patientReference(row.patientId),
  };

  if (row.status === "entered_in_error") {
    // con-5: no clinicalStatus on an entered-in-error Condition (and so no abatement, con-4).
    condition.verificationStatus = conceptOf({
      system: CONDITION_VERIFICATION,
      code: "entered-in-error",
      display: "Entered in Error",
    });
  } else {
    const resolved = row.status === "inactive";
    condition.clinicalStatus = conceptOf({
      system: CONDITION_CLINICAL,
      code: resolved ? "resolved" : "active",
      display: resolved ? "Resolved" : "Active",
    });
  }

  const onset = fhirDay(row.startDate);
  if (onset) condition.onsetDateTime = onset;
  const abatement = fhirDay(row.endDate);
  if (abatement && row.status === "inactive") condition.abatementDateTime = abatement;

  const recorded = toFhirInstant(row.createdAt);
  if (recorded) condition.recordedDate = recorded;
  const recorder = displayReference(row.recordedByName);
  if (recorder) condition.recorder = recorder;
  const note = annotations(row.note);
  if (note) condition.note = note;
  return condition;
}
