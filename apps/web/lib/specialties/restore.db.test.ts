// A restore and the specialty tables, against a real Postgres. A backup holds the catalogue
// (specialty_fields, specialties) and the names on people and patients; what each of them holds
// (user_specialties, patient_specialties) is made again by the database. Whatever is chosen and
// in whatever order it comes back, the end is the same: `specialties_in_step()` returns nothing.
//
// Runs only when SPECIALTIES_RESTORE_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. IT OVERWRITES people,
// patients and the specialty catalogue of the database it is pointed at: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { SERVER_ONLY_BACKUP_TABLES, backupTablesFor } from "@/lib/backup/tables";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "@/lib/backup/columnMaps";

const url = process.env.SPECIALTIES_RESTORE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const CATALOGUE = ["specialty_fields", "specialties"];
const HOLDINGS = ["user_specialties", "patient_specialties"];

describe("a backup and the specialty tables", () => {
  test("the catalogue is in every server backup; what people and patients hold is not", () => {
    for (const mode of ["clinical", "full_migration"]) {
      const tables = backupTablesFor(mode);
      for (const t of CATALOGUE) expect(tables).toContain(t);
      for (const t of HOLDINGS) expect(tables).not.toContain(t);
    }
    for (const t of CATALOGUE) {
      expect(SERVER_ONLY_BACKUP_TABLES as readonly string[]).toContain(t);
      expect(TABLE_COLUMN_MAPS[t]).toBeDefined();
      expect(TABLE_RESTORE_ORDER).toContain(t);
    }
    for (const t of HOLDINGS) {
      expect(TABLE_COLUMN_MAPS[t]).toBeUndefined();
      expect(TABLE_RESTORE_ORDER).not.toContain(t);
    }
  });

  test("fields restore before the specialties under them", () => {
    const at = (t: string) => TABLE_RESTORE_ORDER.indexOf(t);
    expect(at("specialty_fields")).toBeLessThan(at("specialties"));
  });

  test("the column maps name every column of the two tables", async () => {
    const schema = await import("@/db/schema/specialties");
    const { getTableColumns } = await import("drizzle-orm");
    for (const [name, table] of [
      ["specialty_fields", schema.specialtyFields],
      ["specialties", schema.specialties],
    ] as const) {
      const columns = Object.values(getTableColumns(table)).map((c) => c.name).sort();
      expect(Object.keys(TABLE_COLUMN_MAPS[name].columns).sort()).toEqual(columns);
      expect(Object.values(TABLE_COLUMN_MAPS[name].columns).sort()).toEqual(Object.keys(getTableColumns(table)).sort());
    }
  });

  test("choosing one catalogue table brings the other, when the backup has it", async () => {
    const { withCompanionTables } = await import("@/lib/backup/restoreService");
    const has = (names: string[]) => (t: string) =>
      names.includes(t) ? { recordCount: 1, empty: false, nullRecord: false, async *records() {} } : null;
    expect(withCompanionTables(["specialty_fields"], has(CATALOGUE))).toEqual(CATALOGUE);
    expect(withCompanionTables(["specialties"], has(CATALOGUE))).toEqual(["specialties", "specialty_fields"]);
    expect(withCompanionTables(["specialties"], has(["specialties"]))).toEqual(["specialties"]);
    expect(withCompanionTables(["users"], has(CATALOGUE))).toEqual(["users"]);
  });
});

describe.skipIf(!url)("restoring, on a scratch database", () => {
  let pool: Pool;
  let restore: typeof import("@/lib/backup/restoreService");
  let generator: typeof import("@/lib/backup/backupGenerator");
  type Backup = Awaited<ReturnType<typeof generator.collectTablesData>>["tablesData"];
  let backup: Backup;
  let holdingsAtStart: unknown[];

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const outOfStep = () => q("select kind, id from specialties_in_step()");
  const count = async (table: string) => Number((await q<{ n: number }>(`select count(*)::int as n from "${table}"`))[0].n);
  /** Who holds what, in which order. */
  const holdings = () =>
    q(
      `select 'u' as k, user_id::text as owner, specialty_id::text as s,
              row_number() over (partition by user_id order by position)::int as nth
         from user_specialties
       union all
       select 'p', patient_id::text, specialty_id::text,
              row_number() over (partition by patient_id order by position)::int
         from patient_specialties
       order by 1, 2, 4`,
    );
  /** The two name columns, to show a restore of the same data changes no name. */
  const names = () =>
    q(
      `select 'u' as k, id::text, doctor_specialty as names from users
       union all select 'p', id::text, specialties from patients order by 1, 2`,
    );
  const run = (tables: Backup, selected: string[], destructive = false) =>
    restore.executeRestore({
      backupData: { version: 1, tables },
      selectedTables: selected,
      conflictStrategy: "overwrite",
      destructive,
    });
  const only = (tables: Backup, keep: string[]): Backup =>
    Object.fromEntries(Object.entries(tables).filter(([name]) => keep.includes(name)));
  /** No result of the restore reports a failure. */
  const clean = (results: Array<{ tableName: string; failed: number; errors: string[] }>) =>
    results.filter((r) => r.failed > 0).map((r) => `${r.tableName}: ${r.errors[0]}`);

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    restore = await import("@/lib/backup/restoreService");
    generator = await import("@/lib/backup/backupGenerator");
    expect(await outOfStep()).toEqual([]);
    backup = (await generator.collectTablesData(["users", "patients", ...CATALOGUE])).tablesData;
    holdingsAtStart = await holdings();
    expect(holdingsAtStart.length).toBeGreaterThan(20);
    expect(backup.specialties.records.length).toBeGreaterThanOrEqual(10);
    expect(backup.specialty_fields.records.length).toBeGreaterThanOrEqual(3);
  });

  afterAll(async () => {
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  /** As a server that has lost its catalogue and every holding (names untouched). */
  async function emptyCatalogue(): Promise<void> {
    await pool.query("truncate table specialty_fields cascade");
    for (const t of [...CATALOGUE, ...HOLDINGS]) expect(await count(t)).toBe(0);
    // Nothing matches anything now, so nothing disagrees either.
    expect(await outOfStep()).toEqual([]);
  }

  test("a backup made before the specialty tables: people and patients only", async () => {
    const before = await names();
    // Change what the server has, so the restore really writes names.
    await pool.query("update users set doctor_specialty = '{}' where cardinality(doctor_specialty) > 0");
    await pool.query("update patients set specialties = array['Spine'] where cardinality(specialties) > 0");
    expect(await count("user_specialties")).toBe(0);

    const results = await run(only(backup, ["users", "patients"]), ["users", "patients"]);
    expect(clean(results)).toEqual([]);
    expect(await names()).toEqual(before);
    expect(await holdings()).toEqual(holdingsAtStart);
    expect(await outOfStep()).toEqual([]);
  });

  test("catalogue first, then people and patients", async () => {
    await emptyCatalogue();
    const results = await run(backup, [...CATALOGUE, "users", "patients"]);
    expect(clean(results)).toEqual([]);
    expect(await holdings()).toEqual(holdingsAtStart);
    expect(await outOfStep()).toEqual([]);
  });

  test("people and patients first, the catalogue in a second restore", async () => {
    await emptyCatalogue();
    const first = await run(only(backup, ["users", "patients"]), ["users", "patients"]);
    expect(clean(first)).toEqual([]);
    // Their names match nothing at this moment: no rows yet.
    expect(await count("user_specialties")).toBe(0);
    expect(await count("patient_specialties")).toBe(0);

    const second = await run(only(backup, CATALOGUE), CATALOGUE);
    expect(clean(second)).toEqual([]);
    expect(await holdings()).toEqual(holdingsAtStart);
    expect(await outOfStep()).toEqual([]);
  });

  test("the catalogue alone, replacing what is there", async () => {
    const before = await names();
    const results = await run(only(backup, CATALOGUE), ["specialties"], true);
    expect(clean(results)).toEqual([]);
    // Emptying the catalogue emptied the holdings; they are back, and no name was touched.
    expect(await count("specialty_fields")).toBe(backup.specialty_fields.records.length);
    expect(await holdings()).toEqual(holdingsAtStart);
    expect(await names()).toEqual(before);
    expect(await outOfStep()).toEqual([]);
  });

  test("the last step alone repairs rows that went missing", async () => {
    await pool.query(
      `do $$ begin
         perform set_config('firstline.specialty_mirror', 'busy', true);
         delete from user_specialties;
         delete from patient_specialties;
       end $$`,
    );
    expect((await outOfStep()).length).toBeGreaterThan(0);
    // A restore of nothing still ends with the rebuild.
    const results = await run({}, []);
    expect(clean(results)).toEqual([]);
    expect(await holdings()).toEqual(holdingsAtStart);
    expect(await outOfStep()).toEqual([]);
  });
});
