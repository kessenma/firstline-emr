// apps/web/lib/specialties/assign.ts
//
// The one place server code writes which specialties a person or a patient holds
// (docs/features/specialties-and-demo-entry, phase G5). A row of user_specialties or
// patient_specialties is chart access (the chart rule reads them), so every write of a list
// goes through here, in two steps:
//
//   check…Specialties   reads only. Says whether this list may be given to this person or
//                       patient, and answers it as it will be stored.
//   write…Specialties   writes a list that came out of a check, and nothing else.
//
// WHO may write is not decided here. Each route decides that before it calls the check, as
// it did before (lib/specialties/writers.rights.db.test.ts holds every route's refusal).
//
// What a check decides:
//   * Names are matched the way the database's copy matches them (specialty_names() in
//     db/migrations/specialties.sql: no case, no outer spaces, tabs or line ends) and are
//     stored as the catalogue spells them, each once, in the order sent, without blanks.
//   * A name the person or patient already holds may stay, whatever it is: a made-up name
//     from before this rule, a retired specialty, one of a field not in use. So nobody is
//     locked out of a save by a name they had, and any name can be taken off.
//   * A name they do not hold yet must be a specialty that is offered: in the catalogue, not
//     retired, of a field in use, and for a patient one that goes on patients.
//   * A person holds at most MAX_DOCTOR_SPECIALTIES (two). A longer list passes only when it
//     adds nothing (someone who held more before the rule can still take one off).
//   * At most SPECIALTY_INPUT_MAX_NAMES names not held yet, none longer than
//     SPECIALTY_INPUT_MAX_LENGTH: the catalogue is asked about a bounded list.
//
// How it writes: the rows themselves, through the database's own functions
// (specialties_set_user_rows and specialties_set_patient_rows in db/migrations/specialties.sql):
// new rows first, then the ones no longer named, and the chart rule follows inside the same
// statement (chart_sync_scope.sql). A list equal to the stored one writes nothing. Until the
// cutover the two write functions wrote the two list columns; their callers did not change.
import { eq, sql, type SQL } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { patients, users } from "@/db/schema";
import { specialtyNamesOfPatient, specialtyNamesOfPerson } from "./read";
import {
  decideSpecialties,
  type Looked,
  type PatientSpecialtyCheck,
  type PersonSpecialtyCheck,
  type SpecialtyRefusal,
} from "./rules";
import { narrowedFieldKeys, type DemoSetup } from "@firstline/shared/demo";
import { setupOfPatient, setupOfPerson, setupOfScope, type SetupScope } from "@/lib/demo/visitorSetup";

export * from "./rules";

/** Anything that can read and write: the app's `db`, or a transaction. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SpecialtyWriter = Pick<PgDatabase<any, any, any>, "select" | "execute" | "update">;

// The lists that came out of a check in this process. A write takes no other list, so a name
// that was never checked cannot be stored by passing it to a write function.
const checkedLists = new WeakSet<readonly string[]>();

const rowsOf = <T>(result: unknown): T[] => ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/** A text[] value for a statement. */
const textArray = (names: readonly string[]): SQL =>
  names.length === 0
    ? sql`'{}'::text[]`
    : sql`ARRAY[${sql.join(
        names.map((name) => sql`${name}`),
        sql`, `,
      )}]::text[]`;

/** What the catalogue says about each distinct name of a bounded list, in the list's order. */
async function lookUp(
  kind: "person" | "patient",
  handle: SpecialtyWriter,
  id: string | null,
  names: readonly string[],
  fields: { add: readonly string[]; remove: readonly string[] } | null = null,
): Promise<Looked[]> {
  const held =
    id === null
      ? sql`false`
      : kind === "person"
        ? sql`EXISTS (SELECT 1 FROM user_specialties h WHERE h.user_id = ${id}::uuid AND h.specialty_id = s.id)`
        : sql`EXISTS (SELECT 1 FROM patient_specialties h WHERE h.patient_id = ${id}::uuid AND h.specialty_id = s.id)`;
  // A demo visitor's narrowing (org-modules D14, lib/demo/visitorSetup.ts) changes which fields
  // count as in use for their own patients and accounts; everywhere else the field's own switch
  // decides.
  const inUse = fields
    ? sql`((f.in_use AND NOT (f.key = ANY(${textArray(fields.remove)}))) OR f.key = ANY(${textArray(fields.add)}))`
    : sql`f.in_use`;
  const offered =
    kind === "person"
      ? sql`(s.retired_at IS NULL AND ${inUse})`
      : sql`(s.retired_at IS NULL AND ${inUse} AND s.on_patients)`;
  return rowsOf<Looked>(
    await handle.execute(sql`
      SELECT n.name AS sent, s.name AS name,
             coalesce(${held}, false) AS held,
             coalesce(${offered}, false) AS offered
        FROM specialty_names(${textArray(names)}) n
        LEFT JOIN specialties s ON md5(lower(btrim(s.name, E' \\t\\r\\n'))) = n.norm
        LEFT JOIN specialty_fields f ON f.id = s.field_id
       ORDER BY n.pos`),
  );
}

async function check(
  kind: "person" | "patient",
  handle: SpecialtyWriter,
  id: string | null,
  sent: unknown,
  fields: { add: readonly string[]; remove: readonly string[] } | null = null,
): Promise<{ ok: true; value: string[] } | SpecialtyRefusal> {
  // What they hold now: their own rows, read through the reader.
  const heldNow =
    id === null
      ? []
      : ((kind === "person" ? await specialtyNamesOfPerson(handle, id) : await specialtyNamesOfPatient(handle, id)) ?? []);
  const result = await decideSpecialties(kind, sent, heldNow, (names) => lookUp(kind, handle, id, names, fields));
  if (result.ok) checkedLists.add(result.value);
  return result;
}

/**
 * May this list be given to this person? `userId` is null for an account that does not exist
 * yet. A single name sent as text counts as a list of one (older change requests).
 *
 * `ownSetup`: on a demo, the answer of the visitor whose space the account is in decides which
 * fields are in use, as for their patients (a telehealth visitor's profile offers the Medicine
 * fields, so a save of one must pass). Only for a change to an account that exists (the profile
 * and its change requests); new accounts keep the server's own fields. Off a demo, and for
 * accounts without a space, nothing changes and nothing more is read.
 *
 * `setup`: the answer a demo entry came with (lib/demo/visitors.ts): the fields in use for that
 * answer, as the entry offered them (a telehealth clinician's Medicine name). Not read from the
 * database: the entry stores the answer after it gives the specialty.
 */
export async function checkPersonSpecialties(
  handle: SpecialtyWriter,
  userId: string | null,
  sent: unknown,
  options: { ownSetup?: boolean; setup?: DemoSetup | null } = {},
): Promise<PersonSpecialtyCheck> {
  const list = typeof sent === "string" ? [sent] : sent;
  if (options.setup !== undefined) return check("person", handle, userId, list, narrowedFieldKeys(options.setup));
  const fields = options.ownSetup && userId ? narrowedFieldKeys(await setupOfPerson(userId)) : null;
  return check("person", handle, userId, list, fields);
}

/**
 * May this list be given to this patient? `patientId` is null for a patient that does not
 * exist yet. null is "no list" and passes as it is.
 */
export async function checkPatientSpecialties(
  handle: SpecialtyWriter,
  patientId: string | null,
  sent: unknown,
  scope?: SetupScope | null,
): Promise<PatientSpecialtyCheck> {
  if (sent === null) return { ok: true, value: null };
  // On a demo, the visitor's answer (their session's space, or the patient's) decides which
  // fields are in use for this patient; null at once everywhere else.
  const setup = scope?.demoSpace ? await setupOfScope(scope) : await setupOfPatient(patientId);
  return check("patient", handle, patientId, sent, narrowedFieldKeys(setup));
}

function checked(value: readonly string[]): string[] {
  if (!checkedLists.has(value)) {
    throw new Error("lib/specialties/assign.ts: a list that did not come out of a check is not written");
  }
  return [...value];
}

/** Write a person's checked list. Writes nothing when the stored list is the same. */
export async function writePersonSpecialties(
  handle: SpecialtyWriter,
  userId: string,
  value: readonly string[],
  at: Date = new Date(),
): Promise<void> {
  const names = checked(value);
  const [row] = rowsOf<{ written: number }>(
    await handle.execute(sql`SELECT specialties_set_user_rows(${userId}::uuid, ${textArray(names)}) AS written`),
  );
  // The person's row says when it last changed, as it did when the list was a column of it.
  if (Number(row?.written ?? 0) > 0) await handle.update(users).set({ updatedAt: at }).where(eq(users.id, userId));
}

/** Write a patient's checked list, or null for "no list". Writes nothing when it is the same. */
export async function writePatientSpecialties(
  handle: SpecialtyWriter,
  patientId: string,
  value: readonly string[] | null,
  at: Date = new Date(),
): Promise<void> {
  // "No list" and an empty list are the same since the cutover: no row.
  const names = value === null ? [] : checked(value);
  const [row] = rowsOf<{ written: number }>(
    await handle.execute(sql`SELECT specialties_set_patient_rows(${patientId}::uuid, ${textArray(names)}) AS written`),
  );
  // The patient's row says when it last changed, as it did when the list was a column of it.
  if (Number(row?.written ?? 0) > 0) {
    await handle.update(patients).set({ updatedAt: at }).where(eq(patients.id, patientId));
  }
}

/** Check and, when it passes, write: for a person who exists. Answers the check. */
export async function assignPersonSpecialties(
  handle: SpecialtyWriter,
  userId: string,
  sent: unknown,
  at?: Date,
  options: { setup?: DemoSetup | null } = {},
): Promise<PersonSpecialtyCheck> {
  const result = await checkPersonSpecialties(handle, userId, sent, options);
  if (result.ok) await writePersonSpecialties(handle, userId, result.value, at);
  return result;
}

/** Check and, when it passes, write: for a patient who exists. Answers the check. */
export async function assignPatientSpecialties(
  handle: SpecialtyWriter,
  patientId: string,
  sent: unknown,
  at?: Date,
): Promise<PatientSpecialtyCheck> {
  const result = await checkPatientSpecialties(handle, patientId, sent);
  if (result.ok) await writePatientSpecialties(handle, patientId, result.value, at);
  return result;
}
