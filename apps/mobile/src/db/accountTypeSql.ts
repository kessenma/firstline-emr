// apps/mobile/src/db/accountTypeSql.ts
//
// The one place where the phone's local SQL compares `account_type` with a stored account
// word. The words themselves are written only in @firstline/shared/user (accountTypes.ts);
// this file turns them into SQL, and a guard test
// (src/config/__tests__/accountWords.guard.test.ts) fails for a stored word spelled anywhere
// else in the app, in SQL or in code.
//
// Why: the cutover (plan docs/features/specialties-and-demo-entry, "The one risk" and D23)
// renamed the word stored for an account that treats patients from `Doctor` to `Clinician`.
// The synced `users` rows now say `Clinician`. A local query left on the old word would
// find no clinician at all, so the conditions below accept every word the shared helper
// accepts (the old one too: a row held from before the one download):
//
//   accountIsClinicianSql()   account_type IN ('Doctor', 'Clinician')
//   accountIsTriageSql()      account_type = 'Triage'
//
// A word neither knows, an empty text and NULL match neither condition: such an account is
// counted and listed nowhere as a clinician or as triage (D23). In SQL a comparison with
// NULL is not true, so no `IS NOT NULL` is needed.
//
// Queries that go through here (the file, then what it asks):
//   hooks/useAvailableSpecialties.ts            the specialties approved clinicians hold
//   viewModels/admin/useStatisticsViewModel.ts  how many approved clinicians, how many triage
//
// Code that reads `account_type` from a row and decides in TypeScript asks isClinician() or
// isTriage() from @firstline/shared/user instead.
//
// This file loads without the PowerSync native module (jest): it spells the column out.
import { CLINICIAN_WORDS, TRIAGE } from '@firstline/shared/user';

/** The column every `users` row keeps its stored account word in. */
export const ACCOUNT_TYPE_COLUMN = 'account_type';

const column = (alias?: string) => (alias ? `${alias}.${ACCOUNT_TYPE_COLUMN}` : ACCOUNT_TYPE_COLUMN);

/** A word as a SQL text literal. The stored words hold no quote; one is doubled all the same. */
const quoted = (word: string) => `'${word.replace(/'/g, "''")}'`;

/** A condition over `users`: the account treats patients, under either stored word. */
export function accountIsClinicianSql(alias?: string): string {
  return `${column(alias)} IN (${CLINICIAN_WORDS.map(quoted).join(', ')})`;
}

/** A condition over `users`: a triage account. */
export function accountIsTriageSql(alias?: string): string {
  return `${column(alias)} = ${quoted(TRIAGE)}`;
}
