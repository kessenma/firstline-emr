// apps/web/db/careTeamOnce.db.test.ts
//
// One active place per person on a patient's care team, held by the database
// (docs/testing/sync-rig.md, F4): the unique index pct_patient_user_active_idx and the
// migration that adds it (db/migrations/NNNN_care_team_once.sql), which first merges rows
// already doubled.
//
// What the merge does with a person who has more than one active row on one patient's team:
// - the earliest row stays (created_at, then assigned_at, then id); its id, assigned_by,
//   assigned_at and created_at are kept;
// - its role and is_lead are kept too, unless it is not a lead row and a later doubled row is:
//   then it takes the earliest such lead row's role and is_lead, which the person already held;
// - every later active row is marked removed (removed_at and updated_at set), not deleted;
// - rows already removed and people with one active row are not written at all.
// So nobody gains a place or a lead they did not hold, and who can open which chart stays.
//
// Runs only when CARE_TEAM_INDEX_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. Every test runs in a
// transaction that is rolled back; the people are made up.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool, type PoolClient } from "pg";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.CARE_TEAM_INDEX_TEST_DATABASE_URL;
const MIGRATIONS = join(import.meta.dir, "migrations");

/** The migration's statements, as drizzle runs them. */
function migrationStatements(): string[] {
  const file = readdirSync(MIGRATIONS).find((f) => /^\d{4}_care_team_once\.sql$/.test(f));
  if (!file) throw new Error("no NNNN_care_team_once.sql in db/migrations");
  return readFileSync(join(MIGRATIONS, file), "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => s.replace(/^--.*$/gm, "").trim().length > 0);
}

type Row = {
  id: string;
  user_id: string;
  role: string;
  is_lead: boolean;
  assigned_at: string;
  assigned_by: string | null;
  removed_at: string | null;
  created_at: string;
  updated_at: string;
  xmin: string;
};

describe.skipIf(!url)("one active place per person on a care team, in the database", () => {
  let pool: Pool;

  beforeAll(() => {
    pool = new Pool({ connectionString: url });
  });
  afterAll(async () => {
    await pool.end();
  });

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

  async function errorOf(c: PoolClient, text: string, values: unknown[]): Promise<string | null> {
    await c.query("savepoint s");
    try {
      await c.query(text, values);
      await c.query("release savepoint s");
      return null;
    } catch (error) {
      await c.query("rollback to savepoint s");
      return String((error as Error).message);
    }
  }

  async function aPatient(c: PoolClient): Promise<string> {
    const { rows: [p] } = await c.query(`select id from patients order by created_at limit 1`);
    return p.id;
  }

  /** A made-up doctor: doctors open charts through rows of patient_access, triage sees all. */
  async function aPerson(c: PoolClient): Promise<string> {
    const id = randomUUID();
    await c.query(
      `insert into users (id, email, first_name, last_name, account_type, authorized)
       values ($1, $2, 'Test', 'Person', $3, true)`,
      [id, `once-${id.slice(0, 8)}@example.test`, CLINICIAN],
    );
    return id;
  }

  /** A care-team row; `minute` orders created_at and assigned_at. */
  async function place(
    c: PoolClient,
    patientId: string,
    userId: string,
    o: { role: string; lead?: boolean; minute: number; by?: string | null; removed?: boolean },
  ): Promise<string> {
    const at = new Date(Date.UTC(2026, 0, 1, 8, o.minute)).toISOString();
    const { rows: [r] } = await c.query(
      `insert into patient_care_team
         (patient_id, user_id, role, is_lead, assigned_at, assigned_by, removed_at, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $5, $5) returning id`,
      [patientId, userId, o.role, o.lead ?? false, at, o.by ?? null, o.removed ? at : null],
    );
    return r.id;
  }

  async function rowsOf(c: PoolClient, patientId: string, userId: string): Promise<Row[]> {
    const { rows } = await c.query(
      `select id, user_id, role, is_lead, assigned_at::text, assigned_by, removed_at::text,
              created_at::text, updated_at::text, xmin::text
       from patient_care_team where patient_id = $1 and user_id = $2 order by created_at, id`,
      [patientId, userId],
    );
    return rows;
  }

  async function accessOf(c: PoolClient, patientId: string, userIds: string[]): Promise<string[]> {
    const { rows } = await c.query(
      `select user_id || ' ' || reason as a from patient_access
       where patient_id = $1 and user_id = any($2::uuid[]) order by 1`,
      [patientId, userIds],
    );
    return rows.map((r) => r.a);
  }

  test("a second active row for one person on one patient's team is refused", async () => {
    await inRollback(async (c) => {
      const patientId = await aPatient(c);
      const person = await aPerson(c);
      await place(c, patientId, person, { role: "triage", minute: 1 });
      const error = await errorOf(
        c,
        `insert into patient_care_team (patient_id, user_id, role) values ($1, $2, 'consulting')`,
        [patientId, person],
      );
      expect(error).toContain("pct_patient_user_active_idx");
    });
  });

  test("rows already removed sit beside the active row", async () => {
    await inRollback(async (c) => {
      const patientId = await aPatient(c);
      const person = await aPerson(c);
      await place(c, patientId, person, { role: "triage", minute: 1, removed: true });
      await place(c, patientId, person, { role: "triage", minute: 2, removed: true });
      expect(
        await errorOf(
          c,
          `insert into patient_care_team (patient_id, user_id, role) values ($1, $2, 'triage')`,
          [patientId, person],
        ),
      ).toBeNull();
    });
  });

  test("the migration merges doubled rows into the earliest and widens nobody's access", async () => {
    await inRollback(async (c) => {
      // A server from before the index: doubled rows are possible there.
      await c.query(`drop index if exists pct_patient_user_active_idx`);
      const patientId = await aPatient(c);
      const by1 = await aPerson(c);
      const by2 = await aPerson(c);

      // Three active rows, none a lead.
      const plain = await aPerson(c);
      const plainFirst = await place(c, patientId, plain, { role: "triage", minute: 1, by: by1 });
      await place(c, patientId, plain, { role: "consulting", minute: 2, by: by2 });
      await place(c, patientId, plain, { role: "consulting", minute: 3, by: null });

      // The earliest is not a lead, a later one is.
      const laterLead = await aPerson(c);
      const laterLeadFirst = await place(c, patientId, laterLead, { role: "consulting", minute: 4, by: by1 });
      await place(c, patientId, laterLead, { role: "surgeon", lead: true, minute: 5, by: by2 });
      await place(c, patientId, laterLead, { role: "assistant", minute: 6, by: by2 });

      // The earliest is the lead.
      const firstLead = await aPerson(c);
      const firstLeadFirst = await place(c, patientId, firstLead, { role: "surgeon", lead: true, minute: 7, by: by1 });
      await place(c, patientId, firstLead, { role: "consulting", minute: 8, by: by2 });

      // One active row and one removed: not doubled.
      const single = await aPerson(c);
      await place(c, patientId, single, { role: "triage", minute: 9, removed: true });
      await place(c, patientId, single, { role: "consulting", minute: 10 });

      // Only removed rows: stays off the team.
      const gone = await aPerson(c);
      await place(c, patientId, gone, { role: "triage", minute: 11, removed: true });
      await place(c, patientId, gone, { role: "triage", minute: 12, removed: true });

      const people = [plain, laterLead, firstLead, single, gone];
      const before = new Map<string, Row[]>();
      for (const p of people) before.set(p, await rowsOf(c, patientId, p));
      const accessBefore = await accessOf(c, patientId, people);
      // The four people with an active row can open the chart through the team.
      expect(accessBefore.filter((a) => a.endsWith(" care_team")).length).toBe(4);

      for (const statement of migrationStatements()) await c.query(statement);

      const active = async (p: string) => (await rowsOf(c, patientId, p)).filter((r) => r.removed_at === null);
      const same = (a: Row, b: Row, keys: (keyof Row)[]) => keys.forEach((k) => expect(a[k]).toEqual(b[k]));
      const kept: (keyof Row)[] = ["id", "assigned_by", "assigned_at", "created_at"];

      // Earliest kept as it was.
      const [p1] = await active(plain);
      expect((await active(plain)).length).toBe(1);
      expect(p1.id).toBe(plainFirst);
      same(p1, before.get(plain)![0], [...kept, "role", "is_lead", "updated_at", "xmin"]);

      // Earliest kept, with the lead the person already held.
      const l1 = await active(laterLead);
      expect(l1.length).toBe(1);
      expect(l1[0].id).toBe(laterLeadFirst);
      same(l1[0], before.get(laterLead)![0], kept);
      expect([l1[0].role, l1[0].is_lead]).toEqual(["surgeon", true]);

      const f1 = await active(firstLead);
      expect(f1.length).toBe(1);
      expect(f1[0].id).toBe(firstLeadFirst);
      same(f1[0], before.get(firstLead)![0], [...kept, "role", "is_lead", "updated_at", "xmin"]);

      // Later rows are marked removed, not deleted; their other columns stay.
      for (const p of [plain, laterLead, firstLead]) {
        const after = await rowsOf(c, patientId, p);
        expect(after.length).toBe(before.get(p)!.length);
        for (const r of after.slice(1)) {
          expect(r.removed_at).not.toBeNull();
          const was = before.get(p)!.find((b) => b.id === r.id)!;
          same(r, was, ["role", "is_lead", "assigned_by", "assigned_at", "created_at"]);
        }
      }

      // Nobody else is written.
      for (const p of [single, gone]) expect(await rowsOf(c, patientId, p)).toEqual(before.get(p)!);

      // Who can open the chart, and why: the same.
      expect(await accessOf(c, patientId, people)).toEqual(accessBefore);

      // The index is there afterwards and holds.
      expect(
        await errorOf(
          c,
          `insert into patient_care_team (patient_id, user_id, role) values ($1, $2, 'triage')`,
          [patientId, plain],
        ),
      ).toContain("pct_patient_user_active_idx");

      // A second run finds nothing to do and writes nothing.
      const snapshot = async () => {
        const all: Row[] = [];
        for (const p of people) all.push(...(await rowsOf(c, patientId, p)));
        return all;
      };
      const once = await snapshot();
      for (const statement of migrationStatements()) await c.query(statement);
      expect(await snapshot()).toEqual(once);
    });
  });

  test("on a server that already has the index (made by migration 0020) the migration changes nothing", async () => {
    await inRollback(async (c) => {
      await c.query(`drop index if exists pct_patient_user_active_idx`);
      await c.query(
        `create unique index pct_patient_user_active_idx on patient_care_team (patient_id, user_id)
         where removed_at is null`,
      );
      const count = async () =>
        (await c.query(`select count(*)::int as n, count(*) filter (where removed_at is null)::int as a
                        from patient_care_team`)).rows[0];
      const was = await count();
      for (const statement of migrationStatements()) await c.query(statement);
      expect(await count()).toEqual(was);
      const { rows } = await c.query(
        `select count(*)::int as n from pg_indexes where indexname = 'pct_patient_user_active_idx'`,
      );
      expect(rows[0].n).toBe(1);
    });
  });
});
