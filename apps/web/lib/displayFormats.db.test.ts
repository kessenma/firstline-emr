// The display formats (docs/features/languages README D21) against a real database: migration
// 0099's columns and defaults, and PATCH /api/user-settings/{id} writing them and refusing an
// unknown value. Runs only with FORMATS_TEST_DATABASE_URL pointing at a migrated, seeded
// scratch database (scripts/seed-demo.ts). It changes the seeded account "sara" and puts her
// settings back at the end.
//
//   FORMATS_TEST_DATABASE_URL=postgres://... bun test lib/displayFormats.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.FORMATS_TEST_DATABASE_URL;

describe.skipIf(!url)("display formats in user_settings (database)", () => {
  let pool: import("pg").Pool;
  let sara = "";
  let before: Record<string, unknown> | null = null;
  let current: unknown = null;
  const dal = dalStandIn(() => current);

  const row = async () =>
    (
      await pool.query(
        "select number_format, date_format, time_format, unit_system from user_settings where user_id = $1",
        [sara],
      )
    ).rows[0] as Record<string, string> | undefined;

  async function patch(body: unknown) {
    const { NextRequest } = await import("next/server");
    const { PATCH } = await import("@/app/api/user-settings/[id]/route");
    const req = new NextRequest(`http://localhost:3621/api/user-settings/${sara}`, {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    });
    const res: Response = await PATCH(req, { params: Promise.resolve({ id: sara }) });
    return res.status;
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    mock.module("@/lib/dal", () => dal.module);
    const { getPool } = await import("@/db/connection");
    pool = getPool();
    sara = (await pool.query("select id from users where email = $1", ["sara@demo.firstline.local"])).rows[0].id;
    current = { isAuth: true, userId: sara, email: "sara@demo.firstline.local", accountType: CLINICIAN, isAdmin: false, doctorSpecialty: [] };
    before = (await row()) ?? null;
  });

  afterAll(async () => {
    if (before) {
      await pool.query(
        "update user_settings set number_format = $2, date_format = $3, time_format = $4 where user_id = $1",
        [sara, before.number_format, before.date_format, before.time_format],
      );
    }
    dal.handOver();
  });

  // time_format is main's column (My cases round 2): 'auto', which the formats read as 24-hour.
  test("the columns exist with their defaults: decimal point, month by name, auto (24-hour)", async () => {
    const cols = (
      await pool.query(
        `select column_name, column_default, is_nullable from information_schema.columns
         where table_name = 'user_settings' and column_name in ('number_format', 'date_format', 'time_format')
         order by column_name`,
      )
    ).rows;
    expect(cols).toEqual([
      { column_name: "date_format", column_default: "'month'::character varying", is_nullable: "NO" },
      { column_name: "number_format", column_default: "'point'::character varying", is_nullable: "NO" },
      { column_name: "time_format", column_default: "'auto'::character varying", is_nullable: "NO" },
    ]);
  });

  test("every value is written and read back; the units stay as they were", async () => {
    const units = (await row())?.unit_system;
    for (const [numberFormat, dateFormat, timeFormat] of [
      ["comma", "dmy", "12h"],
      ["arabic", "iso", "24h"],
      ["point", "mdy", "12h"],
      ["point", "month", "24h"],
    ]) {
      expect(await patch({ settings: { numberFormat, dateFormat, timeFormat } })).toBe(200);
      expect(await row()).toMatchObject({ number_format: numberFormat, date_format: dateFormat, time_format: timeFormat });
    }
    expect((await row())?.unit_system).toBe(units);
  });

  test("an unknown value is refused and the row keeps what it had", async () => {
    expect(await patch({ settings: { numberFormat: "comma" } })).toBe(200);
    expect(await patch({ settings: { numberFormat: "roman" } })).toBe(400);
    expect(await patch({ settings: { dateFormat: "yyyy", numberFormat: "point" } })).toBe(400);
    expect((await row())?.number_format).toBe("comma");
  });

  test("the organization's month set and switched-off languages have their defaults", async () => {
    const cols = (
      await pool.query(
        `select column_name, column_default from information_schema.columns
         where table_name = 'organization_profile' and column_name in ('arabic_month_names', 'patient_languages_off')
         order by column_name`,
      )
    ).rows;
    expect(cols).toEqual([
      { column_name: "arabic_month_names", column_default: "'gulf'::character varying" },
      { column_name: "patient_languages_off", column_default: "'[]'::jsonb" },
    ]);
  });
});
