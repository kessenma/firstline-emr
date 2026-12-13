// lib/fhir/systems.ts
//
// Code system, identifier system and category URIs used by the mappers. All of these are free to
// use (HL7, NLM, the US government's ICD-10-CM); nothing here needs a licence (D16).

// ── Code systems ─────────────────────────────────────────────────────────────────────────────

/** ICD-10-CM, the edition OpenEMR loads and Firstline ships (O12). */
export const ICD10_CM = "http://hl7.org/fhir/sid/icd-10-cm";
/** WHO ICD-10. OpenEMR can read an icd-10-cm code back under this system; import accepts both. */
export const ICD10 = "http://hl7.org/fhir/sid/icd-10";
export const RXNORM = "http://www.nlm.nih.gov/research/umls/rxnorm";
export const LOINC = "http://loinc.org";
/** Imported SNOMED codes are kept as sent; Firstline never codes in SNOMED itself. */
export const SNOMED = "http://snomed.info/sct";
/** Language tags in `Patient.communication`. */
export const BCP47 = "urn:ietf:bcp:47";

/** HL7's own "no known allergies" code (IPS absent/unknown list), free to use (D16). */
export const ABSENT_UNKNOWN_IPS = "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips";
export const NO_KNOWN_ALLERGIES_CODE = "no-known-allergies";

/** Both ICD-10 system names, for matching incoming codes. */
export const ICD10_SYSTEMS: readonly string[] = [ICD10_CM, ICD10];

// ── Categories and statuses ──────────────────────────────────────────────────────────────────

export const CONDITION_CATEGORY = "http://terminology.hl7.org/CodeSystem/condition-category";
export const US_CORE_CONDITION_CATEGORY =
  "http://hl7.org/fhir/us/core/CodeSystem/condition-category";
export const CONDITION_CLINICAL = "http://terminology.hl7.org/CodeSystem/condition-clinical";
export const CONDITION_VERIFICATION = "http://terminology.hl7.org/CodeSystem/condition-ver-status";
export const ALLERGY_CLINICAL = "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical";
export const ALLERGY_VERIFICATION =
  "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification";
export const OBSERVATION_CATEGORY = "http://terminology.hl7.org/CodeSystem/observation-category";
export const MEDICATION_REQUEST_CATEGORY =
  "http://terminology.hl7.org/CodeSystem/medicationrequest-category";
export const ORGANIZATION_TYPE = "http://terminology.hl7.org/CodeSystem/organization-type";
/** HL7 v2 table 0203: identifier types (`MR` = medical record number). */
export const IDENTIFIER_TYPE = "http://terminology.hl7.org/CodeSystem/v2-0203";

/** Codes in the category systems above, as the mappers use them. */
export const CATEGORY = {
  problemListItem: {
    system: CONDITION_CATEGORY,
    code: "problem-list-item",
    display: "Problem List Item",
  },
  encounterDiagnosis: {
    system: CONDITION_CATEGORY,
    code: "encounter-diagnosis",
    display: "Encounter Diagnosis",
  },
  healthConcern: {
    system: US_CORE_CONDITION_CATEGORY,
    code: "health-concern",
    display: "Health Concern",
  },
  socialHistory: {
    system: OBSERVATION_CATEGORY,
    code: "social-history",
    display: "Social History",
  },
  vitalSigns: { system: OBSERVATION_CATEGORY, code: "vital-signs", display: "Vital Signs" },
  laboratory: { system: OBSERVATION_CATEGORY, code: "laboratory", display: "Laboratory" },
  outpatient: { system: MEDICATION_REQUEST_CATEGORY, code: "outpatient", display: "Outpatient" },
  community: { system: MEDICATION_REQUEST_CATEGORY, code: "community", display: "Community" },
} as const;

export const IDENTIFIER_TYPE_MR = {
  system: IDENTIFIER_TYPE,
  code: "MR",
  display: "Medical record number",
} as const;

// ── Firstline's own systems ──────────────────────────────────────────────────────────────────

/** `https://emr.example.org/` → `https://emr.example.org`. Keeps any path the server lives under. */
export function normalizeServerUrl(serverUrl: string): string {
  return serverUrl.trim().replace(/\/+$/, "");
}

/** Identifier system for this server's record numbers: `<server URL>/ns/mrn`. */
export function mrnSystem(serverUrl: string): string {
  return `${normalizeServerUrl(serverUrl)}/ns/mrn`;
}

/**
 * Base URL of this server's FHIR endpoint (planned read API, C4). Used for Bundle `fullUrl`s so
 * relative references (`Patient/<id>`) inside a Bundle resolve against the entries.
 */
export function fhirBaseUrl(serverUrl: string): string {
  return `${normalizeServerUrl(serverUrl)}/api/fhir`;
}
