// lib/patient/chartChangeText.ts
// Words for the chart's History (components/patient-chart/ChartHistory.tsx): field names, values,
// who made a change and through what. Pure and free of server imports, so the browser bundle can
// use it; tests in lib/patient/chartChanges.test.ts.

import { formatDob } from "@firstline/shared/patient-utils";
import type {
  ChartChangeAction,
  ChartChangeActor,
  ChartChangeVia,
  ChartFieldChange,
} from "@firstline/shared/patient-portal";

/** Field names as the chart's forms label them. */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  // Patient details (lib/patient/patientDetails.ts → PATIENT_DETAIL_FIELDS)
  firstName: "First name",
  lastName: "Last name",
  dob: "Date of birth",
  gender: "Gender",
  phone: "Phone",
  email: "Email",
  city: "City",
  country: "Country",
  language: "Language spoken",
  occupation: "Job/Occupation",
  chiefComplaint: "Chief complaint",
  diagnosis: "Diagnosis",
  diagnosisCat: "Diagnosis category",
  icd10: "ICD-10",
  baselineAmbu: "Baseline mobility",
  heightValue: "Height",
  heightUnit: "Height unit",
  weightValue: "Weight",
  weightUnit: "Weight unit",
  bmi: "BMI",
  smokeCount: "Smoking status",
  drinkCount: "Alcohol use",
  otherDrugs: "Drug use",
  isPatient: "Form filled in by the patient",
  patientRelation: "Relation to the patient",
  genderPreference: "Gender preference",
  previouslyRegistered: "Registered before",
  // List items (lib/clinical/listItems.ts → RECORDED_ITEM_FIELDS)
  text: "Entry",
  status: "Status",
  codeSystem: "Code system",
  code: "Code",
  codeDisplay: "Code name",
  startDate: "Start date",
  endDate: "End date",
  note: "Note",
  relation: "Relation",
  reaction: "Reaction",
  severity: "Severity",
  doseText: "Dose",
};

/** The label of a recorded field (the field's own name when it has none). */
export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

const STATUS_WORDS: Readonly<Record<string, string>> = {
  active: "active",
  inactive: "inactive",
  entered_in_error: "removed (entered in error)",
};

/** A recorded value in words; "(empty)" for none. */
export function valueText(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "(empty)";
  if (field === "dob") return formatDob(value) || String(value);
  if (field === "status" && typeof value === "string") return STATUS_WORDS[value] ?? value;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (field === "phone" && typeof value === "object") {
    const p = value as { countryCode?: unknown; phoneNumber?: unknown };
    const text = [p.countryCode, p.phoneNumber].filter((v) => typeof v === "string" && v).join(" ");
    return text || "(empty)";
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** One field's change in words: "City: Amman → Zarqa". */
export function fieldChangeText(change: ChartFieldChange): string {
  return `${fieldLabel(change.field)}: ${valueText(change.field, change.before)} → ${valueText(change.field, change.after)}`;
}

const ACTION_WORDS: Readonly<Record<ChartChangeAction, string>> = {
  create: "Added",
  update: "Changed",
  remove: "Removed",
};

export function actionText(action: ChartChangeAction): string {
  return ACTION_WORDS[action] ?? action;
}

const VIA_WORDS: Readonly<Record<ChartChangeVia, string>> = {
  web: "web",
  phone: "phone app",
  portal: "patient portal",
  import: "import",
};

export function viaText(via: ChartChangeVia): string {
  return VIA_WORDS[via] ?? via;
}

/** What a History row needs to say who made a change. */
export interface ChangeActorFacts {
  actor: ChartChangeActor;
  actorName: string | null;
  /** The account type in words (e.g. "Clinician"), or null. */
  roleWord: string | null;
  via: ChartChangeVia;
}

/**
 * Who made a change, in words: the staff member's name and role, "The patient", or an import.
 * Through what follows after a dot where it adds something: "Omar Khalil (Clinician) · web".
 */
export function actorText(facts: ChangeActorFacts): string {
  if (facts.actor === "patient") {
    return facts.via === "web" ? "The patient (intake form)" : `The patient · ${viaText(facts.via)}`;
  }
  if (facts.actor === "system") {
    return facts.via === "import" ? "Import from another system" : facts.actorName || "System";
  }
  const name = facts.actorName || "A staff member";
  const who = facts.roleWord ? `${name} (${facts.roleWord})` : name;
  return `${who} · ${viaText(facts.via)}`;
}

/** The History key of a change: a list item's id, or "patient" for the details block. */
export function historyKey(row: { target: string; targetId: string | null }): string {
  return row.target === "patient" ? "patient" : (row.targetId ?? "");
}

/**
 * Who made the newest change of each History key, from rows newest first (as the route answers).
 * The chart shows "From patient" where that was the patient.
 */
export function newestActors(
  rows: readonly { target: string; targetId: string | null; actor: ChartChangeActor }[],
): Map<string, ChartChangeActor> {
  const out = new Map<string, ChartChangeActor>();
  for (const row of rows) {
    const key = historyKey(row);
    if (key && !out.has(key)) out.set(key, row.actor);
  }
  return out;
}
