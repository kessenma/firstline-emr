// lib/fhir/mappers/familyHistory.ts
//
// List item `kind = family_history` → FamilyMemberHistory (fhir-mapping.md → List items).

import type { MapperContext } from "../jobs/types";
import type { FamilyMemberHistory } from "./fhirTypes";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import {
  annotations,
  fhirDay,
  itemCode,
  patientReference,
  resourceMeta,
  type ListItemRowInput,
} from "./common";

export function toFhir(row: ListItemRowInput, ctx: MapperContext): FamilyMemberHistory {
  if (row.kind !== "family_history") throw new Error("familyHistory.toFhir: not a family history item");
  const history: FamilyMemberHistory = {
    resourceType: "FamilyMemberHistory",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    status: row.status === "entered_in_error" ? "entered-in-error" : "completed",
    patient: patientReference(row.patientId),
    relationship: { text: clean(row.relation) ?? "unknown" },
    condition: [{ code: itemCode(row) }],
  };
  const date = toFhirInstant(row.createdAt);
  if (date) history.date = date;
  const since = fhirDay(row.startDate);
  const note = annotations(row.note, since ? `Since ${since}` : undefined);
  if (note) history.note = note;
  return history;
}
