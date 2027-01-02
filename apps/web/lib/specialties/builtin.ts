// apps/web/lib/specialties/builtin.ts
//
// The built-in specialty fields and their specialties, as db/migrations/specialties.sql writes
// them on every server (plan: docs/features/specialties-and-demo-entry, "The end state"; the
// Medicine field: docs/features/org-modules/README.md, D7). This
// list is for code and tests that need to name a built-in row; the SQL file is what a database
// gets, and migration.test.ts holds the two together.
//
// An id is worked out from the key, so it is the same on every server: the SQL file does
// `md5('firstline:specialty:' || key)::uuid`, and builtinSpecialtyId() does the same here.
//
// A name on a person or patient that matches no specialty becomes a specialty of the field
// `unsorted` (D32): the database makes it, retired from its first day, with a key and an id
// worked out from the name (unsortedSpecialtyKey, unsortedSpecialtyId).
import { createHash } from "node:crypto";

export interface BuiltinSpecialty {
  key: string;
  /** The specialty's name: what requests and answers say, and what people read. */
  name: string;
  sort: number;
}

export interface BuiltinSpecialtyField {
  key: "orthopedics" | "anesthesia" | "mental_health" | "medicine" | "unsorted";
  name: string;
  /** Shown with the Beta mark: a part of the field still needs review (not its names). */
  beta: boolean;
  /** In use on a new server. An admin switches the others on (a later phase). */
  inUse: boolean;
  sort: number;
  specialties: readonly BuiltinSpecialty[];
}

export const BUILTIN_SPECIALTY_FIELDS: readonly BuiltinSpecialtyField[] = [
  {
    key: "orthopedics",
    name: "Orthopedics",
    beta: false,
    inUse: true,
    sort: 10,
    // The eight names of DoctorSpecialtyList (@firstline/shared), unchanged and in its order.
    specialties: [
      { key: "hand", name: "Hand & Upper Extremity", sort: 10 },
      { key: "foot_and_ankle", name: "Foot & Ankle", sort: 20 },
      { key: "spine", name: "Spine", sort: 30 },
      { key: "sports_arthroscopy", name: "Sports Medicine & Arthroscopy", sort: 40 },
      { key: "trauma", name: "Orthopedic Trauma", sort: 50 },
      { key: "pediatrics", name: "Pediatric Orthopedics", sort: 60 },
      { key: "oncology", name: "Orthopedic Oncology", sort: 70 },
      { key: "total_joints_arthroplasty", name: "Total Joints & Arthroplasty", sort: 80 },
    ],
  },
  {
    key: "anesthesia",
    name: "Anesthesia",
    beta: true,
    inUse: false,
    sort: 20,
    specialties: [{ key: "anesthesia", name: "Anesthesia", sort: 10 }],
  },
  {
    key: "mental_health",
    name: "Mental health",
    beta: true,
    inUse: false,
    sort: 30,
    // Psychiatry and Psychotherapy came with migration 0112 (org-modules D7), from SI 2010/473
    // (see Medicine below).
    specialties: [
      { key: "mental_health", name: "Mental health", sort: 10 },
      // "General psychiatry (also known as psychiatry, …)": the "also known as" name.
      { key: "mental_health_psychiatry", name: "Psychiatry", sort: 20 },
      // "Medical psychotherapy (formerly known as psychotherapy)": the former name.
      { key: "mental_health_psychotherapy", name: "Psychotherapy", sort: 30 },
    ],
  },
  {
    // Migration 0112 (docs/features/org-modules/README.md, D7, "Built-in names and their
    // source"). Every name is from the UK's list of recognised medical specialties: The
    // Postgraduate Medical Education and Training Order of Council 2010 (SI 2010/473), Schedule,
    // and articles 3 and 4 (the General Practitioner Register) for general practice; Crown
    // copyright, Open Government Licence v3.0, credited on the docs' Sources and credits page.
    // A name may differ from its entry only by US spelling, a dropped qualifier or a common name
    // for the same specialty. Keys carry the field: `pediatrics` is Pediatric Orthopedics.
    // No Beta mark: the mark was about a practitioner reviewing names (ORG20).
    key: "medicine",
    name: "Medicine",
    beta: false,
    inUse: false,
    sort: 40,
    specialties: [
      // "general practice" (articles 3 and 4): the common international name.
      { key: "medicine_family", name: "Family medicine", sort: 10 },
      // "General (internal) medicine (formerly known as general medicine)": qualifier dropped.
      { key: "medicine_internal", name: "Internal medicine", sort: 20 },
      // "Paediatrics": US spelling.
      { key: "medicine_pediatrics", name: "Pediatrics", sort: 30 },
      // "Obstetrics and gynaecology": US spelling (ORG21; organizations add "Women's health").
      { key: "medicine_obstetrics_gynecology", name: "Obstetrics and gynecology", sort: 40 },
      // "Dermatology".
      { key: "medicine_dermatology", name: "Dermatology", sort: 50 },
      // "Rheumatology".
      { key: "medicine_rheumatology", name: "Rheumatology", sort: 60 },
      // "Endocrinology and diabetes mellitus (also known as endocrinology)": "mellitus" dropped.
      { key: "medicine_endocrinology_diabetes", name: "Endocrinology and diabetes", sort: 70 },
      // "Cardiology (formerly known as cardio-vascular disease)".
      { key: "medicine_cardiology", name: "Cardiology", sort: 80 },
    ],
  },
  {
    // Names that match nothing. Never offered; empty on a new server.
    key: "unsorted",
    name: "Unsorted",
    beta: false,
    inUse: false,
    sort: 900,
    specialties: [],
  },
];

/** The key of the field that holds names matching no specialty. */
export const UNSORTED_FIELD_KEY = "unsorted";

const md5 = (text: string) => createHash("md5").update(text).digest("hex");

function idFrom(text: string): string {
  const hex = md5(text);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** The id of a built-in field on every server. */
export function builtinFieldId(key: string): string {
  return idFrom(`firstline:specialty_field:${key}`);
}

/** The id of a built-in specialty on every server. */
export function builtinSpecialtyId(key: string): string {
  return idFrom(`firstline:specialty:${key}`);
}

/**
 * The id of the built-in specialty of this name on every server, or null when no built-in
 * specialty has the name. Names are compared as the database compares them.
 */
export function builtinSpecialtyIdOfName(name: string): string | null {
  const wanted = specialtyNameKey(name);
  for (const field of BUILTIN_SPECIALTY_FIELDS) {
    const found = field.specialties.find((s) => specialtyNameKey(s.name) === wanted);
    if (found) return builtinSpecialtyId(found.key);
  }
  return null;
}

/** A name as names are compared: outer white space and case ignored (as the chart rule does). */
export function specialtyNameKey(name: string): string {
  return name.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "").toLowerCase();
}

/** The key the database gives the `unsorted` specialty made for a name. */
export function unsortedSpecialtyKey(name: string): string {
  return `unsorted:${md5(specialtyNameKey(name))}`;
}

/** The id the database gives the `unsorted` specialty made for a name, on every server. */
export function unsortedSpecialtyId(name: string): string {
  return builtinSpecialtyId(unsortedSpecialtyKey(name));
}
