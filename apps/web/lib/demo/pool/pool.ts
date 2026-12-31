// apps/web/lib/demo/pool/pool.ts
//
// The demo's pool of made-up patients (200: 100 telehealth in the shape of Gxza Health's Arabic
// intake form, 100 surgical-mission screenings in the shape of the demo's Amman Orthopedic
// Mission). A demo visitor's "Add demo patients" will later take 5 at random into their own space
// (the table, route and buttons wait for Kyle's answers to DP1-DP7); this file is the data's type,
// where each field lands on today's schema, and what the model is given for each patient.
// Synthetic, not clinician-reviewed: README.md beside it. `labels` are for tests only and must
// never reach a screen or a prompt.
import { BUILTIN_SPECIALTY_FIELDS } from "@/lib/specialties/builtin";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import { offeredSpecialtyNames, type ProfileSpecialtyField } from "@firstline/shared/org";
import type { TriageService, TriageSpecialtyFields } from "@firstline/shared/medgemma";
import telehealthDoc from "./telehealth.json";
import surgicalDoc from "./surgical.json";

export type PoolKind = "telehealth" | "surgical";

/** Test-only answers, set before any model run. Never shown, never sent. */
export interface PoolLabels {
  /** The specialty a triage person would pick first (a name of `specialties` in the file). */
  expectedSpecialty: string;
  /** Other names that would also be a fair first pick. */
  acceptableSpecialties: string[];
  /** The form describes a sign of the WHO-based list the look-first prompt carries. */
  lookFirst: boolean;
  /** Which sign, in the list's words; null when lookFirst is false. */
  dangerSign: string | null;
  /** The form is too thin to suggest (isFormTooThin): the row should say "needs a person". */
  expectNeedsPerson: boolean;
  /** One line for a reviewer. */
  rationale: string;
  /** Surgical only: the priority a mission triage would likely give (patients.priority values). */
  priorityHint?: "Routine" | "Moderate" | "Urgent" | "Emergency";
}

/** Fields both pools share. Comments name the column each one lands on. */
export interface PoolPatientBase {
  /** `th-001`..`th-100`, `sx-001`..`sx-100`: stable, so a test or a write-up can name a case. */
  id: string;
  /** patients.first_name / last_name (invented). */
  firstName: string;
  lastName: string;
  /** patients.gender. The Telegram intake form doesn't ask it today; a seeder writes it. */
  sex: "Male" | "Female";
  /** patients.dob, worked out with dobForAge (lib/demo/sampleIntake.ts). */
  age: number;
  /** patients.country (@firstline/shared/constants countries) and patients.city. */
  country: string;
  city: string;
  /** patients.language. */
  language: string;
  /** patients.phone. Always 000000 plus the case number: not a real number. */
  phone: { countryCode: string; phoneNumber: string };
  /** patients.is_patient / patient_relation (who typed the form). */
  isPatient: boolean;
  patientRelation: string | null;
  /** patients.chief_complaint, as typed. */
  chiefComplaint: string;
  /** patient_list_items kind `problem` (patients.pmhx mirrors them). */
  chronicDiseases: string[];
  /** patient_list_items kind `medication` (patients.current_meds mirrors them). */
  medications: string[];
  /** patient_list_items kind `allergy`; noKnownAllergies writes the "No known allergies" row. */
  allergies: string[];
  noKnownAllergies: boolean;
  /** patients.weight_value with weight_unit `kg`. */
  weightKg: number;
  labels: PoolLabels;
}

/**
 * The Gxza form's answers Firstline has no column for yet (gxza-health.md, "Their intake form"):
 * kept so a later telehealth field set can use them; nothing writes or sends them today.
 */
export interface GxzaIntakeExtras {
  /** One of the form's three choices, in Arabic. */
  severity: string;
  /** Last HbA1c and blood pressure as typed, when the form had them. */
  hba1c: string | null;
  bloodPressure: string | null;
  /** "Do you have a good internet connection?" */
  goodInternet: boolean;
  /** The form's consent; always true (the form can't be sent without it). */
  consent: true;
}

export interface TelehealthPoolPatient extends PoolPatientBase {
  /** Gaza governorate of the area in `city` (from the form's area list), or Egypt. Not a column. */
  region: "North Gaza" | "Gaza City" | "Deir al-Balah" | "Khan Younis" | "Rafah" | "Egypt";
  intake: GxzaIntakeExtras;
}

export interface SurgicalPoolPatient extends PoolPatientBase {
  /** patients.diagnosis / icd10: a referral's diagnosis, when the patient brought one. */
  diagnosis: string | null;
  icd10: string | null;
  /** patient_list_items kind `surgery` (patients.pshx). */
  pastSurgicalHistory: string[];
  /** patients.planned_operation. */
  plannedOperation: string | null;
  /** patients.baseline_ambu. */
  baselineAmbu: "Independent" | "Boot" | "Crutches" | "Walker" | "Non-Ambulatory" | null;
}

export interface PoolFile<P> {
  version: number;
  pool: PoolKind;
  /** Who the specialty prompt says it helps (triageSpecialtySystemPrompt). */
  service: TriageService;
  about: string;
  /** The names the labels use: what a demo visitor of this kind is offered today. */
  specialties: string[];
  patients: P[];
}

export const TELEHEALTH_POOL = telehealthDoc as unknown as PoolFile<TelehealthPoolPatient>;
export const SURGICAL_POOL = surgicalDoc as unknown as PoolFile<SurgicalPoolPatient>;

/**
 * The specialty fields a demo visitor of each kind is offered today: telehealth narrows to the
 * Telehealth preset's fields (packages/shared/src/demo/setup.ts), surgical keeps the demo
 * server's own (orthopedics only; read from the live profile, 31 Dec 2026). pool.test.ts holds
 * the telehealth pair against the preset.
 */
export const POOL_SPECIALTY_FIELD_KEYS: Record<PoolKind, readonly string[]> = {
  telehealth: ["mental_health", "medicine"],
  surgical: ["orthopedics"],
};

/** The names those fields offer, in the catalogue's order (what the specialty prompt lists). */
export function poolSpecialtyNames(kind: PoolKind): string[] {
  const keys = POOL_SPECIALTY_FIELD_KEYS[kind];
  const fields: ProfileSpecialtyField[] = [...BUILTIN_SPECIALTY_FIELDS]
    .filter((f) => keys.includes(f.key))
    .sort((a, b) => a.sort - b.sort)
    .map((f) => ({
      key: f.key,
      name: f.name,
      beta: f.beta,
      specialties: [...f.specialties].sort((a, b) => a.sort - b.sort).map((s) => ({ id: s.key, key: s.key, name: s.name, onPatients: true })),
    }));
  return offeredSpecialtyNames({ specialtyFields: fields }, "patients");
}

/** A list column's old text, as the list rows leave it (one row per line, migration 0063). */
const lines = (items: readonly string[]): string | null => (items.length > 0 ? items.join("\n") : null);

/**
 * What MedGemma would read for a pool patient once seeded (fieldsOf in
 * lib/medgemma/triageSpecialty.ts on the patient row): complaint, the list texts, a referral's
 * diagnosis, age and sex. Never a name, phone or place.
 */
export function poolTriageFields(p: TelehealthPoolPatient | SurgicalPoolPatient): TriageSpecialtyFields {
  const surgical = "diagnosis" in p ? p : null;
  return {
    complaint: p.chiefComplaint,
    diagnosis: surgical?.diagnosis ?? null,
    diagnosisCategory: null,
    icd10: surgical?.icd10 ?? null,
    ageYears: p.age,
    sex: p.sex,
    chronicDiseases: lines(p.chronicDiseases),
    currentMedicines: lines(p.medications),
    allergies: p.allergies.length > 0 ? lines(p.allergies) : p.noKnownAllergies ? NO_KNOWN_ALLERGIES.legacyText : null,
    triageNote: null,
  };
}
