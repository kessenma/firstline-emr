// apps/web/lib/specialties/copy.ts
//
// The few calls code makes into the specialty copy. The copy itself lives in the database
// (db/migrations/specialties.sql): triggers keep user_specialties and patient_specialties equal
// to users.doctor_specialty and patients.specialties, one way.
//
// Nothing reads the tables yet. These helpers are for the two callers that write rows in bulk
// (the demo reset and a restore) and for checks.
import { sql, type SQL } from "drizzle-orm";

/** Anything that runs SQL: the app's `db`, or a transaction. */
export interface SqlRunner {
  execute(query: SQL): Promise<unknown>;
}

const rowsOf = <T>(result: unknown): T[] =>
  ((result as { rows?: T[] }).rows ?? (result as T[])) as T[];

/**
 * Make every person's and patient's rows equal to their array again. Writes only rows that
 * differ, and never an array. Answers how many rows it wrote.
 */
export async function rebuildSpecialtyHoldings(handle: SqlRunner): Promise<number> {
  const [row] = rowsOf<{ written: number }>(
    await handle.execute(sql`select specialties_rebuild_holdings() as written`),
  );
  return Number(row?.written ?? 0);
}

/** The people and patients whose rows disagree with their array. Empty when all is well. */
export async function specialtiesOutOfStep(
  handle: SqlRunner,
): Promise<Array<{ kind: "user" | "patient"; id: string }>> {
  return rowsOf<{ kind: "user" | "patient"; id: string }>(
    await handle.execute(sql`select kind, id from specialties_in_step()`),
  );
}

/**
 * The demo reset only: forget the `unsorted` specialties nobody holds (a visitor's made-up
 * name). The copy makes one again the moment a name needs it.
 */
export async function forgetUnheldUnsortedSpecialties(tx: SqlRunner): Promise<void> {
  await tx.execute(sql`
    delete from specialties s
     where s.field_id = (select f.id from specialty_fields f where f.key = 'unsorted')
       and not exists (select 1 from user_specialties us where us.specialty_id = s.id)
       and not exists (select 1 from patient_specialties ps where ps.specialty_id = s.id)`);
}
