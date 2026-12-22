// apps/mobile/src/db/specialtySql.ts
//
// The one place where the phone's local SQL names the specialty columns:
//
//   users.doctor_specialty     the specialties a person holds
//   patients.specialties       a patient's specialties, on a chart this phone holds
//   patient_list.specialties   the same, on the slim list row of every patient
//
// Each holds a JSON array of names as text (`["Foot & Ankle","Hand & Upper Extremity"]`), or
// NULL. The plan (docs/features/specialties-and-demo-entry/README.md, "The end state" and
// phase G6) removes the three columns in one push, the cutover: specialties then live in four
// synced tables, and this file gives each query its list of names by a local join instead.
// Until then it reads the columns exactly as the queries did before they moved here: the SQL
// each function returns is the text that stood in its caller.
//
// THE CONTRACT, which the cutover keeps so that only this file changes:
//   - A query built here returns a row's specialties in ONE result column, as a JSON array of
//     names in text, or NULL: `doctor_specialty` for a person, `specialties` for a patient
//     (USER_SPECIALTIES_KEY, PATIENT_SPECIALTIES_KEY). Callers read that key from the row
//     and parse the text themselves, each with its own tolerance for a malformed value.
//   - Table names, other columns, conditions, ordering and limits stay with the caller.
//   - A guard test (src/db/__tests__/specialtySql.guard.test.ts) fails for SQL elsewhere that
//     names one of the columns, for a `SELECT *` over the three tables that is not listed with
//     its reason, and for a direct import of the shared list builders.
//
// HOW A SPECIALTY FILTER MATCHES TODAY (patientSpecialtyFilter). The cutover replaces this
// with a join on the specialty's row, so what is written here is what changes:
//   - The condition is `specialties LIKE ?` with the parameter `%"<name>"%`: the name between
//     double quotes, anywhere in the JSON text. Nothing in the name is escaped and there is no
//     ESCAPE clause.
//   - So a patient matches when one of their names is exactly the filter's name: the quotes
//     keep `Hand` from matching `Hand & Upper Extremity`. `&`, `'`, `/`, spaces and
//     non-ASCII letters are plain characters and match themselves.
//   - SQLite's LIKE ignores case for ASCII letters only: `foot & ankle` finds
//     `Foot & Ankle`; `ÉPAULE` does not find `épaule`.
//   - `%` and `_` in the name are wildcards: `_` stands for any one character and `%` for any
//     run of them, so the name `100% Ortho` also finds a patient whose text holds
//     `"100 beds, Ortho"`, and `A_B` finds `"A-B"`. The name `%` finds every patient with a
//     name, and the name `_` every patient with two (the comma between two names sits
//     between two quotes).
//   - A name that holds a double quote or a backslash never finds its own patient: the JSON
//     text writes them as `\"` and `\\`, which the unescaped name does not equal.
//   - NULL, an empty text and `[]` match nothing. A patient with two names matches either.
//   - The dashboard applies the shared rule again in memory after the query
//     (applyDashboardFilters: the name must be in the parsed list, same case), so there the
//     net effect is an exact match. The patient search in Messages shows what LIKE finds.
//
// READS that go through here (the file, then what it asks):
//   hooks/usePatients.ts                       usePatients: whole chart rows, and its count,
//                                              each with the specialty filter; usePatient:
//                                              one whole chart row; usePatientsWithMessages
//                                              (the dashboard): list rows with the filter
//   hooks/useMessagePatientSearch.ts           list rows and their count, with the filter
//   hooks/useAvailableSpecialties.ts           the specialties of approved clinicians
//   components/messages/PatientSearchModal.tsx the cities on the list (list rows only)
//   components/messages/PatientDetailBottomSheet.tsx  one whole chart row; the list row the
//                                              chart rule reads, with the patient's name
//   components/messages/PatientCardMessage.tsx the list row the chart rule reads
//   components/patient-chart/ChartLookBanner.tsx       the same
//   components/patient-chart/RecipientPicker.tsx       approved staff with their specialties
//   components/calls/useStaffDirectory.ts      the same, for the staff directory
//   viewModels/admin/useStatisticsViewModel.ts people and patients that have specialties
//   viewModels/admin/useExistingUsersViewModel.ts, useNewSignupsViewModel.ts,
//   useDeniedUsersViewModel.ts                 whole `users` rows for the admin's staff lists
//
// WRITES. The phone writes one of the three columns locally in ONE place; the cutover changes
// it (rows of `patient_specialties` instead of a column):
//   hooks/usePatientDraftViewModel.ts          publishing a new patient inserts the `patients`
//                                              row; its specialties come from
//                                              newPatientSpecialtyColumns().
// Not local writes: a change of a patient's specialties is a request to the server
// (utils/patientSpecialties.ts, PATCH /api/patient/{id}) and comes back through sync; a
// person's own specialties are changed by the profile and request routes. A draft's
// specialties are in `patient_drafts.specialties`, a local-only table the cutover keeps.
//
// NOT SQL, and so not here, but named for the cutover: the columns' definitions in
// db/powerSyncSchema.ts; the upload path's list of JSON columns (utils/apiPayload.ts), which
// sends a `patients` or `patient_list` row as it is; and the shared list columns
// (packages/shared/src/patient-dashboard/list-fields.ts), which patientListRows() and
// patientListSelect() wrap.
//
// This file loads without the PowerSync native module (jest): it spells table names out.
import {
  patientListRowsSql,
  patientListSelectSql,
} from '@firstline/shared/patient-dashboard';

/** The result column that carries a person's specialties: JSON array text, or NULL. */
export const USER_SPECIALTIES_KEY = 'doctor_specialty';
/** The result column that carries a patient's specialties: JSON array text, or NULL. */
export const PATIENT_SPECIALTIES_KEY = 'specialties';

const named = (column: string, alias?: string) => (alias ? `${alias}.${column}` : column);

/** "This column holds at least one name": not NULL, not empty, not an empty list. */
const hasNames = (column: string) => `${column} IS NOT NULL AND ${column} != '' AND ${column} != '[]'`;

// ── A person's specialties (`users`) ────────────────────────────────────────────────────────

/** For a select list over `users`: the person's specialties, under USER_SPECIALTIES_KEY. */
export function userSpecialtiesColumn(alias?: string): string {
  return named(USER_SPECIALTIES_KEY, alias);
}

/** The select list for whole `users` rows that carry the person's specialties. */
export function userRowsSelect(alias?: string): string {
  return named('*', alias);
}

/** A condition over `users`: the person has at least one specialty. */
export function userHasSpecialties(alias?: string): string {
  return hasNames(named(USER_SPECIALTIES_KEY, alias));
}

// ── A patient's specialties (`patients`, `patient_list`, and the list rows over both) ──────

/**
 * For a select list over `patients`, `patient_list` or patientListRows(): the patient's
 * specialties, under PATIENT_SPECIALTIES_KEY.
 */
export function patientSpecialtiesColumn(alias?: string): string {
  return named(PATIENT_SPECIALTIES_KEY, alias);
}

/** The select list for whole `patients` rows (a chart) that carry the patient's specialties. */
export function patientRowsSelect(alias?: string): string {
  return named('*', alias);
}

/** A condition over `patients`: the patient has at least one specialty. */
export function patientHasSpecialties(alias?: string): string {
  return hasNames(named(PATIENT_SPECIALTIES_KEY, alias));
}

/**
 * "This patient has the specialty `name`", for a WHERE over `patients`, `patient_list` or
 * patientListRows(). Push `condition` to the conditions and `param` to the parameters. How it
 * matches is written at the top of this file.
 */
export function patientSpecialtyFilter(name: string, alias?: string): { condition: string; param: string } {
  return {
    condition: `${named(PATIENT_SPECIALTIES_KEY, alias)} LIKE ?`,
    param: `%"${name}"%`,
  };
}

/**
 * The phone's patient list as a table expression (`FROM ${patientListRows()} p`): one row per
 * patient with the list columns, a held chart's row winning over the slim list row. The shared
 * builder, which names the specialties column for both tables.
 */
export function patientListRows(): string {
  return patientListRowsSql();
}

/** The select list of the list columns over patientListRows(), specialties among them. */
export function patientListSelect(alias?: string): string {
  return patientListSelectSql(alias);
}

/**
 * The list row the chart rule reads for one patient (`?` is the patient's id): specialties and
 * care team, after any `leading` columns. Every patient has a list row, held chart or not.
 */
export function patientChartRuleRowSql(leading: readonly string[] = []): string {
  const columns = [...leading, patientSpecialtiesColumn(), 'care_team'].join(', ');
  return `SELECT ${columns} FROM ${patientListRows()} p WHERE p.id = ? LIMIT 1`;
}

// ── Writes ─────────────────────────────────────────────────────────────────────────────────

/**
 * The specialty column of a new `patients` row written on this phone, to spread into the
 * row's columns: the names as JSON text, or NULL for none. The row uploads as it is
 * (POST /api/patient).
 */
export function newPatientSpecialtyColumns(names: readonly string[]): Record<string, string | null> {
  return { [PATIENT_SPECIALTIES_KEY]: names.length > 0 ? JSON.stringify(names) : null };
}
