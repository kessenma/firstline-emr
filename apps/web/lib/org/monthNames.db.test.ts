// Month names per form (open-prs board PR-Q20) against a real Postgres: the column the
// migration adds starts as {} (today's names), a save through the same code the admin route
// uses stores only what differs from the defaults, it reads back through the profile, junk in
// the column is dropped on read, and the backup column map knows the column. Runs only when
// MONTH_NAMES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` (and, as in CI, `bun scripts/seed-demo.ts`). It puts
// the column back as it found it.
//
//   MONTH_NAMES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/org/monthNames.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import {
  DEFAULT_MONTH_NAME_SETTINGS,
  mergeMonthNames,
  storedMonthNames,
} from "@firstline/shared/patient-utils";
import { TABLE_COLUMN_MAPS } from "@/lib/backup/columnMaps";

const url = process.env.MONTH_NAMES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("month names on the organization profile, on a scratch database", () => {
  let pool: Pool;
  let profile: typeof import("./profile");
  let before: { exists: boolean; monthNames: unknown } = { exists: false, monthNames: null };

  const column = async () =>
    (await pool.query("select month_names from organization_profile where id = 1")).rows[0]?.month_names;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    profile = await import("./profile");
    const { rows } = await pool.query("select month_names from organization_profile where id = 1");
    before = { exists: rows.length > 0, monthNames: rows[0]?.month_names ?? null };
  });

  afterAll(async () => {
    if (before.exists) {
      await pool.query("update organization_profile set month_names = $1::jsonb where id = 1", [
        JSON.stringify(before.monthNames),
      ]);
    } else {
      await pool.query("delete from organization_profile where id = 1");
    }
    profile.invalidateOrgProfile();
    await pool.end();
  });

  test("the column is jsonb, not null, default {}", async () => {
    const { rows } = await pool.query(
      `select data_type, is_nullable, column_default from information_schema.columns
        where table_name = 'organization_profile' and column_name = 'month_names'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].data_type).toBe("jsonb");
    expect(rows[0].is_nullable).toBe("NO");
    expect(String(rows[0].column_default)).toContain("'{}'");
    // A row written without the column gets {} (the demo seed writes the profile this way).
    await pool.query("insert into organization_profile (id) values (1) on conflict (id) do nothing");
    if (!before.exists) expect(await column()).toEqual({});
  });

  test("a save stores only the changes and reads back through the profile", async () => {
    profile.invalidateOrgProfile();
    const current = (await profile.getOrgProfile()).monthNames;
    const next = mergeMonthNames(current, {
      patient_intake: { arabic: "ar-levant", farsi: "fa-af" },
      rx_valid_till: { show: "numbers" },
    });
    const saved = await profile.updateOrgProfile({ monthNames: storedMonthNames(next) }, null);
    expect(await column()).toEqual({
      ...storedMonthNames(current),
      patient_intake: { arabic: "ar-levant", farsi: "fa-af" },
      rx_valid_till: { show: "numbers" },
    });
    expect(saved.monthNames.patient_intake).toEqual({ show: "names", arabic: "ar-levant", farsi: "fa-af" });
    expect(saved.monthNames.rx_valid_till.show).toBe("numbers");
    expect(profile.toPublicProfile(saved).monthNames).toEqual(saved.monthNames);
  });

  test("the Maghreb names (PR-Q24) store and read back like the others", async () => {
    for (const arabic of ["ar-dz", "ar-ma"] as const) {
      const current = (await profile.getOrgProfile()).monthNames;
      const saved = await profile.updateOrgProfile(
        { monthNames: storedMonthNames(mergeMonthNames(current, { patient_intake: { arabic } })) },
        null,
      );
      expect(((await column()) as Record<string, any>).patient_intake.arabic).toBe(arabic);
      profile.invalidateOrgProfile();
      expect((await profile.getOrgProfile()).monthNames.patient_intake.arabic).toBe(arabic);
      expect(saved.monthNames.patient_intake.arabic).toBe(arabic);
    }
  });

  test("back to the defaults stores {}", async () => {
    await profile.updateOrgProfile({ monthNames: storedMonthNames(DEFAULT_MONTH_NAME_SETTINGS) }, null);
    expect(await column()).toEqual({});
    expect((await profile.getOrgProfile()).monthNames).toEqual(DEFAULT_MONTH_NAME_SETTINGS);
  });

  test("junk in the column is dropped on read, defaults filled in", async () => {
    await pool.query("update organization_profile set month_names = $1::jsonb where id = 1", [
      JSON.stringify({ patient_intake: { arabic: "ar-levant", show: 3 }, later_form: { show: "numbers" } }),
    ]);
    profile.invalidateOrgProfile();
    const read = (await profile.getOrgProfile()).monthNames;
    expect(read.patient_intake).toEqual({ show: "names", arabic: "ar-levant", farsi: "fa" });
    expect(Object.keys(read)).not.toContain("later_form");
  });

  test("backups carry the column as JSON text", () => {
    const map = TABLE_COLUMN_MAPS.organization_profile;
    expect(map.columns.month_names).toBe("monthNames");
    expect(map.jsonTextColumns).toContain("monthNames");
  });
});
