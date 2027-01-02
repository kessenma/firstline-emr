// The places outside lib/specialties/ that may name the two lists a person's and a patient's
// specialties used to be stored as (`users.doctor_specialty`, `patients.specialties`; the
// cutover dropped both columns) (readers.guard.test.ts). Each entry is one file and one
// kind of use, with exactly how often and why. A use that is not here fails the guard; so does
// an entry whose count no longer fits.
//
// Before adding an entry: a reader asks lib/specialties/read.ts and a writer goes through
// lib/specialties/assign.ts, which checks the names (a row of the specialty tables is chart
// access). An entry is for the schema's own definition, for another column or object that
// happens to share the name, for the tools whose job is to compare the lists with the rows,
// and for the few writes named at the end of this file.

export type ListUseKind = "column" | "columns" | "text" | "name" | "write" | "assigned";

export interface AllowedListUse {
  file: string;
  kind: ListUseKind;
  /** Exactly how many times. One more, or one fewer, fails the guard. */
  count: number;
  why: string;
}

export const ALLOWED_LIST_USES: readonly AllowedListUse[] = [
  // Not the two lists: a draft's own list, and the web session's copy of the names.
  { file: "app/api/patient/drafts/route.ts", kind: "assigned", count: 2, why: "A draft's own list (patient_drafts.specialties): unchecked input until the draft is published, which goes through assign.ts." },
  { file: "lib/auth.ts", kind: "assigned", count: 2, why: "The web session's copy of the names, read through lib/specialties/read.ts; nothing is stored." },

  // Backups still say a person's and a patient's specialties as a list of names on their
  // record, under the names the two columns had; the database has no such column.
  { file: "lib/backup/backupGenerator.ts", kind: "text", count: 2, why: "The two fields of a backup record that carry the names (`doctor_specialty`, `specialties`); the names themselves come from lib/specialties/read.ts. Not a column: the cutover dropped both." },
  { file: "lib/backup/columnMaps.ts", kind: "name", count: 2, why: "A backup's column map: the field of a person's record that carries the names, and the old name of the specialty text on a prescription in the list of names a backup made before the cutover uses. A restore gives the names as rows; see WRITES_NOT_THROUGH_ASSIGN." },
  { file: "lib/backup/columnMaps.ts", kind: "columns", count: 1, why: "A backup's column map for patients (its key is called `columns`); not a query." },
  { file: "lib/backup/restoreService.ts", kind: "text", count: 1, why: "A sentence in a restore report, not SQL." },

  // The tool that compares who holds which chart before and after a change.
  { file: "scripts/access-snapshot.ts", kind: "text", count: 1, why: "The access snapshot reads what each patient holds from the specialty tables itself and calls the result `specialties` beside `patients`: it opens its own read-only connection and imports nothing of the app's, on purpose." },
];

/** A route or library that takes a list from a request: it must call these of assign.ts. */
export interface RouteThroughAssign {
  file: string;
  calls: string[];
}

export const ROUTES_THROUGH_ASSIGN: readonly RouteThroughAssign[] = [
  { file: "app/api/auth/signup/route.ts", calls: ["checkPersonSpecialties", "writePersonSpecialties"] },
  { file: "app/api/admin/POST/create-user/route.ts", calls: ["checkPersonSpecialties", "writePersonSpecialties"] },
  { file: "app/api/admin-signup/confirm-account/route.ts", calls: ["checkPersonSpecialties", "writePersonSpecialties"] },
  // A request is not a write; it is checked so that it only asks for what could be given.
  { file: "app/api/profile-update-requests/route.ts", calls: ["checkPersonSpecialties"] },
  { file: "app/api/admin/profile-update-requests/[requestId]/route.ts", calls: ["checkPersonSpecialties", "writePersonSpecialties"] },
  { file: "app/api/user/[id]/route.ts", calls: ["checkPersonSpecialties", "writePersonSpecialties"] },
  { file: "app/api/patient/route.ts", calls: ["checkPatientSpecialties", "writePatientSpecialties"] },
  { file: "app/api/patient/[id]/route.ts", calls: ["checkPatientSpecialties", "writePatientSpecialties"] },
  { file: "app/api/patient/[id]/triage/route.ts", calls: ["checkPatientSpecialties", "writePatientSpecialties"] },
  { file: "app/api/patient/drafts/publish/route.ts", calls: ["checkPatientSpecialties", "writePatientSpecialties"] },
  // The demo entry's one specialty, on a visitor's own copy.
  { file: "lib/demo/visitors.ts", calls: ["assignPersonSpecialties"] },
  { file: "db/testSetup.ts", calls: ["assignPersonSpecialties"] },
];

/** A write of a list that does not go through assign.ts, and why that is right. */
export interface WriteNotThroughAssign {
  file: string;
  why: string;
  /** Text the file must still hold, so this list cannot go stale unnoticed. */
  holds: string[];
}

export const WRITES_NOT_THROUGH_ASSIGN: readonly WriteNotThroughAssign[] = [
  {
    file: "lib/demo/seed.ts",
    why: "The demo seed writes whole made-up rows on a database it has just emptied: what a seeded person or patient holds is rows of the two tables, each naming a built-in specialty by its id; a test holds that each is a specialty of a field in use.",
    holds: ["db.insert(t.userSpecialties).values(", "db.insert(t.patientSpecialties).values(", "builtinSpecialtyIdOfName(specialty)"],
  },
  {
    file: "lib/demo/visitors.ts",
    why: "A demo visitor's account starts as a copy of a seeded account: its row, and the rows of what the seeded account holds; the specialty chosen at the entry is then given through assign.ts, with the fields of the entry's setup answer.",
    holds: ["...template,", "insert into user_specialties (user_id, specialty_id, position)", "giveCopyOneSpecialty(tx, userId, choice.specialty, now, choice.setup)"],
  },
  {
    file: "lib/demo/telehealthClinicians.ts",
    why: "A telehealth demo visitor's made-up clinicians are written whole in the visitor's own space, one built-in Medicine or mental health name each (a test holds which). assign.ts would refuse those names: the demo server keeps those fields off for everyone else.",
    holds: ["putBackPersonSpecialties(handle, id, [c.specialty])"],
  },
  {
    file: "lib/demo/spaces.ts",
    why: "A demo visitor's copy of the seeded patients copies every row of the space's tables, patient_specialties among them; the specialties are the seed's.",
    holds: ["insert into ${sql.identifier(table)}", '"patient_specialties",'],
  },
  {
    file: "lib/backup/restoreService.ts",
    why: "A restore puts back what a backup held, names from before this rule too: refusing one would lose data. A name that matches no specialty is kept as a retired one (plan D32).",
    holds: ["putBackPersonSpecialties(db, id, names)", "putBackPatientSpecialties(db, id, names)"],
  },
];
