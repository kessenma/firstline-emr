// lib/fhir/mappers/fhirTypes.ts
//
// FHIR R4 types the outgoing mappers use that lib/fhir/types.ts doesn't re-export yet.
// Lead: these can move into lib/fhir/types.ts; then this file re-exports from there.

export type {
  AllergyIntolerance,
  AllergyIntoleranceReaction,
  Annotation,
  Attachment,
  Bundle,
  CareTeam,
  CareTeamParticipant,
  CodeableConcept,
  Coding,
  Condition,
  DocumentReference,
  Dosage,
  FamilyMemberHistory,
  FhirResource,
  Meta,
  MedicationRequest,
  Observation,
  Patient,
  Procedure,
  Reference,
} from "fhir/r4";
export type { Timestamp } from "../types";
