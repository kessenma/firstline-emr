// The places that may spell a stored account word themselves (accountWords.guard.test.ts).
// Each entry is one file, one word and one kind of use, with exactly how often and why. A use
// that is not here fails the guard; so does an entry whose count no longer fits.
//
// Kinds: see the guard's header. Before adding an entry, ask isClinician() or isTriage(), or
// write CLINICIAN or TRIAGE from @firstline/shared/user: an entry is for a text people read
// that happens to be the word, for a test whose job is to hold the word, and for the few
// places the cutover itself rewrites.
import { CLINICIAN_WORDS, TRIAGE } from "@firstline/shared/user";

export type AccountWordKind = "literal" | "built" | "name" | "quoted" | "pattern" | "lowered";

export interface AllowedAccountWord {
  file: string;
  word: string;
  kind: AccountWordKind;
  /** Exactly how many times. One more, or one fewer, fails the guard. */
  count: number;
  why: string;
}

/** The word stored for a clinician until the cutover. */
const D = CLINICIAN_WORDS[0];
const T = TRIAGE;

export const ALLOWED_ACCOUNT_WORDS: readonly AllowedAccountWord[] = [
  { file: "packages/shared/src/user/accountTypes.ts", word: D, kind: "literal", count: 2, why: "The one file that holds the stored account words." },
  { file: "packages/shared/src/user/accountTypes.ts", word: T, kind: "literal", count: 1, why: "The one file that holds the stored account words." },
  { file: "packages/shared/src/user/accountTypes.test.ts", word: D, kind: "literal", count: 9, why: "The helper's own test: it holds the constants and the helpers to the written words." },
  { file: "packages/shared/src/user/accountTypeRules.test.ts", word: D, kind: "literal", count: 3, why: "Holds every shared rule to the same answer for the word of today and the word after the rename." },
  { file: "packages/shared/src/patient/accountTypeWords.test.ts", word: D, kind: "literal", count: 18, why: "Holds the stored values and the word people read for them, written out so a change of either is seen." },
  { file: "packages/shared/src/patient/accountTypeWords.test.ts", word: D, kind: "name", count: 3, why: "Holds the stored values and the word people read for them, written out so a change of either is seen." },
  { file: "packages/shared/src/patient/accountTypeWords.test.ts", word: D, kind: "quoted", count: 1, why: "Holds the stored values and the word people read for them, written out so a change of either is seen." },
  { file: "packages/shared/src/theme/role-icons.ts", word: T, kind: "literal", count: 1, why: "A label people read (the role card of a triage account), not a stored value." },
  { file: "packages/shared/src/patient/note-types.ts", word: T, kind: "literal", count: 1, why: "The label of the note type `triage`, not an account type." },
  { file: "packages/shared/src/patient/enums.ts", word: T, kind: "literal", count: 1, why: "The word people read for a triage account: the value side of the word map." },
  { file: "packages/shared/src/care-team/constants.ts", word: T, kind: "literal", count: 1, why: "The label of the care-team role `triage`, not an account type." },
  { file: "apps/web/lib/i18n/labels.ts", word: T, kind: "literal", count: 1, why: "The word people read, marked for translation with msg(). It is never stored, sent or compared: the label function only chooses the word drawn." },
  { file: "packages/shared/src/patient-share/recipients.ts", word: T, kind: "literal", count: 1, why: "The label of a tab, not a stored value." },
  { file: "apps/web/lib/care-team-roles.ts", word: T, kind: "literal", count: 1, why: "The label of the care-team role `triage`, not an account type." },
  { file: "apps/web/scripts/test-signup-with-notifications.ts", word: T, kind: "literal", count: 1, why: "The last name of a made-up person in a hand-run script." },
  { file: "apps/web/app/api/patient/[id]/medications/prescriber.test.ts", word: D, kind: "literal", count: 1, why: "The last name of a made-up person in a test." },
  { file: "apps/web/components/auth/signup/admin-signup/AdminSignupToken.tsx", word: D, kind: "lowered", count: 5, why: "Compares the account type with a lower-case word the server never sends, so these branches never run. Left as found and reported: making them run would change a screen." },
  { file: "apps/web/components/patient-chart/export/ExportPatientChartView.tsx", word: D, kind: "literal", count: 1, why: "A row label of the exported chart (clinicianWord.allow.ts has it as an exported value); the cutover changes exports." },
  { file: "apps/web/components/adminDashboard/MedicalLicenseModal.tsx", word: D, kind: "literal", count: 1, why: "A title's stand-in for a missing name (clinicianWord.allow.ts has it as a physician's licence), not an account type." },
  { file: "apps/web/lib/clinicianWord.allow.ts", word: D, kind: "literal", count: 4, why: "The other guard's list quotes the texts it allows." },
  { file: "apps/web/lib/clinicianWord.guard.test.ts", word: D, kind: "literal", count: 4, why: "The other guard's examples of code, written as text." },
  { file: "apps/web/lib/clinicianWord.guard.test.ts", word: D, kind: "quoted", count: 9, why: "The other guard's examples of code, written as text." },
  { file: "apps/web/lib/clinicianWord.stored.test.ts", word: D, kind: "literal", count: 5, why: "Holds the database's enum and what a profile log shows for a stored value, written out." },
  { file: "apps/web/lib/accountWords.writers.test.ts", word: D, kind: "literal", count: 5, why: "Holds what writers store until the cutover, written out." },
  { file: "apps/web/lib/accountWords.writers.test.ts", word: D, kind: "quoted", count: 1, why: "Holds what writers store until the cutover, written out." },
  { file: "apps/web/lib/accountWords.db.test.ts", word: D, kind: "literal", count: 6, why: "Holds what the database stores and refuses, written out." },
  { file: "apps/web/lib/accountWords.db.test.ts", word: D, kind: "quoted", count: 1, why: "Holds what the database stores and refuses, written out." },
  { file: "apps/web/lib/providerKinds/builtin.ts", word: D, kind: "literal", count: 1, why: "The name of one kind of care provider (a physician or surgeon), not an account type. It stays when the stored account word changes." },
  { file: "apps/web/db/schema/users.ts", word: D, kind: "literal", count: 1, why: "The enum's own definition. It changes with the cutover's migration, in the same commit as the constant." },
  { file: "apps/web/db/schema/users.ts", word: T, kind: "literal", count: 1, why: "The enum's own definition. It changes with the cutover's migration, in the same commit as the constant." },
  { file: "apps/web/db/testSetup.ts", word: D, kind: "literal", count: 1, why: "A hand-run check script that makes one test account. apps/web/db is left alone before the cutover." },
  { file: "apps/web/lib/demo/entrySpaces.db.test.ts", word: D, kind: "quoted", count: 1, why: "Raw SQL in a database test that sets a stored row. It changes with the SQL files in the cutover." },
  { file: "apps/web/lib/demo/visitors.db.test.ts", word: D, kind: "quoted", count: 4, why: "Raw SQL in a database test (the per-visitor demo thread's) that sets and reads stored rows. It changes with the SQL files in the cutover." },
  { file: "apps/web/lib/patient/chartSync.db.test.ts", word: D, kind: "quoted", count: 2, why: "Raw SQL in a database test (the chart access thread's) that inserts stored rows. It changes with the SQL files in the cutover." },
  { file: "apps/web/lib/admin/existingUsersCsv.test.ts", word: D, kind: "quoted", count: 1, why: "A line of the staff CSV as it is exported: the cell is the stored word." },
];
