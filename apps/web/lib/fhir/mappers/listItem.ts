// lib/fhir/mappers/listItem.ts
//
// Any `patient_list_items` row → its FHIR resource, by kind (D2).

import type { MapperContext } from "../jobs/types";
import type {
  AllergyIntolerance,
  Condition,
  FamilyMemberHistory,
  MedicationRequest,
  Procedure,
} from "./fhirTypes";
import type { ListItemRowInput } from "./common";
import * as problem from "./problem";
import * as allergy from "./allergy";
import * as medication from "./medication";
import * as surgery from "./surgery";
import * as familyHistory from "./familyHistory";

export type ListItemResource =
  | Condition
  | AllergyIntolerance
  | MedicationRequest
  | Procedure
  | FamilyMemberHistory;

/** FHIR resource type per list-item kind. */
export const LIST_ITEM_RESOURCE_TYPE = {
  problem: "Condition",
  allergy: "AllergyIntolerance",
  medication: "MedicationRequest",
  surgery: "Procedure",
  family_history: "FamilyMemberHistory",
} as const satisfies Record<ListItemRowInput["kind"], ListItemResource["resourceType"]>;

export function toFhir(row: ListItemRowInput, ctx: MapperContext): ListItemResource {
  switch (row.kind) {
    case "problem":
      return problem.toFhir(row, ctx);
    case "allergy":
      return allergy.toFhir(row, ctx);
    case "medication":
      return medication.toFhir(row, ctx);
    case "surgery":
      return surgery.toFhir(row, ctx);
    case "family_history":
      return familyHistory.toFhir(row, ctx);
    default: {
      const kind: never = row.kind;
      throw new Error(`listItem.toFhir: unknown kind ${String(kind)}`);
    }
  }
}
