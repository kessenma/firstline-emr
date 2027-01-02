// What the database stores for an account's type, against a real Postgres (plan
// docs/features/specialties-and-demo-entry, phase G1): since the cutover the word for a clinician
// is `Clinician`, and the database refuses every other word from every writer. The unit half is
// accountWords.writers.test.ts.
//
// Runs only when ACCOUNT_WORDS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It enters the demo
// twice (two visitor accounts are made): a throwaway copy only, and one of its own (it ends the
// app's connection pool when it finishes). It sets DEMO_MODE for this process only.
//
// The words are written out here on purpose: this file holds the helper to them.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { CLINICIAN, STORED_ACCOUNT_TYPES, TRIAGE, isClinician, isTriage } from "@firstline/shared/user";
import { readDemoChoice } from "./demo/entryChoice";

const url = process.env.ACCOUNT_WORDS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("the stored account words, on a scratch database", () => {
  let pool: Pool;
  const demoModeBefore = process.env.DEMO_MODE;
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  beforeAll(() => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 2 });
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the enum holds the two words the code writes, in its order", async () => {
    const labels = await q<{ enumlabel: string }>(
      `select e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
        where t.typname = 'account_type' order by e.enumsortorder`,
    );
    expect(labels.map((l) => l.enumlabel)).toEqual(["Clinician", "Triage"]);
    expect(labels.map((l) => l.enumlabel)).toEqual([...STORED_ACCOUNT_TYPES]);
    expect([CLINICIAN, TRIAGE]).toEqual(["Clinician", "Triage"]);
  });

  test("the database refuses every other word, on insert and on update", async () => {
    const [{ id }] = await q<{ id: string }>("select id from users order by id limit 1");
    for (const word of ["Clinician", "doctor", "Evac", "Nurse", "Unknown", ""]) {
      await expect(pool.query("update users set account_type = $1 where id = $2", [word, id])).rejects.toThrow(
        /invalid input value for enum account_type/,
      );
      await expect(
        pool.query(
          `insert into users (email, first_name, last_name, account_type)
           values ($1, 'Made', 'Up', $2)`,
          [`word-${word || "empty"}@example.test`, word],
        ),
      ).rejects.toThrow(/invalid input value for enum account_type/);
    }
    await expect(pool.query("update users set account_type = null where id = $1", [id])).rejects.toThrow(
      /null value in column "account_type"/,
    );
    expect(await q("select 1 from users where email like 'word-%@example.test'")).toEqual([]);
  });

  test("every seeded account holds one of the two words, and the helpers read each as one kind", async () => {
    const words = await q<{ word: string; n: number }>(
      "select account_type::text as word, count(*)::int as n from users group by 1 order by 1",
    );
    expect(words.map((w) => w.word)).toEqual(["Clinician", "Triage"]);
    for (const { word, n } of words) {
      expect(n).toBeGreaterThan(0);
      expect(Number(isClinician(word)) + Number(isTriage(word))).toBe(1);
    }
  });

  test("the demo's entry stores `Clinician` for a clinician and `Triage` for triage", async () => {
    const { enterDemo } = await import("./demo/session");
    const stored = async (userId: string) =>
      (await q<{ word: string }>("select account_type::text as word from users where id = $1", [userId]))[0]?.word;
    const enter = async (fields: Parameters<typeof readDemoChoice>[0], key: string | null) => {
      const read = readDemoChoice(fields);
      if (!read.ok) throw new Error(read.error);
      const entry = await enterDemo(read.choice, "198.51.100.77", key);
      if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
      return entry;
    };
    const clinician = await enter({ role: "doctor", adminRights: false, specialty: "Spine" }, null);
    expect(await stored(clinician.user.id)).toBe("Clinician");
    expect(clinician.user.accountType).toBe("Clinician");
    const triage = await enter({ role: "triage", adminRights: false }, clinician.visitor);
    expect(await stored(triage.user.id)).toBe("Triage");
    // The role word alone, as released apps send it.
    const alone = await enter({ role: "doctor" }, null);
    expect(await stored(alone.user.id)).toBe("Clinician");
  });
});
