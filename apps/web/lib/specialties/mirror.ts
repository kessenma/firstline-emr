// apps/web/lib/specialties/mirror.ts
//
// The few calls code makes into the specialty mirror. The mirror itself lives in the database
// (db/migrations/specialties_mirror.sql): triggers keep user_specialties and
// patient_specialties equal to users.doctor_specialty and patients.specialties.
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
 * Stop the mirror for the rest of THIS transaction (the setting ends with it). For a caller
 * that deletes or writes rows wholesale and must not have each one answered, such as the demo
 * reset. Call resumeSpecialtyMirror() after the writes and rebuildSpecialtyHoldings() before
 * the transaction ends.
 */
export async function pauseSpecialtyMirror(tx: SqlRunner): Promise<void> {
  await tx.execute(sql`select set_config('firstline.specialty_mirror', 'busy', true)`);
}

/** The mirror answers writes again in this transaction. */
export async function resumeSpecialtyMirror(tx: SqlRunner): Promise<void> {
  await tx.execute(sql`select set_config('firstline.specialty_mirror', '', true)`);
}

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

/** The people and patients whose array and rows disagree. Empty when all is well. */
export async function specialtiesOutOfStep(
  handle: SqlRunner,
): Promise<Array<{ kind: "user" | "patient"; id: string }>> {
  return rowsOf<{ kind: "user" | "patient"; id: string }>(
    await handle.execute(sql`select kind, id from specialties_in_step()`),
  );
}
