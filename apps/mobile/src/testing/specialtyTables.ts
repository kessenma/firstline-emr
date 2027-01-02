// apps/mobile/src/testing/specialtyTables.ts
// For tests that run the phone's local SQL in SQLite (node:sqlite): the specialty tables as the
// phone holds them since the cutover, and a way to give a person or a patient their names.
// db/specialtySql.ts reads these tables by a join; a test database without them cannot run
// its queries.

interface TestDb {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Array<Record<string, unknown>>; run(...params: unknown[]): unknown };
}

/** The four tables, with the columns the sync rules send. */
export const SPECIALTY_TABLES_SQL = `
  CREATE TABLE specialty_fields (id, key, name, beta, in_use, sort, created_at);
  CREATE TABLE specialties (id, field_id, key, name, on_patients, sort, retired_at, created_at);
  CREATE TABLE user_specialties (id, user_id, specialty_id, position);
  CREATE TABLE patient_specialties (id, patient_id, specialty_id, position);`;

/**
 * Rows for the names a person or a patient holds, in the order given. A name the catalogue
 * does not have yet gets a specialty row (as the server makes one for a name it is given).
 */
export function giveSpecialties(db: TestDb, holder: 'user' | 'patient', id: string, names: readonly string[]): void {
  names.forEach((name, position) => {
    let specialtyId = db.prepare('SELECT id FROM specialties WHERE name = ?').all(name)[0]?.id as string | undefined;
    if (!specialtyId) {
      const count = Number(db.prepare('SELECT count(*) AS n FROM specialties').all()[0].n);
      specialtyId = `specialty-${count + 1}`;
      db.prepare('INSERT INTO specialties (id, key, name, on_patients, sort) VALUES (?, ?, ?, 1, ?)').run(
        specialtyId,
        `key-${count + 1}`,
        name,
        count,
      );
    }
    db.prepare(`INSERT INTO ${holder}_specialties (id, ${holder}_id, specialty_id, position) VALUES (?, ?, ?, ?)`).run(
      `${holder}:${id}:${position}`,
      id,
      specialtyId,
      position,
    );
  });
}

/** The names in a fixture's text: a JSON list, one bare name, or none (NULL, '', '[]'). */
export function namesOf(text: string | null | undefined): string[] {
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.filter((n): n is string => typeof n === 'string') : [];
  } catch {
    return text.trim() ? [text.trim()] : [];
  }
}
