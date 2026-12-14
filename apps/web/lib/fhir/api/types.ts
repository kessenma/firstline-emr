// lib/fhir/api/types.ts
//
// The read-only FHIR API's shared shapes (OpenEMR plan, Phase 7 → RD1–RD22). Pure types and
// small constant lists; no database or Next imports, so the schema, the route and the packages
// (P7-A token, P7-B read/search, P7-C bulk, P7-D admin) can all import it.
// Route request/response shapes live in ./api.ts.

/** Which patients a client reads (RD6, Q131). */
export const PATIENT_SCOPES = ["all", "missions"] as const;
export type PatientScope = (typeof PATIENT_SCOPES)[number];

/** What a request did, for usage counts (RD13). */
export const API_INTERACTIONS = ["token", "read", "search", "export", "status", "file"] as const;
export type ApiInteraction = (typeof API_INTERACTIONS)[number];

/** Why a request was refused, for usage counts (RD13). */
export const REFUSAL_REASONS = ["scope", "rate", "not_found", "bad_request", "auth"] as const;
export type RefusalReason = (typeof REFUSAL_REASONS)[number];

/** Bulk export levels (S5, RD21). */
export const EXPORT_LEVELS = ["system", "patient", "group"] as const;
export type ExportLevel = (typeof EXPORT_LEVELS)[number];

/**
 * Resource types a client can be given. The patient-data types follow `support.ts` rows with
 * `fileExport` yes (checked by capability.test.ts); Group is the missions (RD21).
 */
export const API_RESOURCE_TYPES = [
  "Patient",
  "Condition",
  "AllergyIntolerance",
  "MedicationRequest",
  "Procedure",
  "FamilyMemberHistory",
  "Encounter",
  "Observation",
  "DocumentReference",
  "CareTeam",
  "Organization",
  "Location",
  "Practitioner",
  "Group",
] as const;
export type ApiResourceType = (typeof API_RESOURCE_TYPES)[number];

/** Types unticked when an admin registers a client (Q132). */
export const UNTICKED_BY_DEFAULT: readonly ApiResourceType[] = ["Practitioner", "CareTeam"];

/** Types that belong to a patient (filtered by the client's patient scope). */
export const PATIENT_RESOURCE_TYPES: readonly ApiResourceType[] = [
  "Patient",
  "Condition",
  "AllergyIntolerance",
  "MedicationRequest",
  "Procedure",
  "FamilyMemberHistory",
  "Encounter",
  "Observation",
  "DocumentReference",
  "CareTeam",
];

/** A permission a scope grants: `r` read by id, `s` search (S3; writes are never granted). */
export type ApiPermission = "r" | "s";

/** One granted scope, as parsed (RD16). */
export interface ApiScope {
  /** A resource type, or "*" for every type the client was given. */
  type: ApiResourceType | "*";
  permissions: ApiPermission[];
  /** v1 (`.read`) or v2 (`.rs`): the answer uses the words the client asked in (S3). */
  version: 1 | 2;
}

/** What a token may do, per resource type, after intersecting with the client row. */
export interface GrantedScopes {
  scopes: ApiScope[];
  /** The `scope` string to return to the client. */
  text: string;
}

/** The client as the guard and handlers see it (from `fhir_api_clients`). */
export interface ApiClient {
  id: string;
  name: string;
  resourceTypes: ApiResourceType[];
  bulkAllowed: boolean;
  patientScope: PatientScope;
  missionIds: string[];
  revokedAt: Date | null;
}

/**
 * Which rows a source reads for an API request (RD6, RD7, RD10). Export-all passes none. All
 * fields narrow; none widens. Times compare the source row's `updated_at`.
 */
export interface ApiFilter {
  /** null = every patient (an All-patients client); otherwise patients in these missions. */
  missionIds: string[] | null;
  /** Only these patients (search by `patient`, read by id). */
  patientIds?: string[];
  /** Rows changed after this time (`_since`, `_lastUpdated=gt`). */
  since?: Date;
  /** Rows changed at or before this time (`_until`, `transactionTime`). */
  until?: Date;
}

/** API error kinds (RD17); the OperationOutcome text per kind is in errors.ts. */
export const API_ERROR_CODES = [
  "not_found",
  "gone",
  "forbidden",
  "invalid_token",
  "bad_request",
  "unsupported",
  "too_many_requests",
  "not_implemented",
  "server_error",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** A resource the API served that was deleted outright (RD18). */
export interface DeletedResource {
  resourceType: string;
  resourceId: string;
  /** Null for resources of no patient (Location). */
  patientId: string | null;
  /** The patient's mission when deleted; the mission itself for Location. */
  missionId: string | null;
}

/** A stored deletion record (`fhir_deleted_resources`). */
export interface DeletionRecord extends DeletedResource {
  id: number;
  deletedAt: Date;
}

/** What a removal takes away from one patient (RD18). `patient` = the whole patient. */
export interface PatientRemoval {
  patient?: boolean;
  listItemIds?: readonly string[];
  noteIds?: readonly string[];
  encounterIds?: readonly string[];
  observationIds?: readonly string[];
  rxItemIds?: readonly string[];
}
