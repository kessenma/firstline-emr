// apps/web/lib/specialties/copy.ts
//
// The few calls code makes into the specialty tables outside the one writer (assign.ts): a
// restore and the demo seed put back whole lists of names, made-up ones too, and the demo
// reset tidies the catalogue. Until the cutover this file held the helpers of the copy from
// the two list columns; the columns and the copy are gone.
import { sql, type SQL } from "drizzle-orm";

/** Anything that runs SQL: the app's `db`, or a transaction. */
export interface SqlRunner {
  execute(query: SQL): Promise<unknown>;
}

const rowsOf = <T>(result: unknown): T[] =>
  ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

const nameList = (names: readonly string[]): SQL =>
  names.length === 0
    ? sql`'{}'::text[]`
    : sql`ARRAY[${sql.join(
        names.map((name) => sql`${name}`),
        sql`, `,
      )}]::text[]`;

/**
 * Give a person the specialties a list of names names, as it is: a name that matches no
 * specialty is kept as a retired `unsorted` one (plan D32). NOT for a list from a request:
 * that goes through assign.ts, which checks it. For a restore (what a backup held) and the
 * demo seed (made-up rows on a database it has just emptied). Answers how many rows it wrote.
 */
export async function putBackPersonSpecialties(
  handle: SqlRunner,
  userId: string,
  names: readonly string[],
): Promise<number> {
  const [row] = rowsOf<{ written: number }>(
    await handle.execute(
      sql`select specialties_set_user_rows(u.id, ${nameList(names)}) as written from users u where u.id = ${userId}::uuid`,
    ),
  );
  return Number(row?.written ?? 0);
}

/** The same for a patient. */
export async function putBackPatientSpecialties(
  handle: SqlRunner,
  patientId: string,
  names: readonly string[],
): Promise<number> {
  const [row] = rowsOf<{ written: number }>(
    await handle.execute(
      sql`select specialties_set_patient_rows(p.id, ${nameList(names)}) as written from patients p where p.id = ${patientId}::uuid`,
    ),
  );
  return Number(row?.written ?? 0);
}

/**
 * The demo reset only: forget the `unsorted` specialties nobody holds (a visitor's made-up
 * name). One is made again the moment a name needs it.
 */
export async function forgetUnheldUnsortedSpecialties(tx: SqlRunner): Promise<void> {
  await tx.execute(sql`
    delete from specialties s
     where s.field_id = (select f.id from specialty_fields f where f.key = 'unsorted')
       and not exists (select 1 from user_specialties us where us.specialty_id = s.id)
       and not exists (select 1 from patient_specialties ps where ps.specialty_id = s.id)`);
}
