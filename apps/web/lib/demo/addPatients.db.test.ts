// apps/web/lib/demo/addPatients.db.test.ts
//
// "Add demo patients" against a real Postgres: the reset copies the pool in; a surgical visitor
// gets surgical cases and a telehealth visitor telehealth ones, as patients of their own space
// with the intake's fields, list rows and the status their set starts with; Arabic, English and
// the mix; no case twice until the pool is used up; none of the pool's labels on any patient;
// and the reset keeps the draws of spaces still in use and lets the others go.
//
// Runs only when DEMO_POOL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only, and one of
// its own (it ends the app's connection pool when it finishes). It sets DEMO_MODE for this
// process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import type { AddDemoPatientsAnswer, DemoPatientsState } from "@firstline/shared/demo";

const url = process.env.DEMO_POOL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("adding demo patients, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let add: typeof import("./addPatients");
  let poolMod: typeof import("./pool/pool");
  const demoModeBefore = process.env.DEMO_MODE;
  const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;
  let surgicalUser = "";
  let surgicalSpace = "";
  let teleUser = "";
  let teleSpace = "";

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) => (await q<T>(text, values))[0];
  const markWritten = () =>
    pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
  const enter = async (ip: string) => {
    const entry = await session.enterDemo("admin", ip, null);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    const space = (await one<{ s: string }>("select demo_space as s from users where id = $1", [entry.user.id])).s;
    return { user: entry.user.id, space };
  };
  const addAs = async (userId: string, body: unknown) =>
    add.addDemoPatients({ userId, body, deps: await add.defaultAddPatientsDeps() });
  const stateOf = async (userId: string) =>
    (await add.demoPatientsState({ userId, deps: await add.defaultAddPatientsDeps() })).body as DemoPatientsState;

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    process.env.DEMO_REVIEWER_PASSWORD = `pool-test-${Date.now()}`;
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    add = await import("./addPatients");
    poolMod = await import("./pool/pool");
    expect((await one<{ n: number }>("select count(*)::int as n from demo_state")).n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    await pool.query("delete from demo_patient_pool where true");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    const s = await enter("198.51.100.41");
    surgicalUser = s.user;
    surgicalSpace = s.space;
    const t = await enter("198.51.100.42");
    teleUser = t.user;
    teleSpace = t.space;
    const { writeVisitorSetup } = await import("./visitorSetup");
    expect((await writeVisitorSetup(teleUser, "telehealth")).ok).toBe(true);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    if (reviewerBefore === undefined) delete process.env.DEMO_REVIEWER_PASSWORD;
    else process.env.DEMO_REVIEWER_PASSWORD = reviewerBefore;
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the reset copied the whole pool in", async () => {
    expect(await q("select kind, count(*)::int as n from demo_patient_pool group by kind order by kind")).toEqual([
      { kind: "surgical", n: 100 },
      { kind: "telehealth", n: 100 },
    ]);
  });

  test("a surgical visitor: five surgical cases in English, as screened patients of their own space", async () => {
    expect(await stateOf(surgicalUser)).toEqual({ kind: "surgical", language: "en", remaining: 100, total: 100 });
    const out = await addAs(surgicalUser, { language: "en" });
    expect(out.status).toBe(200);
    const a = out.body as AddDemoPatientsAnswer;
    expect(a).toMatchObject({ ok: true, kind: "surgical", language: "en", remaining: 95, total: 100 });
    expect(a.patientIds).toHaveLength(5);
    const rows = await q<{ id: string; demo_space: string; status: string; gender: string | null; language: string; chat: string; complaint: string; key: string; draw_lang: string; pmhx: string | null }>(
      `select p.id, p.demo_space, p.status::text as status, p.gender::text as gender, p.language,
              p.telegram_chat_id as chat, p.chief_complaint as complaint, d.case_key as key,
              d.language as draw_lang, p.pmhx
         from patients p join demo_pool_draws d on d.patient_id = p.id
        where p.id = any($1::uuid[]) order by p.id`,
      [a.patientIds],
    );
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(r.demo_space).toBe(surgicalSpace);
      expect(r.key.startsWith("sx-")).toBe(true);
      expect(r.status).toBe("Pre-Op / Not Cleared");
      expect(r.gender === "Male" || r.gender === "Female").toBe(true);
      expect(r.language).toBe("English");
      expect(r.draw_lang).toBe("en");
      expect(r.chat.startsWith(add.SAMPLE_CHAT_PREFIX)).toBe(true);
      const c = poolMod.SURGICAL_POOL.patients.find((p) => p.id === r.key)!;
      expect(r.complaint).toBe(c.text.en.chiefComplaint);
      expect(r.pmhx ?? "").toBe(c.text.en.chronicDiseases.join("\n"));
    }
    // Their list rows came in as the patient's.
    const lists = await one<{ n: number }>("select count(*)::int as n from patient_list_items where patient_id = any($1::uuid[]) and source = 'patient'", [a.patientIds]);
    expect(lists.n).toBeGreaterThan(0);
  });

  test("a telehealth visitor: telehealth cases, status New, no gender (the intake doesn't ask it), mixed languages", async () => {
    const out = await addAs(teleUser, { language: "mix" });
    expect(out.status).toBe(200);
    const a = out.body as AddDemoPatientsAnswer;
    expect(a).toMatchObject({ kind: "telehealth", language: "mix", remaining: 95 });
    const rows = await q<{ status: string; gender: string | null; language: string; key: string; draw_lang: string; complaint: string; space: string }>(
      `select p.status::text as status, p.gender::text as gender, p.language, d.case_key as key, d.language as draw_lang,
              p.chief_complaint as complaint, p.demo_space as space
         from patients p join demo_pool_draws d on d.patient_id = p.id where p.id = any($1::uuid[])`,
      [a.patientIds],
    );
    expect(rows).toHaveLength(5);
    expect([...new Set(rows.map((r) => r.draw_lang))].sort()).toEqual(["ar", "en"]);
    for (const r of rows) {
      expect(r.space).toBe(teleSpace);
      expect(r.key.startsWith("th-")).toBe(true);
      expect(r.status).toBe("New");
      expect(r.gender).toBeNull();
      expect(r.language).toBe(r.draw_lang === "ar" ? "Arabic" : "English");
      const c = poolMod.TELEHEALTH_POOL.patients.find((p) => p.id === r.key)!;
      expect(r.complaint).toBe(c.text[r.draw_lang].chiefComplaint);
    }
    expect((await stateOf(teleUser)).language).toBe("mix");
  });

  test("no patient row carries a label", async () => {
    const reasons = [...poolMod.TELEHEALTH_POOL.patients, ...poolMod.SURGICAL_POOL.patients].map((p) => p.labels.rationale);
    const rows = await q<{ j: string }>("select to_jsonb(p)::text as j from patients p where telegram_chat_id like 'demo-sample-%'");
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const r of rows) for (const reason of reasons) expect(r.j.includes(reason)).toBe(false);
  });

  test("no case twice: the telehealth visitor's twenty taps take all hundred, then the pool is used up", async () => {
    for (let i = 1; i < 20; i++) {
      const out = await addAs(teleUser, {});
      expect(out.status).toBe(200);
    }
    const drawn = await one<{ n: number; d: number }>("select count(*)::int as n, count(distinct case_key)::int as d from demo_pool_draws where space = $1", [teleSpace]);
    expect(drawn).toEqual({ n: 100, d: 100 });
    const done = await addAs(teleUser, {});
    expect(done.status).toBe(409);
    expect(await stateOf(teleUser)).toMatchObject({ remaining: 0, total: 100 });
    // The other visitor's draws are their own.
    expect((await stateOf(surgicalUser)).remaining).toBe(95);
  });

  test("the reset keeps the draws of a space still in use, and lets a gone visitor's go", async () => {
    await pool.query("update demo_visitors set left_at = now(), key_hash = null where id = (select demo_visitor_id from users where id = $1)", [surgicalUser]);
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    expect((await one<{ n: number }>("select count(*)::int as n from demo_pool_draws where space = $1", [surgicalSpace])).n).toBe(0);
    expect((await one<{ n: number }>("select count(*)::int as n from demo_pool_draws where space = $1", [teleSpace])).n).toBe(100);
    expect((await one<{ n: number }>("select count(*)::int as n from demo_patient_pool")).n).toBe(200);
    // The kept visitor's patients are still there, so the draws still point at them.
    expect((await one<{ n: number }>("select count(*)::int as n from demo_pool_draws d join patients p on p.id = d.patient_id where d.space = $1", [teleSpace])).n).toBe(100);
  });
});
