// A demo's reset and the page for local staff, against a real Postgres (drugs on a mission,
// phase DR5): the links visitors made and the reports sent through them, with their record of
// use, are gone after a reset. Runs only when DRUG_REPORT_RESET_TEST_DATABASE_URL points at a
// scratch database built with `bun scripts/check-migrations.ts --apply` and
// `bun scripts/seed-demo.ts` (so it carries the demo marker).
//
// IT RESETS THE WHOLE DATABASE it is pointed at, the way a demo server's nightly reset does:
// give it a throwaway copy and nothing else. It sets DEMO_MODE for this process only. Every
// value is made up here, and no link or code is written in this file.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";

const url = process.env.DRUG_REPORT_RESET_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("a demo reset and the reports from the clinic, on a scratch database", () => {
  let pool: Pool;
  let reset: typeof import("@/lib/demo/reset");
  const demoModeBefore = process.env.DEMO_MODE;
  const count = async (table: string) => Number((await pool.query(`select count(*)::int as n from "${table}"`)).rows[0].n);
  const digestOf = () => createHash("sha256").update(randomUUID()).digest("hex");

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    reset = await import("@/lib/demo/reset");
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    const { getPool } = await import("@/db/connection");
    await getPool().end();
    await pool.end();
  });

  test("both tables are emptied: a visitor's links, a seeded mission's, and their record of use", async () => {
    const space = randomUUID();
    const mission = (await pool.query("select id from missions order by id limit 1")).rows[0].id as string;
    const link = async (demoSpace: string | null, missionId: string | null) =>
      (
        await pool.query(
          `insert into mission_drug_reports (demo_space, mission_id, scope_key, link_hash, code_hash, code_salt, for_name, expires_at, state, lines, sender_name, sent_at)
           values ($1, $2::uuid, coalesce(($2::uuid)::text, 'org'), $3, $4, $5, 'Made-up Person', now() + interval '7 days', 'sent', $6::jsonb, 'Made-up Sender', now()) returning id`,
          [demoSpace, missionId, digestOf(), digestOf(), randomUUID(), JSON.stringify({ lines: [], added: [{ name: "Testdrug Extra", note: "test value" }] })],
        )
      ).rows[0].id as string;
    const ids = [await link(space, mission), await link(null, mission), await link(null, null)];
    for (const id of ids) await pool.query("insert into mission_drug_report_attempts (report_id, what, ip_hash) values ($1, 'opened', $2), ($1, 'sent', $2)", [id, digestOf()]);
    expect(await count("mission_drug_reports")).toBe(3);
    expect(await count("mission_drug_report_attempts")).toBe(6);
    // A reset runs only when something was written since the last one: say so, as the proxy does.
    await pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
    const result = await reset.resetDemo();
    expect(result.outcome).toBe("reset");
    expect(await count("mission_drug_reports")).toBe(0);
    expect(await count("mission_drug_report_attempts")).toBe(0);
    // The seed writes none: a fresh demo has no link.
    expect(await count("missions")).toBeGreaterThan(0);
  });
});
