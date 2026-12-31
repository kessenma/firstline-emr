// The places outside lib/specialties/ that may name `users.doctor_specialty` or
// `patients.specialties` themselves (readers.guard.test.ts). Each entry is one file and one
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

const COMPARES =
  "Its job is to read the lists themselves and hold them against the rows; it changes with the cutover, when the lists go.";

export const ALLOWED_LIST_USES: readonly AllowedListUse[] = [
  // The schema.
  { file: "db/schema/users.ts", kind: "text", count: 1, why: "The schema's own definition of users.doctor_specialty." },
  { file: "db/schema/patients.ts", kind: "text", count: 1, why: "Another column of the same name: the specialty text kept on a prescription (rx_orders.doctor_specialty)." },
  { file: "db/schema/medOrders.ts", kind: "text", count: 1, why: "Another column of the same name: the specialty text kept on a medication order." },

  // Not the two columns: a draft's own list, and the web session's copy of the names.
  { file: "app/api/patient/drafts/route.ts", kind: "assigned", count: 2, why: "A draft's own list (patient_drafts.specialties): unchecked input until the draft is published, which goes through assign.ts." },
  { file: "lib/auth.ts", kind: "assigned", count: 2, why: "The web session's copy of the names, read through lib/specialties/read.ts; nothing is stored." },

  // Writes that do not go through assign.ts (each is in WRITES_NOT_THROUGH_ASSIGN below).
  { file: "lib/demo/seed.ts", kind: "write", count: 3, why: "The demo seed writes whole made-up rows; see WRITES_NOT_THROUGH_ASSIGN." },
  { file: "lib/demo/telehealthClinicians.ts", kind: "write", count: 1, why: "A telehealth demo visitor's made-up clinicians, written whole; see WRITES_NOT_THROUGH_ASSIGN." },
  { file: "scripts/fix-malformed-patient-data.ts", kind: "write", count: 2, why: "A repair script for lists that are not lists; see WRITES_NOT_THROUGH_ASSIGN." },
  { file: "scripts/fix-malformed-patient-data.ts", kind: "column", count: 1, why: "The same repair script reads the list it repairs: the list itself is its subject, not what a patient holds." },

  // Backups carry the columns as they are; the rows are rebuilt from them after a restore.
  { file: "lib/backup/columnMaps.ts", kind: "name", count: 2, why: "A backup's column map: the name of users.doctor_specialty and of the same-named column on orders. A restore writes the column; see WRITES_NOT_THROUGH_ASSIGN." },
  { file: "lib/backup/columnMaps.ts", kind: "columns", count: 1, why: "A backup's column map for patients (its key is called `columns`); not a query." },
  { file: "lib/backup/restoreService.ts", kind: "text", count: 1, why: "A sentence in a restore report, not SQL." },

  // The tools that compare the two sides.
  { file: "scripts/access-snapshot.ts", kind: "text", count: 2, why: `The access snapshot runs the chart rule on the lists beside what the database gives from the rows. ${COMPARES}` },
  { file: "scripts/specialty-writes.ts", kind: "text", count: 1, why: `The write script records each list beside its rows after every writer has run once. ${COMPARES}` },
  { file: "scripts/specialty-report.ts", kind: "text", count: 4, why: `The specialty report counts the lists and the rows. ${COMPARES}` },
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
    why: "The demo seed writes whole made-up rows on a database it has just emptied, with names from the compiled list; a test holds that each is a specialty of a field in use. It changes with the cutover, when the columns go.",
    holds: ["doctorSpecialty: s.specialties ?? []", "doctorSpecialty: [],", "specialties: p.specialties"],
  },
  {
    file: "lib/demo/visitors.ts",
    why: "A demo visitor's account starts as a copy of a seeded account's whole row, its list included (`...template`); the specialty chosen at the entry is then given through assign.ts, with the fields of the entry's setup answer.",
    holds: ["...template,", "giveCopyOneSpecialty(tx, userId, choice.specialty, now, choice.setup)"],
  },
  {
    file: "lib/demo/telehealthClinicians.ts",
    why: "A telehealth demo visitor's made-up clinicians are written whole in the visitor's own space, one built-in Medicine or mental health name each (a test holds which). assign.ts would refuse those names: the demo server keeps those fields off, only that visitor's narrowing puts them in use.",
    holds: ["doctorSpecialty: [c.specialty]"],
  },
  {
    file: "lib/demo/spaces.ts",
    why: "A demo visitor's copy of the seeded patients copies every column of a row, the list among them; the names are the seed's. At the cutover the rows are copied instead.",
    holds: ["insert into ${sql.identifier(table)}"],
  },
  {
    file: "lib/backup/columnMaps.ts",
    why: "A restore puts back what a backup held, names from before this rule too: refusing one would lose data. A name that matches no specialty is kept as a retired one (plan D32).",
    holds: ['doctor_specialty: "doctorSpecialty"', 'specialties: "specialties"'],
  },
  {
    file: "scripts/fix-malformed-patient-data.ts",
    why: "A repair script run by hand for lists that are not lists: it only empties a list or takes entries out, never adds a name. It goes with the columns.",
    holds: [".update(patients)", "specialties: null"],
  },
];
