// lib/fhir/mappers/encounter.ts
//
// A visit (`patient_encounters`) → Encounter (fhir-mapping.md → Visits, vitals and labs). Pure.
// Send (P4-C) adapts the output for OpenEMR; files carry it as built here. Input fixture:
// `__fixtures__/firstline/encounter.json`.

import type { Encounter } from "fhir/r4";
import type { EncounterClass, EncounterStatus } from "@firstline/shared/visits";
import type { MapperContext } from "../jobs/types";
import type { Timestamp } from "./fhirTypes";
import { toFhirInstant } from "../dates";
import { clean } from "../text";
import { displayReference, patientReference, resourceMeta } from "./common";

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

/** Relative reference to a visit inside the same Bundle (`Encounter/<id>`). */
export function encounterReference(encounterId: string): { reference: string } {
  return { reference: `Encounter/${encounterId}` };
}

/**
 * One visit → one Encounter. `participant[0].individual.display` = recorded-by name (no
 * Practitioner reference, D9); `location` = the mission's Location when `missionId` is set (the
 * chart download carries that Location too, so the reference resolves inside the file).
 */
export function toFhir(row: EncounterRowInput, ctx: MapperContext): Encounter {
  const encounter: Encounter = {
    resourceType: "Encounter",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    status: encounterStatusToFhir(row.status),
    class: {
      system: ENCOUNTER_CLASS_SYSTEM,
      code: row.class,
      display: ENCOUNTER_CLASS_DISPLAY[row.class] ?? row.class,
    },
    subject: patientReference(row.patientId),
  };
  const individual = displayReference(row.recordedByName);
  if (individual) encounter.participant = [{ individual }];
  const start = toFhirInstant(row.startAt);
  const end = toFhirInstant(row.endAt);
  if (start || end) {
    encounter.period = { ...(start ? { start } : {}), ...(end ? { end } : {}) };
  }
  const reason = clean(row.reasonText);
  if (reason) encounter.reasonCode = [{ text: reason }];
  const mission = clean(row.missionId);
  if (mission) encounter.location = [{ location: { reference: `Location/${mission}` } }];
  return encounter;
}
