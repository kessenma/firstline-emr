// A demo reset and the specialty tables, against a real Postgres: the catalogue is kept, what
// people and patients hold is emptied and made again, and a visitor's own account that the
// reset keeps still holds its specialties afterwards.
//
// Runs only when SPECIALTIES_RESET_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only. It sets
// DEMO_MODE for this process only. It has a variable of its own, not the other reset test's:
// both end the app's connection pool when they finish, so they cannot share a process.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { KEEP_TABLES, WIPE_TABLES } from "./resetPlan";
import { seedId } from "./seed";

const url = process.env.SPECIALTIES_RESET_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe("the demo reset's lists and the specialty tables", () => {
  test("the catalogue is kept; what people and patients hold is emptied", () => {
    for (const t of ["specialty_fields", "specialties"]) {
      expect(KEEP_TABLES as readonly string[]).toContain(t);
      expect(WIPE_TABLES as readonly string[]).not.toContain(t);
    }
    for (const t of ["user_specialties", "patient_specialties"]) {
      expect(WIPE_TABLES as readonly string[]).toContain(t);
      expect(KEEP_TABLES as readonly string[]).not.toContain(t);
    }
  });
});

describe.skipIf(!url)("a demo reset and the specialty tables, on a scratch database", () => {
  let pool: Pool;
  let reset: typeof import("./reset");
  let session: typeof import("./session");
  const demoModeBefore = process.env.DEMO_MODE;

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const outOfStep = () => q("select kind, id from specialties_in_step()");
  const count = async (table: string) => Number((await q<{ n: number }>(`select count(*)::int as n from "${table}"`))[0].n);
  const heldBy = async (userId: string) =>
    (
      await q<{ name: string }>(
        `select s.name from user_specialties us join specialties s on s.id = us.specialty_id
          where us.user_id = $1 order by us.position`,
        [userId],
      )
    ).map((r) => r.name);
  const markWritten = () =>
    pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
  const catalogue = () => q("select id, key, name from specialties order by key");

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    reset = await import("./reset");
    session = await import("./session");
    expect(await count("demo_state")).toBe(1);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the seed leaves the two in step", async () => {
    expect(await outOfStep()).toEqual([]);
    expect(await count("user_specialties")).toBeGreaterThan(0);
    expect(await count("patient_specialties")).toBeGreaterThan(0);
  });

  test("a visitor's own account holds what the account it copies holds", async () => {
    const entry = await session.enterDemo("doctor", "198.51.100.7", null);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    const sara = seedId("users", "sara");
    expect(entry.user.id).not.toBe(sara);
    expect(await heldBy(entry.user.id)).toEqual(await heldBy(sara));
    expect((await heldBy(entry.user.id)).length).toBeGreaterThan(0);
    expect(await outOfStep()).toEqual([]);
  });

  test("a reset keeps the catalogue, keeps the visitor's specialties, and ends in step", async () => {
    const [{ id: visitorAccount }] = await q<{ id: string }>(
      "select id from users where demo_visitor_id is not null order by created_at desc limit 1",
    );
    const heldBefore = await heldBy(visitorAccount);
    const catalogueBefore = await catalogue();
    const [{ names: namesBefore }] = await q<{ names: string[] }>(
      "select doctor_specialty as names from users where id = $1",
      [visitorAccount],
    );
    // What a visitor might leave behind: a patient with specialties of their own.
    await pool.query(
      "insert into patients (first_name, last_name, specialties) values ('Made', 'Up', array['Spine', 'Orthopedic Trauma'])",
    );
    await markWritten();

    const result = await reset.resetDemo();
    expect(result.outcome).toBe("reset");

    expect(await catalogue()).toEqual(catalogueBefore);
    const [{ names: namesAfter }] = await q<{ names: string[] }>(
      "select doctor_specialty as names from users where id = $1",
      [visitorAccount],
    );
    expect(namesAfter).toEqual(namesBefore);
    expect(await heldBy(visitorAccount)).toEqual(heldBefore);
    expect(await count("user_specialties")).toBeGreaterThan(heldBefore.length);
    expect(await outOfStep()).toEqual([]);
    // Every holding belongs to somebody who is there.
    expect(
      await q(
        `select 1 from user_specialties us where not exists (select 1 from users u where u.id = us.user_id)
         union all
         select 1 from patient_specialties ps where not exists (select 1 from patients p where p.id = ps.patient_id)`,
      ),
    ).toEqual([]);
  });

  test("the reset leaves no pause behind on its connection", async () => {
    await markWritten();
    await reset.resetDemo();
    const { getPool } = await import("@/db/connection");
    const client = await getPool().connect();
    try {
      const { rows } = await client.query("select current_setting('firstline.specialty_mirror', true) as g");
      expect(rows[0].g ?? "").toBe("");
    } finally {
      client.release();
    }
    // And the next write is answered.
    const sara = seedId("users", "sara");
    await pool.query("update users set doctor_specialty = array['Spine'] where id = $1", [sara]);
    expect(await heldBy(sara)).toEqual(["Spine"]);
    expect(await outOfStep()).toEqual([]);
  });
});
