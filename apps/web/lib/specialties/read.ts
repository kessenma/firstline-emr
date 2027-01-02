// apps/web/lib/specialties/read.ts
//
// The one place server code asks "which specialties does this person or this patient hold".
// The answer comes from the tables (user_specialties, patient_specialties, specialties), in
// the order the person's or patient's list had (the rows' `position`).
//
// Decided here, once (docs/features/specialties-and-demo-entry, phase G5):
//   * A name comes out as the catalogue spells it (`specialties.name`). The tables keep one
//     row per specialty and no spelling of their own, so a list that said " trauma " or named
//     a specialty twice, or held a blank, reads as the catalogue's one name. A made-up name
//     comes out as its first holder wrote it. For a list written by the apps' pickers (exact
//     names, each once) nothing differs.
//   * "No list" and "an empty list": the tables hold no row for either, and since the
//     cutover there is no column to tell them apart. The answer is an empty list for both.
//   * "Holds this specialty" compares with the catalogue's name exactly, as the lists were
//     compared with what was asked for.
//
// Nothing here writes. The rows are written by lib/specialties/assign.ts (and by the seed and
// a restore) through the database's own functions (db/migrations/specialties.sql); a read
// after a write in the same transaction sees the new rows.
import { eq, getTableColumns, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { patients, users } from "@/db/schema";

/** Anything that can select: the app's `db`, or a transaction. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SpecialtyReader = Pick<PgDatabase<any, any, any>, "select">;

/** `"table"."column"`, written out: a column object loses its table in a one-table select. */
const column = (table: string, name: string): SQL =>
  sql`${sql.identifier(table)}.${sql.identifier(name)}`;

/**
 * Where a query has `users`: the name (or alias) it gives the table, or, inside a relational
 * query's `extras: (fields) => ...`, those fields (the query builder names the table itself).
 */
export type PersonSource = string | { id: SQLWrapper };

/**
 * A person's specialties, as a list of names in their order: an expression for a select list.
 */
export function personSpecialtyNames(from: PersonSource = "users"): SQL<string[]> {
  const id = typeof from === "string" ? column(from, "id") : sql`${from.id}`;
  return sql<string[]>`ARRAY(
    SELECT held_s.name
      FROM user_specialties held
      JOIN specialties held_s ON held_s.id = held.specialty_id
     WHERE held.user_id = ${id}
     ORDER BY held.position, held_s.name)`;
}

/**
 * A patient's specialties, as a list of names in their order: an expression for a select
 * list. `table` is the name (or alias) the query gives `patients`.
 */
export function patientSpecialtyNames(table = "patients"): SQL<string[]> {
  return sql<string[]>`ARRAY(
    SELECT held_s.name
      FROM patient_specialties held
      JOIN specialties held_s ON held_s.id = held.specialty_id
     WHERE held.patient_id = ${column(table, "id")}
     ORDER BY held.position, held_s.name)`;
}

/**
 * The same two lists as plain SQL text, for a statement written out by hand (a backup reads
 * whole rows with `SELECT t.*`): a person's, then a patient's, for the table named `alias`.
 */
export const personSpecialtyNamesSql = (alias: string): string =>
  `ARRAY(SELECT held_s.name FROM user_specialties held JOIN specialties held_s ON held_s.id = held.specialty_id` +
  ` WHERE held.user_id = ${alias}.id ORDER BY held.position, held_s.name)`;
export const patientSpecialtyNamesSql = (alias: string): string =>
  `ARRAY(SELECT held_s.name FROM patient_specialties held JOIN specialties held_s ON held_s.id = held.specialty_id` +
  ` WHERE held.patient_id = ${alias}.id ORDER BY held.position, held_s.name)`;

/** A condition: this person holds the specialty of this name. */
export function personHoldsSpecialty(name: string, table = "users"): SQL<boolean> {
  return sql<boolean>`EXISTS (
    SELECT 1
      FROM user_specialties held
      JOIN specialties held_s ON held_s.id = held.specialty_id
     WHERE held.user_id = ${column(table, "id")} AND held_s.name = ${name})`;
}

/** A condition: this patient holds the specialty of this name. */
export function patientHoldsSpecialty(name: string, table = "patients"): SQL<boolean> {
  return sql<boolean>`EXISTS (
    SELECT 1
      FROM patient_specialties held
      JOIN specialties held_s ON held_s.id = held.specialty_id
     WHERE held.patient_id = ${column(table, "id")} AND held_s.name = ${name})`;
}

/** One person's specialties. Null when the person is not there. */
export async function specialtyNamesOfPerson(
  handle: SpecialtyReader,
  userId: string,
): Promise<string[] | null> {
  const [row] = await handle
    .select({ names: personSpecialtyNames() })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.names ?? null;
}

/** One patient's specialties. Null when the patient is not there. */
export async function specialtyNamesOfPatient(
  handle: SpecialtyReader,
  patientId: string,
): Promise<string[] | null> {
  const [row] = await handle
    .select({ names: patientSpecialtyNames() })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  return row?.names ?? null;
}

/**
 * For a relational query on `users`: `extras: personSpecialtiesExtra()`. The row's
 * `doctorSpecialty` is then the list read here, also when the query returns whole rows.
 */
export const personSpecialtiesExtra = () => ({
  doctorSpecialty: personSpecialtyNames().as("specialty_names"),
});

/**
 * Every column of `users`, the specialties read here: `select(personRowColumns())` in place of
 * a `select()` that returned whole rows. Same fields, same order.
 */
export const personRowColumns = () => ({
  ...getTableColumns(users),
  doctorSpecialty: personSpecialtyNames(),
});

/** The same for `patients`: `select(patientRowColumns())` in place of `select()`. */
export const patientRowColumns = () => ({
  ...getTableColumns(patients),
  specialties: patientSpecialtyNames(),
});

/**
 * A whole row of `patients` that a writing statement handed back (`returning()`), with its
 * specialties read here once the rows are written. Answers keep the field (plan D26).
 */
export async function patientRowWithSpecialties<T extends { id: string }>(
  handle: SpecialtyReader,
  row: T,
): Promise<T & { specialties: string[] }> {
  return { ...row, specialties: (await specialtyNamesOfPatient(handle, row.id)) ?? [] };
}
