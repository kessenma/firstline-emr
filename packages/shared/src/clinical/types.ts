import type {
  AllergySeverity,
  ListItemKind,
  ListItemSource,
  ListItemStatus,
} from "./constants";

/** Fields every list item has. Dates are `YYYY-MM-DD` strings (or null). */
interface ListItemBase {
  id: string;
  patientId: string;
  kind: ListItemKind;
  /** What the person typed. Always kept, coded or not. */
  text: string;
  /** FHIR system URI, e.g. http://hl7.org/fhir/sid/icd-10-cm. */
  codeSystem: string | null;
  code: string | null;
  codeDisplay: string | null;
  status: ListItemStatus;
  /** Onset / done / started. */
  startDate: string | null;
  /** Resolved / stopped. */
  endDate: string | null;
  note: string | null;
  source: ListItemSource;
  recordedById: string | null;
  recordedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProblemItem extends ListItemBase {
  kind: "problem";
}
export interface SurgeryItem extends ListItemBase {
  kind: "surgery";
}
export interface FamilyHistoryItem extends ListItemBase {
  kind: "family_history";
  /** e.g. "mother", free text. */
  relation: string | null;
}
export interface AllergyItem extends ListItemBase {
  kind: "allergy";
  reaction: string | null;
  severity: AllergySeverity | null;
}
export interface MedicationItem extends ListItemBase {
  kind: "medication";
  doseText: string | null;
}

/** A list item as the API returns it. Kind-specific fields only exist on their kind. */
export type ListItem =
  | ProblemItem
  | SurgeryItem
  | FamilyHistoryItem
  | AllergyItem
  | MedicationItem;

/**
 * The flat row shape (all kind-specific columns present, null where unused). Used by the
 * server and by code that doesn't care about the kind.
 */
export interface ListItemRow extends ListItemBase {
  relation: string | null;
  reaction: string | null;
  severity: AllergySeverity | null;
  doseText: string | null;
}

/** Minimal shape the legacy helpers need. */
export interface LegacyComparableItem {
  kind: ListItemKind;
  text: string;
  status: ListItemStatus;
  code?: string | null;
  codeSystem?: string | null;
  /** Creation order; ISO string or Date. Used to sort summaries. */
  createdAt?: string | Date | null;
}
