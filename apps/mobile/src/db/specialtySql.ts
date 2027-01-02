// apps/mobile/src/db/specialtySql.ts
//
// The one place where the phone's local SQL reads and writes specialties.
//
// Since the cutover (plan docs/features/specialties-and-demo-entry/README.md, "The end
// state") specialties are rows of four synced tables and no column of `users`, `patients`
// or `patient_list`:
//
//   specialty_fields, specialties      the catalogue: a specialty's id, key and name
//   user_specialties                   one row per specialty a person holds
//   patient_specialties                one row per specialty a patient holds
//
// This file gives each query its list of names by a local join, so screens kept their shape.
//
// THE CONTRACT (unchanged by the cutover, which is why only this file changed):
//   - A query built here returns a row's specialties in ONE result column, as a JSON array of
//     names in text, or NULL for none: `doctor_specialty` for a person, `specialties` for a
//     patient (USER_SPECIALTIES_KEY, PATIENT_SPECIALTIES_KEY). Callers read that key from the
//     row and parse the text themselves. The names are in the person's or patient's order.
//   - Table names, other columns, conditions, ordering and limits stay with the caller. A
//     function here that reads a row's id names the table the caller reads: `users` for a
//     person, `patients` for a patient unless its name says `patient_list` or "list rows".
//   - A guard test (src/db/__tests__/specialtySql.guard.test.ts) fails for SQL elsewhere that
//     names the result columns or the pick column, for a `SELECT *` over the three tables
//     that is not listed with its reason, and for a direct import of the shared list builders.
//
// A PICK MADE ON THIS PHONE. The phone does not write the rows. A patient made here, and a
// change of a patient's specialties made without a connection, put the names in the column
// `specialties_pick` of the patient's own row (JSON array text). It is sent with that row, as
// the request field `specialties` (utils/apiPayload.ts), to the routes that took the list
// before (POST /api/patient, PATCH /api/patient/{id}), which apply the server's rule and
// write the rows. Until then a pick wins over the rows in every read here; once it is sent
// the server's row replaces the phone's, the column is empty again and the rows say it.
//
// HOW A SPECIALTY FILTER MATCHES (patientSpecialtyFilter): a patient matches when one of
// their names is the filter's name, whole; upper and lower case of ASCII letters are not
// told apart (`foot & ankle` finds `Foot & Ankle`; `ÉPAULE` does not find `épaule`). Every
// character is plain: `%` and `_` stand for themselves, and a name with a double quote or a
// backslash finds its patient. (Before the cutover the filter was LIKE on the JSON text: `%`
// and `_` were wildcards there, and a name with a quote or a backslash found nothing.)
// A patient with no names matches nothing; one with two matches either.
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
// WRITES. Two places write a pick, both through this file's names:
//   hooks/usePatientDraftViewModel.ts          publishing a new patient inserts the `patients`
//                                              row; its pick comes from
//                                              newPatientSpecialtyColumns().
//   utils/patientStatusRules.ts                specialtyPickFields(): a change made without a
//                                              connection, written to the patient's row by
//                                              the dashboard (utils/dashboardRow.ts).
// With a connection a change of a patient's specialties is a request to the server
// (utils/patientSpecialties.ts, PATCH /api/patient/{id}) and comes back through sync; a
// person's own specialties are changed by the profile and request routes. A draft's
// specialties are in `patient_drafts.specialties`, a local-only table.
//
// NOT SQL, and so not here: the tables' definitions in db/powerSyncSchema.ts; the upload
// path's rename of the pick column (utils/apiPayload.ts); and the shared list columns
// (packages/shared/src/patient-dashboard/list-fields.ts), which patientListRows() and
// patientListSelect() wrap and which holds the patient's join.
//
// This file loads without the PowerSync native module (jest): it spells table names out.
import {
  PATIENT_SPECIALTIES_PICK_COLUMN,
  patientListRowsSql,
  patientListSelectSql,
  patientSpecialtiesLocalSql,
} from '@firstline/shared/patient-dashboard';

/** The result column that carries a person's specialties: JSON array text, or NULL. */
export const USER_SPECIALTIES_KEY = 'doctor_specialty';
/** The result column that carries a patient's specialties: JSON array text, or NULL. */
export const PATIENT_SPECIALTIES_KEY = 'specialties';

// ── A person's specialties (rows of `user_specialties`, for a query over `users`) ──────────

/** The names a person holds, in their order, as JSON array text; NULL for none. */
const userNames = (users: string) =>
  `(SELECT CASE WHEN count(*) = 0 THEN NULL ELSE json_group_array(held.name) END FROM (` +
  `SELECT s.name AS name FROM user_specialties h JOIN specialties s ON s.id = h.specialty_id ` +
  `WHERE h.user_id = ${users}.id ORDER BY h.position, s.name) held)`;

/**
 * For a select list over `users` (or its alias): the person's specialties, under
 * USER_SPECIALTIES_KEY.
 */
export function userSpecialtiesColumn(alias = 'users'): string {
  return `${userNames(alias)} AS ${USER_SPECIALTIES_KEY}`;
}

/** The select list for whole `users` rows that carry the person's specialties. */
export function userRowsSelect(alias = 'users'): string {
  return `${alias}.*, ${userSpecialtiesColumn(alias)}`;
}

/** A condition over `users`: the person has at least one specialty. */
export function userHasSpecialties(alias = 'users'): string {
  return `EXISTS (SELECT 1 FROM user_specialties h JOIN specialties s ON s.id = h.specialty_id WHERE h.user_id = ${alias}.id)`;
}

// ── A patient's specialties (`patients`, `patient_list`, and the list rows over both) ──────

/** For a select list over `patients`: the patient's specialties, under PATIENT_SPECIALTIES_KEY. */
export function patientSpecialtiesColumn(): string {
  return `${patientSpecialtiesLocalSql('patients')} AS ${PATIENT_SPECIALTIES_KEY}`;
}

/** The same for a select list over `patient_list` (the slim row of every patient). */
export function patientListTableSpecialtiesColumn(): string {
  return `${patientSpecialtiesLocalSql('patient_list')} AS ${PATIENT_SPECIALTIES_KEY}`;
}

/** The select list for whole `patients` rows (a chart) that carry the patient's specialties. */
export function patientRowsSelect(): string {
  return `patients.*, ${patientSpecialtiesColumn()}`;
}

/** A condition over `patients`: the patient has at least one specialty. */
export function patientHasSpecialties(): string {
  return `EXISTS (SELECT 1 FROM json_each(${patientSpecialtiesLocalSql('patients')}))`;
}

/**
 * "This patient has the specialty `name`", for a WHERE over `patients` (no `listAlias`) or
 * over patientListRows() under the alias `listAlias`. Push `condition` to the conditions and
 * `param` to the parameters. How it matches is written at the top of this file.
 */
export function patientSpecialtyFilter(name: string, listAlias?: string): { condition: string; param: string } {
  const names = listAlias ? `${listAlias}.${PATIENT_SPECIALTIES_KEY}` : patientSpecialtiesLocalSql('patients');
  return {
    condition: `EXISTS (SELECT 1 FROM json_each(${names}) one WHERE one.value = ? COLLATE NOCASE)`,
    param: name,
  };
}

/**
 * The phone's patient list as a table expression (`FROM ${patientListRows()} p`): one row per
 * patient with the list columns, a held chart's row winning over the slim list row. The shared
 * builder, which gives each row its specialties under PATIENT_SPECIALTIES_KEY.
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
  const columns = [...leading, PATIENT_SPECIALTIES_KEY, 'care_team'].join(', ');
  return `SELECT ${columns} FROM ${patientListRows()} p WHERE p.id = ? LIMIT 1`;
}

// ── Writes ─────────────────────────────────────────────────────────────────────────────────

/**
 * A pick of specialties for a `patients` or `patient_list` row written on this phone, to
 * spread into the row's columns: the names as JSON text (an empty list for none, so the pick
 * says "none" until it is sent). It is sent with the row, as the field `specialties`.
 */
export function patientSpecialtyPickColumns(names: readonly string[]): Record<string, string> {
  return { [PATIENT_SPECIALTIES_PICK_COLUMN]: JSON.stringify(names) };
}

/**
 * The pick column of a new `patients` row written on this phone: the names as JSON text, or
 * NULL for none. The row uploads as it is (POST /api/patient).
 */
export function newPatientSpecialtyColumns(names: readonly string[]): Record<string, string | null> {
  return { [PATIENT_SPECIALTIES_PICK_COLUMN]: names.length > 0 ? JSON.stringify(names) : null };
}
