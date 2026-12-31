// Admin → Modules on a real Postgres (lib/moduleSwitches.ts with lib/modules.ts): a switch, a
// preset and what the profile then says, who is recorded, and what a preset leaves alone.
//
// Runs only when MODULES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It writes the module
// switches, the specialty fields' `in_use`, the profile's preset, work style and word, and one
// Beta switch, and puts them back at the end: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { orgModuleRowId } from "./orgModuleRowId";

const url = process.env.MODULES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe("module switches in backups (no database)", () => {
  test("org_modules is in every server backup and restore; the Beta switches are not", async () => {
    const { SERVER_ONLY_BACKUP_TABLES, backupTablesFor } = await import("./backup/tables");
    const { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } = await import("./backup/columnMaps");
    for (const mode of ["clinical", "full_migration"]) {
      expect(backupTablesFor(mode)).toContain("org_modules");
      expect(backupTablesFor(mode)).not.toContain("org_feature_flags");
    }
    expect(SERVER_ONLY_BACKUP_TABLES as readonly string[]).toContain("org_modules");
    // After the accounts it points at.
    expect(TABLE_RESTORE_ORDER.indexOf("org_modules")).toBeGreaterThan(TABLE_RESTORE_ORDER.indexOf("users"));
    expect(TABLE_COLUMN_MAPS.organization_profile.columns.module_preset).toBe("modulePreset");
  });

  test("the column map names every column of org_modules", async () => {
    const { TABLE_COLUMN_MAPS } = await import("./backup/columnMaps");
    const { orgModules } = await import("@/db/schema/orgModules");
    const { getTableColumns } = await import("drizzle-orm");
    const columns = getTableColumns(orgModules);
    expect(Object.keys(TABLE_COLUMN_MAPS.org_modules.columns).sort()).toEqual(Object.values(columns).map((c) => c.name).sort());
    expect(Object.values(TABLE_COLUMN_MAPS.org_modules.columns).sort()).toEqual(Object.keys(columns).sort());
  });

  test("a row's id is worked out from its key, the same on every server", () => {
    expect(orgModuleRowId("surgery")).toBe(orgModuleRowId("surgery"));
    expect(orgModuleRowId("surgery")).not.toBe(orgModuleRowId("consult_queue"));
    expect(orgModuleRowId("surgery")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe.skipIf(!url)("module switches and presets on a scratch database", () => {
  let pool: Pool;
  let adminId: string;
  let adminName: string;
  let fieldsBefore: { key: string; in_use: boolean }[];
  let patientsBefore: number;

  const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
    (await pool.query(sql, params)).rows as T[];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    const [admin] = await q<{ id: string; first_name: string; last_name: string }>(
      `SELECT u.id, u.first_name, u.last_name FROM users u JOIN admins a ON a.user_id = u.id ORDER BY u.email LIMIT 1`,
    );
    adminId = admin.id;
    adminName = `${admin.first_name} ${admin.last_name}`.trim();
    await q(`DELETE FROM org_modules WHERE key IS NOT NULL`);
    await q(`DELETE FROM org_feature_flags WHERE key = 'anesthesia_record'`);
    await q(
      `INSERT INTO organization_profile (id, module_preset, work_style, mission_word) VALUES (1, NULL, 'missions', 'mission')
       ON CONFLICT (id) DO UPDATE SET module_preset = NULL, work_style = 'missions', mission_word = 'mission'`,
    );
    fieldsBefore = await q(`SELECT key, in_use FROM specialty_fields ORDER BY key`);
    patientsBefore = Number((await q<{ n: string }>(`SELECT count(*) AS n FROM patients`))[0].n);
  });

  afterAll(async () => {
    await q(`DELETE FROM org_modules WHERE key IS NOT NULL`);
    await q(`DELETE FROM org_feature_flags WHERE key = 'anesthesia_record'`);
    for (const f of fieldsBefore) await q(`UPDATE specialty_fields SET in_use = $2 WHERE key = $1`, [f.key, f.in_use]);
    await q(`UPDATE organization_profile SET module_preset = NULL, work_style = 'missions', mission_word = 'mission' WHERE id = 1`);
    await pool.end();
  });

  test("nobody switched anything: surgery on by default, no preset, the profile lists surgery", async () => {
    const { listModules } = await import("./moduleSwitches");
    const { profileSwitches } = await import("./modules");
    const list = await listModules();
    expect(list.preset).toBeNull();
    expect(list.modules.find((m) => m.key === "surgery")).toMatchObject({ enabled: true, on: true, changedAt: null });
    expect(list.modules.find((m) => m.key === "anesthesia_record")).toMatchObject({ beta: true, enabled: false, on: false });
    expect((await profileSwitches()).modules).toEqual(["surgery"]);
  });

  test("Telehealth: surgery off with who switched it, fields, work style, word; the profile drops surgery", async () => {
    const { applyPreset } = await import("./moduleSwitches");
    const { profileSwitches, isModuleEnabled, moduleOffRefusal } = await import("./modules");
    const list = await applyPreset("telehealth", adminId);
    const surgery = list.modules.find((m) => m.key === "surgery")!;
    expect(surgery).toMatchObject({ enabled: false, on: false, changedById: adminId, changedByName: adminName });
    expect(list.preset).toBe("telehealth");
    expect(list.workStyle).toBe("programs");
    expect(list.missionWord).toBe("program");
    const fields = Object.fromEntries((await q<{ key: string; in_use: boolean }>(`SELECT key, in_use FROM specialty_fields`)).map((f) => [f.key, f.in_use]));
    expect(fields.orthopedics).toBe(false);
    expect(fields.mental_health).toBe(true);
    // Medicine is a built-in field since migration 0112: the preset marks it in use. A field a
    // server doesn't have would be skipped, never made: the preset adds no field.
    expect(fields.medicine).toBe(true);
    expect(Object.keys(fields).sort()).toEqual(fieldsBefore.map((f) => f.key).sort());
    expect((await profileSwitches()).modules).toEqual([]);
    expect(await isModuleEnabled("surgery")).toBe(false);
    expect((await moduleOffRefusal("surgery"))?.code).toBe("feature_off");
    // The row's id is the one worked out from the key (the check in the database holds it too).
    const [row] = await q<{ id: string }>(`SELECT id FROM org_modules WHERE key = 'surgery'`);
    expect(row.id).toBe(orgModuleRowId("surgery"));
  });

  test("the Beta switch stays where it is: the anesthesia record counts as off while surgery is off", async () => {
    const { listModules } = await import("./moduleSwitches");
    const { setBetaFeature } = await import("./betaFeatures");
    await setBetaFeature("anesthesia_record", true, adminId);
    const list = await listModules();
    expect(list.modules.find((m) => m.key === "anesthesia_record")).toMatchObject({ enabled: true, on: false });
  });

  test("switching surgery back on brings it back, with the anesthesia record", async () => {
    const { setModule } = await import("./moduleSwitches");
    const { profileSwitches } = await import("./modules");
    const list = await setModule("surgery", true, adminId);
    expect(list.modules.find((m) => m.key === "surgery")).toMatchObject({ enabled: true, on: true, changedByName: adminName });
    expect((await profileSwitches()).modules).toEqual(["surgery", "anesthesia_record"]);
    // The same state again changes nothing (who switched it last stays).
    const before = (await q<{ changed_at: Date }>(`SELECT changed_at FROM org_modules WHERE key = 'surgery'`))[0].changed_at;
    await setModule("surgery", true, adminId);
    const after = (await q<{ changed_at: Date }>(`SELECT changed_at FROM org_modules WHERE key = 'surgery'`))[0].changed_at;
    expect(after.toISOString()).toBe(before.toISOString());
  });

  test("Surgical after Telehealth: fields and work style back, the Beta switch untouched, nothing deleted", async () => {
    const { applyPreset } = await import("./moduleSwitches");
    const list = await applyPreset("surgical", adminId);
    expect(list.preset).toBe("surgical");
    expect(list.workStyle).toBe("missions");
    expect(list.missionWord).toBe("mission");
    const fields = Object.fromEntries((await q<{ key: string; in_use: boolean }>(`SELECT key, in_use FROM specialty_fields`)).map((f) => [f.key, f.in_use]));
    expect(fields.orthopedics).toBe(true);
    // The Surgical preset names no other field: mental health stays as Telehealth left it.
    expect(fields.mental_health).toBe(true);
    const [flag] = await q<{ enabled: boolean }>(`SELECT enabled FROM org_feature_flags WHERE key = 'anesthesia_record'`);
    expect(flag.enabled).toBe(true);
    expect(Number((await q<{ n: string }>(`SELECT count(*) AS n FROM patients`))[0].n)).toBe(patientsBefore);
  });

  test("a word picked by hand from the longer list stays through a preset", async () => {
    const { applyPreset } = await import("./moduleSwitches");
    await q(`UPDATE organization_profile SET mission_word = 'project' WHERE id = 1`);
    expect((await applyPreset("telehealth", adminId)).missionWord).toBe("project");
  });

  test("the Specialty fields in use card: one field at a time, names listed, unknown fields refused", async () => {
    const { listModules, setSpecialtyFieldInUse, UnknownSpecialtyFieldError } = await import("./moduleSwitches");
    const medicine = (await listModules()).specialtyFields.find((f) => f.key === "medicine")!;
    expect(medicine).toMatchObject({ name: "Medicine", beta: false });
    expect(medicine.specialties).toEqual([
      "Family medicine",
      "Internal medicine",
      "Pediatrics",
      "Obstetrics and gynecology",
      "Dermatology",
      "Rheumatology",
      "Endocrinology and diabetes",
      "Cardiology",
    ]);
    const mental = (await listModules()).specialtyFields.find((f) => f.key === "mental_health")!;
    expect(mental).toMatchObject({ beta: true, specialties: ["Mental health", "Psychiatry", "Psychotherapy"] });
    const off = await setSpecialtyFieldInUse("medicine", false);
    expect(off.specialtyFields.find((f) => f.key === "medicine")!.inUse).toBe(false);
    const on = await setSpecialtyFieldInUse("medicine", true);
    expect(on.specialtyFields.find((f) => f.key === "medicine")!.inUse).toBe(true);
    await expect(setSpecialtyFieldInUse("unsorted", true)).rejects.toBeInstanceOf(UnknownSpecialtyFieldError);
    await expect(setSpecialtyFieldInUse("made_up", true)).rejects.toBeInstanceOf(UnknownSpecialtyFieldError);
    expect(on.specialtyFields.map((f) => f.key)).not.toContain("unsorted");
  });

  test("the organization profile carries the fields in use with their names (the pickers' list)", async () => {
    const { setSpecialtyFieldInUse } = await import("./moduleSwitches");
    const { readSpecialtyFieldsInUse } = await import("./specialties/offered");
    await setSpecialtyFieldInUse("orthopedics", false);
    await setSpecialtyFieldInUse("medicine", true);
    await setSpecialtyFieldInUse("mental_health", true);
    const fields = await readSpecialtyFieldsInUse();
    expect(fields.map((f) => f.key)).toEqual(["mental_health", "medicine"]);
    const psychotherapy = fields[0].specialties.find((s) => s.name === "Psychotherapy")!;
    expect(psychotherapy).toMatchObject({ key: "mental_health_psychotherapy", onPatients: true });
    const [row] = await q<{ id: string }>(`SELECT id FROM specialties WHERE key = 'mental_health_psychotherapy'`);
    expect(psychotherapy.id).toBe(row.id);
    // A retired name is not offered.
    await q(`UPDATE specialties SET retired_at = now() WHERE key = 'medicine_cardiology'`);
    expect((await readSpecialtyFieldsInUse())[1].specialties.map((s) => s.name)).not.toContain("Cardiology");
    await q(`UPDATE specialties SET retired_at = NULL WHERE key = 'medicine_cardiology'`);
    await setSpecialtyFieldInUse("orthopedics", true);
  });

  test("the database refuses a row whose id is not worked out from its key", async () => {
    await expect(
      q(`INSERT INTO org_modules (key, id, enabled) VALUES ('made_up', gen_random_uuid(), true)`),
    ).rejects.toThrow(/org_modules_id_from_key/);
  });
});
