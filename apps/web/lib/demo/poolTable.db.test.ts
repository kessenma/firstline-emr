// apps/web/lib/demo/poolTable.db.test.ts
//
// Copying the demo's patient pool into demo_patient_pool against a real Postgres: the first copy
// writes every case, a second writes nothing, a changed file version rewrites that kind only, and
// a case a file no longer has leaves the table.
//
// Runs only when DEMO_POOL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` (a seed is not needed). It writes demo_patient_pool
// of the database it is pointed at: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { sql } from "drizzle-orm";
import type { PoolFile } from "./pool/pool";

const url = process.env.DEMO_POOL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("the patient pool's table, on a scratch database", () => {
  let pool: Pool;
  let mod: typeof import("./poolTable");
  let db: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const counts = () =>
    q<{ kind: string; n: number; v: number }>(
      "select kind, count(*)::int as n, max(data_version)::int as v from demo_patient_pool group by kind order by kind",
    );

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    mod = await import("./poolTable");
    db = { execute: (query) => import("@/db").then((m) => m.db.execute(query)) };
    await pool.query("delete from demo_patient_pool where true");
  });

  afterAll(async () => {
    await pool.query("delete from demo_patient_pool where true");
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the first copy writes every case of both files; the next writes nothing", async () => {
    expect((await mod.syncDemoPatientPool(db)).sort()).toEqual(["surgical", "telehealth"]);
    const t = mod.POOL_FILES.telehealth;
    const s = mod.POOL_FILES.surgical;
    expect(await counts()).toEqual([
      { kind: "surgical", n: s.patients.length, v: s.version },
      { kind: "telehealth", n: t.patients.length, v: t.version },
    ]);
    const before = await q<{ x: string }>("select string_agg(xmin::text, ',' order by case_key) as x from demo_patient_pool");
    expect(await mod.syncDemoPatientPool(db)).toEqual([]);
    const after = await q<{ x: string }>("select string_agg(xmin::text, ',' order by case_key) as x from demo_patient_pool");
    expect(after).toEqual(before);
  });

  test("each language's text and the labels land as stored in the file", async () => {
    const first = mod.POOL_FILES.telehealth.patients[0];
    const [row] = await q<{ text: Record<string, { chiefComplaint: string }>; labels: { expectedSpecialty: string }; facts: Record<string, unknown> }>(
      "select text, labels, facts from demo_patient_pool where case_key = $1",
      [first.id],
    );
    expect(row.text.ar.chiefComplaint).toBe(first.text.ar.chiefComplaint);
    expect(row.text.en.chiefComplaint).toBe(first.text.en.chiefComplaint);
    expect(row.labels.expectedSpecialty).toBe(first.labels.expectedSpecialty);
    expect(row.facts.age).toBe(first.age);
    expect("labels" in row.facts).toBe(false);
  });

  test("a new version of one file rewrites that kind only, and a case it dropped leaves", async () => {
    const t = mod.POOL_FILES.telehealth;
    const changed: PoolFile = {
      ...t,
      version: t.version + 1,
      patients: t.patients.slice(1).map((p, i) =>
        i === 0 ? { ...p, text: { ...p.text, en: { ...p.text.en, chiefComplaint: "Changed for the test" } } } : p,
      ),
    };
    const surgicalBefore = await q("select case_key, xmin::text from demo_patient_pool where kind = 'surgical' order by case_key");
    expect(await mod.syncDemoPatientPool(db, { telehealth: changed, surgical: mod.POOL_FILES.surgical })).toEqual(["telehealth"]);
    expect(await q("select case_key, xmin::text from demo_patient_pool where kind = 'surgical' order by case_key")).toEqual(surgicalBefore);
    const tele = await q<{ n: number; v: number }>("select count(*)::int as n, min(data_version)::int as v from demo_patient_pool where kind = 'telehealth'");
    expect(tele).toEqual([{ n: t.patients.length - 1, v: t.version + 1 }]);
    expect(await q("select 1 from demo_patient_pool where case_key = $1", [t.patients[0].id])).toEqual([]);
    const [edited] = await q<{ c: string }>("select text->'en'->>'chiefComplaint' as c from demo_patient_pool where case_key = $1", [t.patients[1].id]);
    expect(edited.c).toBe("Changed for the test");
    // And back to the shipped file.
    expect(await mod.syncDemoPatientPool(db)).toEqual(["telehealth"]);
    expect((await counts()).find((c) => c.kind === "telehealth")).toEqual({ kind: "telehealth", n: t.patients.length, v: t.version });
  });
});
