// apps/web/lib/admin/statisticsSummary.db.test.ts
//
// The statistics summary's counts against a real Postgres: a waiting signup (authorized null,
// as sign-up stores it) counts as a new signup, a denial as denied, approved accounts split into
// clinicians and triage, admins are counted, and last week / last month follow created_at.
//
// Runs only when STATISTICS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`. It compares the counts before and after adding
// made-up accounts, so seeded rows don't matter, and removes those accounts again.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { StatisticsData } from "@firstline/shared/admin";

const url = process.env.STATISTICS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("statistics summary on a scratch database", () => {
  let pool: Pool;
  let summary: typeof import("./statisticsSummary");
  const tag = randomUUID().slice(0, 8);
  const domain = `w3-stats-${tag}.example.test`;
  const viewer = { userId: randomUUID(), demoSpace: null };
  let before: StatisticsData;
  let after: StatisticsData;

  const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000);
  async function account(
    name: string,
    accountType: string,
    authorized: boolean | null,
    createdAt: Date,
    denialDate: Date | null = null,
  ): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, denial_date, created_at)
       values ($1, 'Made-up', $2, $3, $4, $5, $6) returning id`,
      [`${name}@${domain}`, name, accountType, authorized, denialDate, createdAt],
    );
    return rows[0].id;
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    summary = await import("./statisticsSummary");
    before = await summary.readStatisticsSummary(viewer);

    await account("waiting", CLINICIAN, null, daysAgo(1)); // signup: authorized null
    await account("denied", TRIAGE, false, daysAgo(2), daysAgo(1));
    // authorized false without a denial date is neither waiting nor denied.
    await account("unset", TRIAGE, false, daysAgo(3));
    await account("doctor", CLINICIAN, true, daysAgo(10));
    const triage = await account("triage", TRIAGE, true, daysAgo(40));
    await pool.query(
      `insert into admins (user_id, first_name, last_name, email) values ($1, 'Made-up', 'triage', $2)`,
      [triage, `triage@${domain}`],
    );

    after = await summary.readStatisticsSummary(viewer);
  });

  afterAll(async () => {
    await pool.query(`delete from admins where email like $1`, [`%@${domain}`]);
    await pool.query(`delete from users where email like $1`, [`%@${domain}`]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  const delta = (pick: (s: StatisticsData) => number) => pick(after) - pick(before);

  test("a waiting signup (authorized null) is a new signup; a denial with a date is denied", () => {
    expect(delta((s) => s.userCounts.newSignups)).toBe(1);
    expect(delta((s) => s.userCounts.deniedUsers)).toBe(1);
  });

  test("approved accounts: total and existing, split into clinicians and triage", () => {
    expect(delta((s) => s.userCounts.totalUsers)).toBe(2);
    expect(delta((s) => s.userCounts.existingUsers)).toBe(2);
    expect(delta((s) => s.userCounts.doctorCount)).toBe(1);
    expect(delta((s) => s.userCounts.triageCount)).toBe(1);
  });

  test("admins are counted", () => {
    expect(delta((s) => s.userCounts.adminUsers)).toBe(1);
  });

  test("signups in the last 7 and 30 days follow created_at", () => {
    expect(delta((s) => s.activityMetrics.lastWeekSignups)).toBe(3);
    expect(delta((s) => s.activityMetrics.lastMonthSignups)).toBe(4);
  });

  test("the approved clinician's specialties are counted (none here, so no change)", () => {
    const total = (s: StatisticsData) => s.specialtyBreakdown.reduce((a, b) => a + b.count, 0);
    expect(delta(total)).toBe(0);
  });
});
