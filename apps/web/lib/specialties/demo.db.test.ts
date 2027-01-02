// The specialty tables on a demo server, against a real Postgres: a visitor's own accounts and
// own copy of the patients get their rows in the visitor's space; starting fresh and the reset
// leave no row without its person or patient and none in a wrong space; the reset keeps the
// catalogue and forgets what the database made for a visitor's made-up name.
//
// Runs only when SPECIALTIES_DEMO_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only, and one
// of its own (it ends the app's connection pool when it finishes). It sets DEMO_MODE for this
// process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { KEEP_TABLES, WIPE_TABLES } from "@/lib/demo/resetPlan";
import { seedId } from "@/lib/demo/seed";
import { SPACE_TABLES } from "@/lib/demo/spaces";
import { hashVisitorKey } from "@/lib/demo/visitorRules";
import { BUILTIN_SPECIALTY_FIELDS, builtinFieldId, unsortedSpecialtyId } from "./builtin";

const url = process.env.SPECIALTIES_DEMO_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe("the demo's lists and the specialty tables", () => {
  test("the reset keeps the catalogue and empties what people and patients hold", () => {
    for (const t of ["specialty_fields", "specialties"]) {
      expect(KEEP_TABLES as readonly string[]).toContain(t);
      expect(WIPE_TABLES as readonly string[]).not.toContain(t);
    }
    for (const t of ["user_specialties", "patient_specialties"]) {
      expect(WIPE_TABLES as readonly string[]).toContain(t);
      expect(KEEP_TABLES as readonly string[]).not.toContain(t);
    }
  });

  test("a visitor's copy copies what the seeded patients hold, right after the patients", () => {
    // Since the cutover a patient's row carries no list, so the rows are copied with the
    // space's other tables (their ids mapped like every row's). What the visitor's own
    // account holds is written with the account (lib/demo/visitors.ts), not here.
    const tables = SPACE_TABLES as readonly string[];
    expect(tables.indexOf("patient_specialties")).toBe(tables.indexOf("patients") + 1);
    expect(tables).not.toContain("user_specialties");
  });
});

describe.skipIf(!url)("the specialty tables on a demo, on a scratch database", () => {
  let pool: Pool;
  let reset: typeof import("@/lib/demo/reset");
  let session: typeof import("@/lib/demo/session");
  let visitors: typeof import("@/lib/demo/visitors");
  let entry: typeof import("@/lib/demo/entryChoice");
  const demoModeBefore = process.env.DEMO_MODE;

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const outOfStep = () => q("select kind, id from specialties_in_step()");
  const count = async (text: string, values: unknown[] = []) =>
    Number((await q<{ n: number }>(`select count(*)::int as n from ${text}`, values))[0].n);
  const heldBy = async (userId: string) =>
    (
      await q<{ name: string }>(
        `select s.name from user_specialties us join specialties s on s.id = us.specialty_id
          where us.user_id = $1 order by us.position`,
        [userId],
      )
    ).map((r) => r.name);
  const spaceOf = async (userId: string) =>
    (await q<{ demo_space: string | null }>("select demo_space from users where id = $1", [userId]))[0]?.demo_space ?? null;
  const markWritten = () =>
    pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );

  /**
   * Rows that should not be: a row whose person or patient is gone, a row in another space
   * than its person or patient, a person or patient whose rows are not what their array says,
   * a chart held or missing against the chart rule.
   */
  const unsound = async () => ({
    withoutPerson: await count("user_specialties us where not exists (select 1 from users u where u.id = us.user_id)"),
    withoutPatient: await count(
      "patient_specialties ps where not exists (select 1 from patients p where p.id = ps.patient_id)",
    ),
    personInWrongSpace: await count(
      "user_specialties us join users u on u.id = us.user_id where us.demo_space is distinct from u.demo_space",
    ),
    patientInWrongSpace: await count(
      "patient_specialties ps join patients p on p.id = ps.patient_id where ps.demo_space is distinct from p.demo_space",
    ),
    outOfStep: (await outOfStep()).length,
    // The chart rule reads the rows: which charts each account holds is what it asks for now.
    chartsOff:
      (await count(
        `(select w_user, w_patient, w_reason from chart_access_wanted(null, null)
          except select user_id, patient_id, reason from patient_access) a`,
      )) +
      (await count(
        `(select user_id, patient_id, reason from patient_access
          except select w_user, w_patient, w_reason from chart_access_wanted(null, null)) b`,
      )),
  });
  const SOUND = {
    withoutPerson: 0,
    withoutPatient: 0,
    personInWrongSpace: 0,
    patientInWrongSpace: 0,
    outOfStep: 0,
    chartsOff: 0,
  };

  async function enter(fields: Record<string, unknown>, key: string | null, address: string) {
    const read = entry.readDemoChoice(fields);
    if (!read.ok) throw new Error(read.error);
    const result = await session.enterDemo(read.choice, address, key);
    if (!result.ok) throw new Error(`${result.status} ${result.error}`);
    return result;
  }

  let keyA = "";
  let keyB = "";
  let clinicianA = "";
  let triageA = "";
  let clinicianB = "";
  let spaceA = "";
  let spaceB = "";
  let freshA = "";
  let freshSpaceA = "";

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    pool = new Pool({ connectionString: url, max: 3 });
    reset = await import("@/lib/demo/reset");
    session = await import("@/lib/demo/session");
    visitors = await import("@/lib/demo/visitors");
    entry = await import("@/lib/demo/entryChoice");
    expect(await count("demo_state")).toBe(1);
  });

  afterAll(async () => {
    if (demoModeBefore === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = demoModeBefore;
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the seed leaves the two in step, every row in no space, and no `unsorted` specialty", async () => {
    expect(await unsound()).toEqual(SOUND);
    expect(await count("user_specialties")).toBeGreaterThan(0);
    expect(await count("patient_specialties")).toBeGreaterThan(0);
    expect(await count("specialties where field_id = $1", [builtinFieldId("unsorted")])).toBe(0);
    const sara = seedId("users", "sara");
    expect((await heldBy(sara)).length).toBeGreaterThan(0);
    expect(await count("user_specialties where user_id = $1 and demo_space is not null", [sara])).toBe(0);
  });

  test("a visitor's accounts hold their specialties in the visitor's space", async () => {
    const first = await enter({ role: "doctor", adminRights: false, specialty: "Spine" }, null, "198.51.100.21");
    keyA = first.visitor;
    clinicianA = first.user.id;
    triageA = (await enter({ role: "triage", adminRights: true }, keyA, "198.51.100.21")).user.id;
    spaceA = (await spaceOf(clinicianA))!;
    expect(spaceA).toBeTruthy();
    expect(await spaceOf(triageA)).toBe(spaceA);

    expect(await heldBy(clinicianA)).toEqual(["Spine"]);
    expect(await q("select distinct demo_space from user_specialties where user_id = $1", [clinicianA])).toEqual([
      { demo_space: spaceA },
    ]);
    // Triage holds no specialty: no row.
    expect(await count("user_specialties where user_id = $1", [triageA])).toBe(0);
    expect(await unsound()).toEqual(SOUND);
  });

  test("the visitor's copy of the patients has its rows, in the visitor's space, like the patients it copies", async () => {
    const copies = await count("patients where demo_space = $1", [spaceA]);
    expect(copies).toBeGreaterThan(5);
    // Every row of a copied patient carries the visitor's space, and nobody else's row does.
    expect(
      await count("patient_specialties ps join patients p on p.id = ps.patient_id where p.demo_space = $1", [spaceA]),
    ).toBe(await count("patient_specialties where demo_space = $1", [spaceA]));
    // The copy holds what the seeded patients hold: the same specialties as often.
    const perSpecialty = (where: string, values: unknown[] = []) =>
      q(
        `select s.name, count(*)::int as n from patient_specialties ps
           join specialties s on s.id = ps.specialty_id
           join patients p on p.id = ps.patient_id
          where ${where} group by 1 order by 1`,
        values,
      );
    const template = await perSpecialty(
      "p.demo_space is null and p.created_at <= (select last_reset_at from demo_state where id = 1)",
    );
    expect(await perSpecialty("p.demo_space = $1", [spaceA])).toEqual(template);
    expect(template.length).toBeGreaterThan(2);
    expect(await unsound()).toEqual(SOUND);
  });

  test("a second visitor gets rows of their own; a made-up name in one space is one `unsorted` specialty for all", async () => {
    const second = await enter({ role: "doctor", adminRights: false, specialty: "Foot & Ankle" }, null, "198.51.100.22");
    keyB = second.visitor;
    clinicianB = second.user.id;
    spaceB = (await spaceOf(clinicianB))!;
    expect(spaceB).not.toBe(spaceA);
    expect(await heldBy(clinicianB)).toEqual(["Foot & Ankle"]);
    expect(await count("patient_specialties where demo_space = $1", [spaceB])).toBe(
      await count("patient_specialties where demo_space = $1", [spaceA]),
    );

    // What a visitor can leave: a name that matches nothing on one of their patients, and the
    // same on a seeded patient.
    await pool.query(
      `update patients set specialties = array_append(specialties, 'Made up by a visitor')
        where id = (select id from patients where demo_space = $1 order by id limit 1)`,
      [spaceB],
    );
    await pool.query(
      `update patients set specialties = array_append(specialties, 'Made up on the clinic')
        where id = (select id from patients where demo_space is null order by id limit 1)`,
    );
    expect(await count("specialties where field_id = $1", [builtinFieldId("unsorted")])).toBe(2);
    expect(await count("patient_specialties where specialty_id = $1 and demo_space = $2", [
      unsortedSpecialtyId("Made up by a visitor"),
      spaceB,
    ])).toBe(1);
    expect(await unsound()).toEqual(SOUND);
  });

  test("starting fresh: the next entry gets a space and rows of its own; what was let go waits for the cleanup", async () => {
    const letGo = await count("patient_specialties where demo_space = $1", [spaceA]);
    expect(letGo).toBeGreaterThan(0);
    expect(await visitors.forgetVisitor(hashVisitorKey(keyA), new Date())).toBe(2);
    const fresh = await enter({ role: "doctor", adminRights: false, specialty: "Orthopedic Trauma" }, keyA, "198.51.100.21");
    freshA = fresh.user.id;
    freshSpaceA = (await spaceOf(freshA))!;
    expect(freshSpaceA).not.toBe(spaceA);
    expect(await heldBy(freshA)).toEqual(["Orthopedic Trauma"]);
    expect(await q("select distinct demo_space from user_specialties where user_id = $1", [freshA])).toEqual([
      { demo_space: freshSpaceA },
    ]);
    // The new copy is taken from the seeded patients as they are now, the made-up name on one
    // of them included.
    expect(await count("patient_specialties where demo_space = $1", [freshSpaceA])).toBe(letGo + 1);
    // The accounts and patients let go are still there until the cleanup, and so are their rows.
    expect(await count("patient_specialties where demo_space = $1", [spaceA])).toBe(letGo);
    expect(await heldBy(clinicianA)).toEqual(["Spine"]);
    expect(await unsound()).toEqual(SOUND);
  });

  test("a reset takes what was let go, keeps the catalogue and the visitors still in use, and ends sound", async () => {
    const builtins = () => q("select id, key, name from specialties where key not like 'unsorted:%' order by key");
    const builtinsBefore = await builtins();
    const rowsOfSpace = (space: string) =>
      q(
        "select id, patient_id, specialty_id, position, demo_space from patient_specialties where demo_space = $1 order by patient_id, position",
        [space],
      );
    const heldB = await rowsOfSpace(spaceB);
    const heldFreshA = await rowsOfSpace(freshSpaceA);
    const seededBefore = await count("patient_specialties where demo_space is null");
    await markWritten();

    const result = await reset.resetDemo();
    expect(result.outcome).toBe("reset");

    expect(await builtins()).toEqual(builtinsBefore);
    // What was let go went with its accounts and patients.
    expect(await count("users where id = any($1::uuid[])", [[clinicianA, triageA]])).toBe(0);
    expect(await count("patients where demo_space = $1", [spaceA])).toBe(0);
    expect(await count("user_specialties where demo_space = $1 or user_id = any($2::uuid[])", [spaceA, [clinicianA, triageA]])).toBe(0);
    expect(await count("patient_specialties where demo_space = $1", [spaceA])).toBe(0);
    // The visitors in use keep their accounts, their patients and every row, made-up names
    // included. The name made up on the seeded clinic went from the clinic with the seed that
    // replaced it, and stays where a visitor's copy still holds it.
    expect(await heldBy(clinicianB)).toEqual(["Foot & Ankle"]);
    expect(await heldBy(freshA)).toEqual(["Orthopedic Trauma"]);
    expect(await rowsOfSpace(spaceB)).toEqual(heldB);
    expect(await rowsOfSpace(freshSpaceA)).toEqual(heldFreshA);
    expect(await q("select name from specialties where field_id = $1 order by name", [builtinFieldId("unsorted")])).toEqual([
      { name: "Made up by a visitor" },
      { name: "Made up on the clinic" },
    ]);
    expect(
      await q("select distinct demo_space from patient_specialties where specialty_id = $1", [
        unsortedSpecialtyId("Made up on the clinic"),
      ]),
    ).toEqual([{ demo_space: freshSpaceA }]);
    expect(await count("patient_specialties where demo_space is null")).toBe(seededBefore - 1);
    expect(await unsound()).toEqual(SOUND);
  });

  test("a reset after the last visitor left ends with the seed's rows only and no `unsorted` specialty", async () => {
    expect(await visitors.forgetVisitor(hashVisitorKey(keyB), new Date())).toBe(1);
    expect(await visitors.forgetVisitor(hashVisitorKey(keyA), new Date())).toBe(1);
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    expect(await count("user_specialties where demo_space is not null")).toBe(0);
    expect(await count("patient_specialties where demo_space is not null")).toBe(0);
    expect(await count("specialties where field_id = $1", [builtinFieldId("unsorted")])).toBe(0);
    // The built-in specialties only (20 since migration 0112 added Medicine and two names).
    expect(await count("specialties")).toBe(BUILTIN_SPECIALTY_FIELDS.flatMap((f) => f.specialties).length);
    expect(await unsound()).toEqual(SOUND);
    // And the next write is followed.
    const sara = seedId("users", "sara");
    await pool.query("update users set doctor_specialty = array['Spine', 'Orthopedic Trauma'] where id = $1", [sara]);
    expect(await heldBy(sara)).toEqual(["Spine", "Orthopedic Trauma"]);
    expect(await unsound()).toEqual(SOUND);
  });
});
