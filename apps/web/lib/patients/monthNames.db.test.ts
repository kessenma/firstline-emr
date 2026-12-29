// The patient's month names (patients.month_names, open-prs board PR-Q25) against a real
// Postgres: the migration adds a nullable column with no default (null = the form's admin
// default), every existing patient starts with null, a set written through the app's db reads
// back, the intake form's GET view carries it, and a server backup holds it and maps it back on
// restore. Runs only when PATIENT_MONTH_NAMES_TEST_DATABASE_URL points at a scratch database
// built with `bun scripts/check-migrations.ts --apply` (and, as in CI, `bun scripts/seed-demo.ts`).
// It removes the one made-up patient it adds.
//
//   PATIENT_MONTH_NAMES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/patients/monthNames.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";

const url = process.env.PATIENT_MONTH_NAMES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("a patient's month names, on a scratch database", () => {
  let pool: Pool;
  let patientId = "";

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    const { rows } = await pool.query(
      "insert into patients (first_name, last_name, language) values ('Testa', 'Monthnames', 'Arabic') returning id",
    );
    patientId = rows[0].id;
  });

  afterAll(async () => {
    if (patientId) await pool.query("delete from patients where id = $1", [patientId]);
    await pool.end();
  });

  test("the column is varchar(32), nullable, with no default; existing patients hold null", async () => {
    const { rows } = await pool.query(
      `select data_type, character_maximum_length, is_nullable, column_default
         from information_schema.columns where table_name = 'patients' and column_name = 'month_names'`,
    );
    expect(rows).toEqual([
      { data_type: "character varying", character_maximum_length: 32, is_nullable: "YES", column_default: null },
    ]);
    const { rows: set } = await pool.query("select count(*)::int as n from patients where month_names is not null");
    expect(set[0].n).toBe(0);
  });

  test("a set written through the app's db reads back, and null puts it back to the default", async () => {
    const { db } = await import("@/db");
    const { patients } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const { getPatientById } = await import("@/lib/telegram-db-helpers");
    const { intakeFormPatientView } = await import("@/lib/intakeFormView");

    await db.update(patients).set({ monthNames: "ar-levant" }).where(eq(patients.id, patientId));
    const row = await getPatientById(patientId);
    expect(row?.monthNames).toBe("ar-levant");
    // What the intake form's GET sends: the form starts with it.
    expect(intakeFormPatientView(row!).monthNames).toBe("ar-levant");

    await db.update(patients).set({ monthNames: null }).where(eq(patients.id, patientId));
    expect((await getPatientById(patientId))?.monthNames).toBeNull();
  });

  test("a server backup holds it, and a restore maps it back", async () => {
    await pool.query("update patients set month_names = 'ar-dz' where id = $1", [patientId]);
    const { collectTablesData } = await import("@/lib/backup/backupGenerator");
    const { mapRecord } = await import("@/lib/backup/restoreService");
    const { tablesData } = await collectTablesData(["patients"]);
    expect(tablesData.patients.columns).toContain("month_names");
    const record = tablesData.patients.records.find((r) => r.id === patientId);
    expect(record?.month_names).toBe("ar-dz");
    expect(mapRecord(record!, "patients")?.monthNames).toBe("ar-dz");
    // A phone backup has no such column: the restore leaves the record's value alone.
    const { month_names: _drop, ...phoneShaped } = record!;
    expect("monthNames" in (mapRecord(phoneShaped, "patients") ?? {})).toBe(false);
  });
});
