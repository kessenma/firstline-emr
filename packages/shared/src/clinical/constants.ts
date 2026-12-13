// Clinical list items: problems, surgeries, family history, allergies, medicines.
// One table (`patient_list_items`) holds all five, told apart by `kind` (plan D2).

export const LIST_ITEM_KINDS = [
  "problem",
  "surgery",
  "family_history",
  "allergy",
  "medication",
] as const;
export type ListItemKind = (typeof LIST_ITEM_KINDS)[number];

export const LIST_ITEM_STATUSES = ["active", "inactive", "entered_in_error"] as const;
export type ListItemStatus = (typeof LIST_ITEM_STATUSES)[number];

export const LIST_ITEM_SOURCES = [
  "clinician",
  "patient",
  "legacy_text",
  "legacy_app",
  "import",
] as const;
export type ListItemSource = (typeof LIST_ITEM_SOURCES)[number];

export const ALLERGY_SEVERITIES = ["mild", "moderate", "severe"] as const;
export type AllergySeverity = (typeof ALLERGY_SEVERITIES)[number];

/** FHIR code system URIs used for list-item codes. */
export const CODE_SYSTEMS = {
  icd10cm: "http://hl7.org/fhir/sid/icd-10-cm",
  /** OpenEMR can read a code written as icd-10-cm back as icd-10; accept both on import. */
  icd10: "http://hl7.org/fhir/sid/icd-10",
  rxnorm: "http://www.nlm.nih.gov/research/umls/rxnorm",
  loinc: "http://loinc.org",
  snomed: "http://snomed.info/sct",
  /** HL7's free "absent or unknown" codes from the International Patient Summary. */
  ipsAbsentUnknown: "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips",
} as const;

/**
 * "No known allergies" is a row, not an empty list. It uses HL7's own free code.
 */
export const NO_KNOWN_ALLERGIES = {
  codeSystem: CODE_SYSTEMS.ipsAbsentUnknown,
  code: "no-known-allergies",
  codeDisplay: "No known allergies",
  text: "No known allergies",
  /** What the old `allergies` text column shows for this row (old apps treat it as "No"). */
  legacyText: "No allergies",
} as const;

/** Strings in the old `allergies` column that mean "no known allergies". Compared case-folded. */
export const LEGACY_NO_ALLERGY_STRINGS = ["no allergies", "none", "no known allergies", "nka", "nkda"];

/** The six old free-text columns on `patients` (snake_case DB names). */
export const LEGACY_COLUMNS = [
  "pmhx",
  "pshx",
  "famhx",
  "allergies",
  "current_meds",
  "prev_meds",
] as const;
export type LegacyColumn = (typeof LEGACY_COLUMNS)[number];

/** camelCase names the API and Drizzle use for the same columns. */
export const LEGACY_COLUMN_CAMEL: Record<LegacyColumn, string> = {
  pmhx: "pmhx",
  pshx: "pshx",
  famhx: "famhx",
  allergies: "allergies",
  current_meds: "currentMeds",
  prev_meds: "prevMeds",
};

/** Which kind (and status) each old column becomes. */
export const LEGACY_COLUMN_KIND: Record<
  LegacyColumn,
  { kind: ListItemKind; status: Extract<ListItemStatus, "active" | "inactive"> }
> = {
  pmhx: { kind: "problem", status: "active" },
  pshx: { kind: "surgery", status: "active" },
  famhx: { kind: "family_history", status: "active" },
  allergies: { kind: "allergy", status: "active" },
  current_meds: { kind: "medication", status: "active" },
  prev_meds: { kind: "medication", status: "inactive" },
};

/** Limits enforced by the API. */
export const LIST_ITEM_LIMITS = {
  textMax: 2000,
  noteMax: 4000,
  shortFieldMax: 255,
  itemsPerRequest: 200,
} as const;

/** Record number display: stored as a number, shown padded to six digits (`000123`). */
export function formatMrn(mrn: number | null | undefined): string {
  if (mrn === null || mrn === undefined || !Number.isFinite(mrn)) return "";
  return String(Math.trunc(mrn)).padStart(6, "0");
}
