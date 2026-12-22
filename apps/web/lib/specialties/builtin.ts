// apps/web/lib/specialties/builtin.ts
//
// The built-in specialty fields and their specialties, as db/migrations/specialties_mirror.sql
// writes them on every server (plan: docs/features/specialties-and-demo-entry, D4 to D6). This
// list is for code and tests that need to name a built-in row; the SQL file is what a database
// gets, and builtin.test.ts holds the two together.
//
// An id is worked out from the key, so it is the same on every server: the SQL file does
// `md5('firstline:specialty:' || key)::uuid`, and builtinSpecialtyId() does the same here.
import { createHash } from "node:crypto";

export interface BuiltinSpecialty {
  key: string;
  /** The name stored in users.doctor_specialty and patients.specialties. */
  name: string;
  sort: number;
}

export interface BuiltinSpecialtyField {
  key: "orthopedics" | "anesthesia" | "mental_health";
  name: string;
  /** No practitioner of the field has reviewed it yet. */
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
    specialties: [{ key: "mental_health", name: "Mental health", sort: 10 }],
  },
];

function idFrom(text: string): string {
  const hex = createHash("md5").update(text).digest("hex");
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
