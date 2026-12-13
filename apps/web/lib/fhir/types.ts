// lib/fhir/types.ts
//
// FHIR R4 types used by the exchange code, re-exported from @types/fhir so the rest of the app
// imports them from one place. Plan: docs/features/openemr-compatibility/fhir-mapping.md.
//
// Everything in lib/fhir is pure: no database, no Next.js, no clock read. Callers pass the
// server URL and, where a time is needed, a clock.

export type {
  Address,
  AllergyIntolerance,
  Bundle,
  BundleEntry,
  CodeableConcept,
  Coding,
  Condition,
  ContactPoint,
  DocumentReference,
  Encounter,
  FamilyMemberHistory,
  FhirResource,
  HumanName,
  Identifier,
  Location,
  Meta,
  MedicationRequest,
  Observation,
  OperationOutcome,
  Organization,
  Patient,
  Practitioner,
  Procedure,
  Reference,
  Resource,
} from "fhir/r4";

/** What every mapper needs to know about this server. */
export interface FhirContext {
  /**
   * This Firstline server's public address, e.g. `https://emr.example.org` (no trailing slash
   * needed; it is normalized). Used for `meta.source`, identifier systems and Bundle fullUrls.
   */
  serverUrl: string;
}

/** Returns "now". Passed in so the modules stay pure and tests can pin time. */
export type Clock = () => Date;

/** A stored timestamp as the database driver returns it, or as JSON fixtures hold it. */
export type Timestamp = Date | string;

/**
 * Result of reading a FHIR resource into a Firstline shape. `warnings` are short, content-free
 * reasons (never patient text) that an import preview can show next to the record.
 */
export interface FromFhirResult<T> {
  value: T;
  warnings: string[];
}

/** An identifier found on an incoming resource that isn't one of ours (e.g. OpenEMR's pubpid). */
export interface IncomingIdentifier {
  system: string | null;
  value: string;
  /** `identifier.type.coding[0].code`, e.g. `MR`. */
  typeCode: string | null;
}
