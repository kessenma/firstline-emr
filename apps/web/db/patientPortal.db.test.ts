// apps/web/db/patientPortal.db.test.ts
//
// The chart change record's append-only trigger (db/migrations/patient_portal.sql) against a
// real Postgres: an UPDATE that changes anything is refused; writing the same values again
// passes (a restore of rows already here); deleting the account clears actor_user_id through
// its foreign key and keeps the name; the patient cascade and plain deletes still work.
//
// Runs only when PORTAL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. Every test runs in a
// transaction that is rolled back.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool, type PoolClient } from "pg";

const url = process.env.PORTAL_TEST_DATABASE_URL;

describe.skipIf(!url)("chart_changes is append-only", () => {
  let pool: Pool;

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
  });
  afterAll(async () => {
    await pool.end();
  });

  /** Runs `work` in a transaction that is always rolled back. */
  async function inRollback(work: (c: PoolClient) => Promise<void>): Promise<void> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await work(c);
    } finally {
      await c.query("rollback");
      c.release();
    }
  }

  async function oneChange(c: PoolClient): Promise<{ id: string; patientId: string; userId: string }> {
    const { rows: [p] } = await c.query(`select id from patients order by id limit 1`);
    const { rows: [u] } = await c.query(`select id from users order by id limit 1`);
    const { rows: [row] } = await c.query(
      `insert into chart_changes (patient_id, actor, actor_user_id, actor_name, via, target, action, changes)
       values ($1, 'staff', $2, 'Test Person', 'web', 'patient', 'update',
               '[{"field":"phone","before":"1","after":"2"}]'::jsonb)
       returning id`,
      [p.id, u.id],
    );
    return { id: row.id, patientId: p.id, userId: u.id };
  }

  /** The error an UPDATE meets, or null when it passes (inside a savepoint). */
  async function updateError(c: PoolClient, sql: string, values: unknown[]): Promise<string | null> {
    await c.query("savepoint s");
    try {
      await c.query(sql, values);
      await c.query("release savepoint s");
      return null;
    } catch (error) {
      await c.query("rollback to savepoint s");
      return String((error as Error).message);
    }
  }

  test("an UPDATE that changes a value is refused", async () => {
    await inRollback(async (c) => {
      const { id } = await oneChange(c);
      for (const [column, value] of [
        ["actor_name", "Someone else"],
        ["action", "remove"],
        ["changes", "[]"],
        ["occurred_at", "2020-01-01T00:00:00Z"],
        ["actor_user_id", "00000000-0000-4000-8000-000000000000"],
      ] as const) {
        const error = await updateError(c, `update chart_changes set ${column} = $2 where id = $1`, [id, value]);
        expect(error, column).toContain("chart_changes is append-only (UPDATE)");
      }
    });
  });

  test("writing the same values again passes (a restore of rows already here)", async () => {
    await inRollback(async (c) => {
      const { id } = await oneChange(c);
      const before = (await c.query(`select to_jsonb(t) as r from chart_changes t where id = $1`, [id])).rows[0].r;
      const error = await updateError(
        c,
        `insert into chart_changes (id, patient_id, occurred_at, actor, actor_name, via, target, action, changes)
         select id, patient_id, occurred_at, actor, actor_name, via, target, action, changes
           from chart_changes where id = $1
         on conflict (id) do update set actor_name = excluded.actor_name, changes = excluded.changes`,
        [id],
      );
      expect(error).toBeNull();
      const after = (await c.query(`select to_jsonb(t) as r from chart_changes t where id = $1`, [id])).rows[0].r;
      expect(after).toEqual(before);
    });
  });

  test("deleting the account clears actor_user_id and keeps the name", async () => {
    await inRollback(async (c) => {
      const { rows: [u] } = await c.query(
        `insert into users (email, first_name, last_name, account_type)
         select 'portal-trigger-test@example.invalid', 'Test', 'Person', account_type from users limit 1
         returning id`,
      );
      const { id } = await oneChange(c);
      // Point a row at the new account the only way the trigger allows: a new row.
      const { rows: [row0] } = await c.query(
        `insert into chart_changes (patient_id, actor, actor_user_id, actor_name, via, target, action)
         select patient_id, actor, $2, actor_name, via, target, action from chart_changes where id = $1
         returning id`,
        [id, u.id],
      );
      await c.query(`delete from users where id = $1`, [u.id]);
      const { rows: [row] } = await c.query(
        `select actor_user_id, actor_name from chart_changes where id = $1`,
        [row0.id],
      );
      expect(row).toEqual({ actor_user_id: null, actor_name: "Test Person" });
    });
  });

  test("a delete and the patient cascade still work", async () => {
    await inRollback(async (c) => {
      const first = await oneChange(c);
      await c.query(`delete from chart_changes where id = $1`, [first.id]);
      expect((await c.query(`select count(*)::int as n from chart_changes where id = $1`, [first.id])).rows[0].n).toBe(0);

      const second = await oneChange(c);
      await c.query(`savepoint p`);
      try {
        await c.query(`delete from patients where id = $1`, [second.patientId]);
        expect(
          (await c.query(`select count(*)::int as n from chart_changes where patient_id = $1`, [second.patientId]))
            .rows[0].n,
        ).toBe(0);
      } catch (error) {
        await c.query(`rollback to savepoint p`);
        throw error;
      }
    });
  });

  test("the trigger is installed on the table, for UPDATE only", async () => {
    const { rows } = await pool.query(
      `select tgname, pg_get_triggerdef(oid) as def from pg_trigger
        where tgrelid = 'chart_changes'::regclass and not tgisinternal`,
    );
    expect(rows.map((r) => r.tgname)).toEqual(["chart_changes_append_only"]);
    expect(rows[0].def).toContain("BEFORE UPDATE ON public.chart_changes");
    expect(rows[0].def).not.toContain("DELETE");
  });
});
