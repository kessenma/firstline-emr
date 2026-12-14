// lib/fhir/mappers/encounter.ts
//
// A visit (`patient_encounters`) → Encounter (fhir-mapping.md → Visits, vitals and labs).
// P4-0 contract: the input shape, the status and class rules, and the signature. P4-B writes
// `toFhir`; until then it throws, and send (P4-C) codes against the signature and the input
// fixture `__fixtures__/firstline/encounter.json`.

import type { Encounter } from "fhir/r4";
import type { EncounterClass, EncounterStatus } from "@firstline/shared/visits";
import type { MapperContext } from "../jobs/types";
import type { Timestamp } from "./fhirTypes";

/** FHIR v3 ActCode system for `Encounter.class`. */
export const ENCOUNTER_CLASS_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-ActCode";

export const ENCOUNTER_CLASS_DISPLAY: Record<EncounterClass, string> = {
  AMB: "ambulatory",
  VR: "virtual",
  HH: "home health",
  FLD: "field",
};

export interface EncounterRowInput {
  id: string;
  patientId: string;
  class: EncounterClass;
  status: EncounterStatus;
  startAt: Timestamp;
  endAt?: Timestamp | null;
  reasonText?: string | null;
  missionId?: string | null;
  recordedByName?: string | null;
  updatedAt?: Timestamp | null;
}

/** Firstline status → FHIR R4 `Encounter.status`. */
export function encounterStatusToFhir(status: EncounterStatus): Encounter["status"] {
  switch (status) {
    case "planned":
      return "planned";
    case "in_progress":
      return "in-progress";
    case "finished":
      return "finished";
    case "cancelled":
      return "cancelled";
    case "entered_in_error":
      return "entered-in-error";
  }
}

/**
 * One visit → one Encounter. `participant[0].individual.display` = recorded-by name (no
 * Practitioner reference, D9); `location` = the mission's Location when `missionId` is set.
 */
export function toFhir(row: EncounterRowInput, ctx: MapperContext): Encounter {
  void row;
  void ctx;
  throw new Error("encounter mapper: not built yet (P4-B)");
}
