// apps/web/lib/demo/pool/pool.ts
//
// The demo's pool of made-up patients (200: 100 telehealth in the shape of a Gaza telehealth NGO's intake
// form, 100 surgical-mission screenings in the shape of the demo's Amman Orthopedic Mission).
// A demo visitor's "Add demo patients" takes 5 at random into their own space, in Arabic,
// English or a mix (table: poolTable.ts; route and rules: ../addPatients.ts).
//
// Every case is written in each language of the file's `languages` (Kyle's DP3): what people
// type lives under `text.<language>`, everything else (age, sex, area, vitals, labels) once,
// outside. A new language is one more key in each `text` and in `languages`: no type or schema
// change (checkPoolLanguages and the test hold that). This file is the type, where each field
// lands on today's schema, the checks, and what the model is given. Synthetic, not
// clinician-reviewed: README.md beside it. `labels` are for tests only: never on a screen or in a
// prompt.
import { BUILTIN_SPECIALTY_FIELDS } from "@/lib/specialties/builtin";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import { offeredSpecialtyNames, type ProfileSpecialtyField } from "@firstline/shared/org";
import { isFormTooThin, type TriageService, type TriageSpecialtyFields } from "@firstline/shared/medgemma";
import telehealthDoc from "./telehealth.json";
import surgicalDoc from "./surgical.json";

export type PoolKind = "telehealth" | "surgical";

/** A language key (ISO 639-1). The files list theirs in `languages`. */
export type PoolLanguage = string;

/** patients.language for each key; a new language adds its name here. */
export const POOL_LANGUAGE_NAMES: Readonly<Record<PoolLanguage, string>> = { ar: "Arabic", en: "English" };

/** Test-only answers, set before any model run, the same in every language. Never shown, never sent. */
export interface PoolLabels {
  /** The specialty a triage person would pick first (a name of `specialties` in the file). */
  expectedSpecialty: string;
  /** Other names that would also be a fair first pick. */
  acceptableSpecialties: string[];
  /** The form describes a sign of the WHO-based list the look-first prompt carries. */
  lookFirst: boolean;
  /** Which sign, in the list's words; null when lookFirst is false. */
  dangerSign: string | null;
  /** The form is too thin to suggest (isFormTooThin), in every language: "needs a person". */
  expectNeedsPerson: boolean;
  /** One line for a reviewer. */
  rationale: string;
  /** Surgical only: the priority a mission triage would likely give (patients.priority values). */
  priorityHint?: "Routine" | "Moderate" | "Urgent" | "Emergency";
}

/** What a person types, in one language. Comments name the column each lands on. */
export interface PoolText {
  /** patients.first_name / last_name (invented; the same person in each script). */
  firstName: string;
  lastName: string;
  /** patients.city: the area, governorate or town as that language writes it. */
  city: string;
  /** patients.chief_complaint, as typed. */
  chiefComplaint: string;
  /** patient_list_items kind `problem` (patients.pmhx mirrors them). */
  chronicDiseases: string[];
  /** patient_list_items kind `medication` (patients.current_meds mirrors them). */
  medications: string[];
  /** patient_list_items kind `allergy`. */
  allergies: string[];
}

export interface SurgicalPoolText extends PoolText {
  /** patients.diagnosis: a referral's diagnosis, when the patient brought one. */
  diagnosis: string | null;
  /** patient_list_items kind `surgery` (patients.pshx). */
  pastSurgicalHistory: string[];
  /** patients.planned_operation. */
  plannedOperation: string | null;
}

/** Fields both pools share, in no language. */
export interface PoolPatientBase<T extends PoolText = PoolText> {
  /** `th-001`..`th-100`, `sx-001`..`sx-100`: stable, so a test or a write-up can name a case. */
  id: string;
  /** The language the author wrote the case in first; the others were written from it. */
  firstWrittenIn: PoolLanguage;
  /** patients.gender. The Telegram intake form doesn't ask it today; a seeder writes it. */
  sex: "Male" | "Female";
  /** patients.dob, worked out with dobForAge (lib/demo/addPatients.ts). */
  age: number;
  /** patients.country (@firstline/shared/constants countries). */
  country: string;
  /** patients.phone. Always 000000 plus the case number: not a real number. */
  phone: { countryCode: string; phoneNumber: string };
  /** patients.is_patient / patient_relation (who typed the form; the column's English value). */
  isPatient: boolean;
  patientRelation: string | null;
  /** Writes the "No known allergies" list row. */
  noKnownAllergies: boolean;
  /** patients.weight_value with weight_unit `kg`. */
  weightKg: number;
  /** One entry per language of the file. */
  text: Record<PoolLanguage, T>;
  labels: PoolLabels;
}

/**
 * The telehealth form's answers Firstline has no column for yet (client research notes, "Their intake form"):
 * kept so a later telehealth field set can use them; nothing writes or sends them today.
 */
export interface TelehealthIntakeExtras {
  /** The form's three choices (أعراض خفيفة / متوسطة الشدة / أعراض شديدة). */
  severity: "mild" | "moderate" | "severe";
  /** Last HbA1c and blood pressure as typed, when the form had them. */
  hba1c: string | null;
  bloodPressure: string | null;
  /** "Do you have a good internet connection?" */
  goodInternet: boolean;
  /** The form's consent; always true (the form can't be sent without it). */
  consent: true;
}

export interface TelehealthPoolPatient extends PoolPatientBase<PoolText> {
  /** Gaza governorate of the area (from the form's area list), or Egypt. Not a column. */
  region: "North Gaza" | "Gaza City" | "Deir al-Balah" | "Khan Younis" | "Rafah" | "Egypt";
  intake: TelehealthIntakeExtras;
}

export interface SurgicalPoolPatient extends PoolPatientBase<SurgicalPoolText> {
  /** patients.icd10 (a code, the same in every language). */
  icd10: string | null;
  /** patients.baseline_ambu. */
  baselineAmbu: "Independent" | "Boot" | "Crutches" | "Walker" | "Non-Ambulatory" | null;
}

export type PoolPatient = TelehealthPoolPatient | SurgicalPoolPatient;

export interface PoolFile<P extends PoolPatient = PoolPatient> {
  version: number;
  pool: PoolKind;
  /** Who the specialty prompt says it helps (triageSpecialtySystemPrompt). */
  service: TriageService;
  /** Every case has text in each of these, and in no other. */
  languages: PoolLanguage[];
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
 * What MedGemma would read for a pool patient seeded in `lang` (fieldsOf in
 * lib/medgemma/triageSpecialty.ts on the patient row): complaint, the list texts, a referral's
 * diagnosis, age and sex. Never a name, phone or place.
 */
export function poolTriageFields(p: PoolPatient, lang: PoolLanguage): TriageSpecialtyFields {
  const t = p.text[lang];
  if (!t) throw new Error(`${p.id} has no ${lang} text`);
  const st = "diagnosis" in t ? (t as SurgicalPoolText) : null;
  return {
    complaint: t.chiefComplaint,
    diagnosis: st?.diagnosis ?? null,
    diagnosisCategory: null,
    icd10: "icd10" in p ? p.icd10 : null,
    ageYears: p.age,
    sex: p.sex,
    chronicDiseases: lines(t.chronicDiseases),
    currentMedicines: lines(t.medications),
    allergies: t.allergies.length > 0 ? lines(t.allergies) : p.noKnownAllergies ? NO_KNOWN_ALLERGIES.legacyText : null,
    triageNote: null,
  };
}

const TEXT_KEYS: Record<PoolKind, readonly string[]> = {
  telehealth: ["allergies", "chiefComplaint", "chronicDiseases", "city", "firstName", "lastName", "medications"],
  surgical: ["allergies", "chiefComplaint", "chronicDiseases", "city", "diagnosis", "firstName", "lastName", "medications", "pastSurgicalHistory", "plannedOperation"],
};
const LIST_KEYS = ["chronicDiseases", "medications", "allergies", "pastSurgicalHistory"] as const;

/**
 * The language rules of a pool file, for any set of languages: every case has text in exactly
 * the file's languages, each with the same fields; lists hold as many rows in each language
 * (the same items, translated); a field empty in one language is empty in all; and the
 * too-thin label holds in every language. Returns one line per problem (empty = fine).
 */
export function checkPoolLanguages(doc: PoolFile): string[] {
  const errors: string[] = [];
  const want = [...doc.languages].sort();
  if (want.length === 0) errors.push("no languages");
  if (new Set(want).size !== want.length) errors.push("a language is listed twice");
  for (const lang of want) if (!/^[a-z]{2}$/.test(lang)) errors.push(`language key ${lang} is not ISO 639-1`);
  const keys = [...TEXT_KEYS[doc.pool]].sort();
  for (const p of doc.patients) {
    const have = Object.keys(p.text ?? {}).sort();
    if (have.join() !== want.join()) {
      errors.push(`${p.id}: text in [${have}] but the file lists [${want}]`);
      continue;
    }
    if (!want.includes(p.firstWrittenIn)) errors.push(`${p.id}: firstWrittenIn ${p.firstWrittenIn} is not a listed language`);
    const first = p.text[want[0]] as unknown as Record<string, unknown>;
    for (const lang of want) {
      const t = p.text[lang] as unknown as Record<string, unknown>;
      const tk = Object.keys(t).sort();
      if (tk.join() !== keys.join()) errors.push(`${p.id}.${lang}: fields [${tk}]`);
      for (const k of ["firstName", "lastName", "city", "chiefComplaint"]) {
        if (typeof t[k] !== "string" || (t[k] as string).trim() === "") errors.push(`${p.id}.${lang}.${k} is empty`);
      }
      for (const k of LIST_KEYS) {
        if (!(k in t)) continue;
        const a = t[k] as unknown[];
        const b = first[k] as unknown[];
        if (!Array.isArray(a) || a.some((x) => typeof x !== "string" || x.trim() === "")) errors.push(`${p.id}.${lang}.${k} is not a list of text`);
        else if (a.length !== b.length) errors.push(`${p.id}.${lang}.${k}: ${a.length} rows, ${want[0]} has ${b.length}`);
      }
      for (const k of ["diagnosis", "plannedOperation"]) {
        if (k in t && (t[k] === null) !== (first[k] === null)) errors.push(`${p.id}.${lang}.${k}: filled in one language only`);
      }
      if (isFormTooThin(poolTriageFields(p, lang)) !== p.labels.expectNeedsPerson) {
        errors.push(`${p.id}.${lang}: too-thin rule disagrees with expectNeedsPerson`);
      }
    }
  }
  return errors;
}
