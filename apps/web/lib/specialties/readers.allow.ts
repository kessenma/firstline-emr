// The places outside lib/specialties/ that may name `users.doctor_specialty` or
// `patients.specialties` themselves (readers.guard.test.ts). Each entry is one file and one
// kind of use, with exactly how often and why. A use that is not here fails the guard; so does
// an entry whose count no longer fits.
//
// Before adding an entry: a reader asks lib/specialties/read.ts. An entry is for the schema's
// own definition, for another column that happens to share the name, for the tools whose job
// is to compare the lists with the rows, and for the writers until the next phase (G5b) moves
// them behind lib/specialties/assign.ts.

export type ListUseKind = "column" | "columns" | "text" | "name" | "write";

export interface AllowedListUse {
  file: string;
  kind: ListUseKind;
  /** Exactly how many times. One more, or one fewer, fails the guard. */
  count: number;
  why: string;
}

const G5B = "A writer: G5b moves it behind lib/specialties/assign.ts.";
const COMPARES =
  "Its job is to read the lists themselves and hold them against the rows; it changes with the cutover, when the lists go.";

export const ALLOWED_LIST_USES: readonly AllowedListUse[] = [
  // The schema.
  { file: "db/schema/users.ts", kind: "text", count: 1, why: "The schema's own definition of users.doctor_specialty." },
  { file: "db/schema/patients.ts", kind: "text", count: 1, why: "Another column of the same name: the specialty text kept on a prescription (rx_orders.doctor_specialty)." },
  { file: "db/schema/medOrders.ts", kind: "text", count: 1, why: "Another column of the same name: the specialty text kept on a medication order." },

  // Writers, as far as a statement shows the field (the full list is WRITERS_FOR_G5B below).
  { file: "app/api/auth/signup/route.ts", kind: "write", count: 1, why: G5B },
  { file: "app/api/admin/profile-update-requests/[requestId]/route.ts", kind: "write", count: 1, why: G5B },
  { file: "db/testSetup.ts", kind: "write", count: 1, why: `The test database's first account. ${G5B}` },
  { file: "scripts/fix-malformed-patient-data.ts", kind: "write", count: 2, why: `A repair script for lists that are not lists. ${G5B}` },
  { file: "scripts/fix-malformed-patient-data.ts", kind: "column", count: 1, why: "The same repair script reads the list it repairs: the list itself is its subject, not what a patient holds." },

  // Backups carry the columns as they are; the rows are rebuilt from them after a restore.
  { file: "lib/backup/columnMaps.ts", kind: "name", count: 2, why: "A backup's column map: the name of users.doctor_specialty and of the same-named column on orders. A restore writes the column; G5b and the cutover change it." },
  { file: "lib/backup/columnMaps.ts", kind: "columns", count: 1, why: "A backup's column map for patients (its key is called `columns`); not a query." },
  { file: "lib/backup/restoreService.ts", kind: "text", count: 1, why: "A sentence in a restore report, not SQL." },

  // The tools that compare the two sides.
  { file: "scripts/access-snapshot.ts", kind: "text", count: 2, why: `The access snapshot runs the chart rule on the lists beside what the database gives from the rows. ${COMPARES}` },
  { file: "scripts/specialty-report.ts", kind: "text", count: 3, why: `The specialty report counts the lists and the rows. ${COMPARES}` },
];

export interface WriterForG5b {
  file: string;
  /** What it writes and how; every entry names the phase. */
  how: string;
  /** Text the file must still hold, so this list cannot go stale unnoticed. */
  holds: string[];
}

/** Every place that writes one of the two lists today: the work list of G5b. */
export const WRITERS_FOR_G5B: readonly WriterForG5b[] = [
  { file: "app/api/auth/signup/route.ts", how: "G5b: sign-up stores the names a person picked.", holds: [".insert(users)", "doctorSpecialty:"] },
  { file: "app/api/admin/POST/create-user/route.ts", how: "G5b: an admin creates an account with specialties.", holds: ["userData.doctorSpecialty = doctorSpecialty", "db.insert(users)"] },
  { file: "app/api/admin-signup/confirm-account/route.ts", how: "G5b: an invited person confirms their account.", holds: ["updateData.doctorSpecialty = userData.doctorSpecialty"] },
  { file: "app/api/admin/profile-update-requests/[requestId]/route.ts", how: "G5b: an admin approves a change of specialties.", holds: ["doctorSpecialty: approvedValue as string[]"] },
  { file: "app/api/user/[id]/route.ts", how: "G5b: an admin changes a person's specialties; a person removes one of their own.", holds: ["newValues.doctorSpecialty = gatedValues.doctorSpecialty as string[]"] },
  { file: "app/api/patient/route.ts", how: "G5b: a new patient's specialties.", holds: ["patientData.specialties = "] },
  { file: "app/api/patient/[id]/route.ts", how: "G5b: a patient's specialties edited from the chart or the list.", holds: ['specialties: "specialties"'] },
  { file: "app/api/patient/[id]/triage/route.ts", how: "G5b: triage assigns a specialty.", holds: ["updateData.specialties = "] },
  { file: "app/api/patient/drafts/publish/route.ts", how: "G5b: a draft becomes a patient, with its specialties.", holds: ["patientData.specialties = "] },
  { file: "lib/demo/seed.ts", how: "G5b: the demo seed writes staff and patients with their lists.", holds: ["doctorSpecialty: s.specialties ?? []", "specialties: p.specialties"] },
  { file: "lib/demo/visitors.ts", how: "G5b: a demo visitor's own account gets the specialty chosen at the entry.", holds: ["changes.doctorSpecialty = [choice.specialty]", "doctorSpecialty: [choice.specialty]"] },
  { file: "lib/demo/spaces.ts", how: "G5b and the cutover: a demo visitor's copy of the patients copies every column of a row, the list among them.", holds: ["insert into ${sql.identifier(table)}"] },
  { file: "lib/backup/columnMaps.ts", how: "G5b and the cutover: a restore writes the two columns from a backup.", holds: ['doctor_specialty: "doctorSpecialty"', 'specialties: "specialties"'] },
  { file: "db/testSetup.ts", how: "G5b: the test database's first account.", holds: ["doctorSpecialty: ['General Medicine']"] },
  { file: "scripts/fix-malformed-patient-data.ts", how: "G5b: a repair script that rewrites lists that are not lists.", holds: [".update(patients)", "specialties: null"] },
];
