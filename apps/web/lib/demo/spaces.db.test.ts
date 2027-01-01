// Each demo visitor's own patients, against a real Postgres (docs/features/demo-per-visitor.md,
// step B): a visitor's space holds a copy of every seeded patient and chart; their accounts hold
// the charts of their own space only (the chart rule's tables), every other account only the
// seeded ones; reads by id and lists keep to the space; the reset keeps spaces in use, edits
// and all, and drops the others.
//
// Runs only when DEMO_SPACES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker):
//
//   DEMO_SPACES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/demo/spaces.db.test.ts
//
// IT RESETS THE WHOLE DATABASE it is pointed at, the way a demo server's nightly reset does:
// give it a throwaway copy and nothing else. It sets DEMO_MODE for this process only.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { seedId } from "./seed";
import { SPACE_TABLES } from "./spaces";
import type { UserSession } from "@/lib/dal";

const url = process.env.DEMO_SPACES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("demo visitors' own patients, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  let reset: typeof import("./reset");
  let spaces: typeof import("./spaces");
  let chartDb: typeof import("@/lib/patient/chartAccessDb");
  let listPage: typeof import("@/lib/patient/listPage");
  const demoModeBefore = process.env.DEMO_MODE;
  const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;

  const amira = seedId("users", "amira");
  const sara = seedId("users", "sara");
  const reviewer = seedId("users", "reviewer");
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await q<T>(text, values))[0];
  const markWritten = () =>
    pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
  const enter = async (role: "admin" | "doctor", ip: string, key: string | null, now = new Date()) => {
    const entry = await session.enterDemo(role, ip, key, now);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };
  const spaceOf = async (userId: string) =>
    (await one<{ s: string | null }>("select demo_space as s from users where id = $1", [userId]))?.s ?? null;
  /** The patients a user's phone holds (patient_access), as "<patient>|<reason>". */
  const held = async (userId: string) =>
    (
      await q<{ k: string }>(
        "select patient_id || '|' || reason as k from patient_access where user_id = $1 order by 1",
        [userId],
      )
    ).map((r) => r.k);
  const sessionOf = async (userId: string): Promise<UserSession> => {
    const u = await one<{
      email: string;
      account_type: string;
      doctor_specialty: string[] | null;
      demo_space: string | null;
      admin: boolean;
    }>(
      `select u.email, u.account_type, u.doctor_specialty, u.demo_space,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.id = $1`,
      [userId],
    );
    return {
      isAuth: true,
      userId,
      email: u.email,
      accountType: u.account_type,
      isAdmin: u.admin,
      doctorSpecialty: u.doctor_specialty ?? [],
      demoSpace: u.demo_space,
    };
  };

  let templatePatients: string[] = [];
  let templateCounts: Record<string, number> = {};
  let reviewerHeldBefore: string[] = [];
  let saraHeldBefore: string[] = [];

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    // The reset seeds the reviewer account only with a password; any throwaway value will do.
    process.env.DEMO_REVIEWER_PASSWORD = `spaces-test-${Date.now()}`;
    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    reset = await import("./reset");
    spaces = await import("./spaces");
    chartDb = await import("@/lib/patient/chartAccessDb");
    listPage = await import("@/lib/patient/listPage");
    expect((await one<{ n: number }>("select count(*)::int as n from demo_state")).n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    await markWritten();
    expect((await reset.resetDemo()).outcome).toBe("reset");
    templatePatients = (await q<{ id: string }>("select id from patients order by id")).map((r) => r.id);
    for (const table of SPACE_TABLES) {
      templateCounts[table] = (
        await one<{ n: number }>(`select count(*)::int as n from "${table}"`)
      ).n;
    }
    reviewerHeldBefore = await held(reviewer);
    saraHeldBefore = await held(sara);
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

  let keyA = "";
  let adminA = "";
  let doctorA = "";
  let spaceA = "";
  let adminB = "";
  let spaceB = "";

  test("the template: every seeded patient, none in a space, the reviewer holds them all", async () => {
    expect(templatePatients.length).toBeGreaterThan(10);
    expect(templateCounts.notes).toBeGreaterThan(0);
    expect(templateCounts.surgical_cases).toBeGreaterThan(0);
    expect(reviewerHeldBefore).toEqual([]); // an admin: every chart through the shared buckets
    expect((await one<{ s: string }>("select scope as s from sync_scope where user_id = $1", [reviewer])).s).toBe(
      "all",
    );
  });

  test("the copy id is the same in the app and in the database", async () => {
    const space = "0b8f3c1e-2a4d-4c6b-9e7f-112233445566";
    const id = templatePatients[0];
    const row = await one<{ c: string }>("select demo_copy_id($1::uuid, $2::uuid)::text as c", [space, id]);
    expect(spaces.demoCopyId(space, id)).toBe(row.c);
    expect(row.c).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test("entering as the admin makes a space: a copy of every seeded patient and chart row", async () => {
    const started = Date.now();
    const entry = await enter("admin", "198.51.100.1", null);
    const took = Date.now() - started;
    keyA = entry.visitor;
    adminA = entry.user.id;
    spaceA = (await spaceOf(adminA))!;
    expect(spaceA).toBeTruthy();
    expect(took).toBeLessThan(3000);

    // Membership rows are an account's, not the clinic's: the space holds the copies of the
    // template account's own (Amira's, the admin entry's template), the seeded rows stay.
    const { n: adminTemplateMemberships } = await one<{ n: number }>(
      "select count(*)::int as n from team_members where user_id = $1 and demo_space is null and left_at is null",
      [seedId("users", "amira")],
    );
    expect(adminTemplateMemberships).toBeGreaterThan(0);
    for (const table of SPACE_TABLES) {
      const { n } = await one<{ n: number }>(
        `select count(*)::int as n from "${table}" where demo_space = $1`,
        [spaceA],
      );
      const expected = table === "team_members" ? adminTemplateMemberships : templateCounts[table];
      expect(`${table} ${n}`).toBe(`${table} ${expected}`);
    }
    // Every copied patient is the copy of a seeded one; record numbers are new.
    const copies = await q<{ id: string; mrn: number }>(
      "select id, mrn from patients where demo_space = $1 order by id",
      [spaceA],
    );
    expect(copies.map((c) => c.id).sort()).toEqual(
      templatePatients.map((id) => spaces.demoCopyId(spaceA, id)).sort(),
    );
    const { max } = await one<{ max: number }>(
      "select max(mrn)::int as max from patients where demo_space is null",
    );
    expect(copies.every((c) => c.mrn > max)).toBe(true);
    // Every chart row points at the space's own patients; none at a seeded one.
    for (const table of SPACE_TABLES) {
      if (table === "patients") continue;
      const hasPatient = await one<{ n: number }>(
        `select count(*)::int as n from information_schema.columns
          where table_name = $1 and column_name = 'patient_id'`,
        [table],
      );
      if (hasPatient.n === 0) continue;
      const { n } = await one<{ n: number }>(
        `select count(*)::int as n from "${table}" t join patients p on p.id = t.patient_id
          where t.demo_space = $1 and p.demo_space is distinct from $1`,
        [spaceA],
      );
      expect(`${table} ${n}`).toBe(`${table} 0`);
    }
    // amira's places are the visitor's; the seeded patients' care teams are untouched.
    const { n: amiraInSpace } = await one<{ n: number }>(
      "select count(*)::int as n from patient_care_team where demo_space = $1 and user_id = $2",
      [spaceA, amira],
    );
    expect(amiraInSpace).toBe(0);
    const { n: onSeeded } = await one<{ n: number }>(
      `select count(*)::int as n from patient_care_team ct join patients p on p.id = ct.patient_id
        where ct.user_id = $1 and p.demo_space is null`,
      [adminA],
    );
    expect(onSeeded).toBe(0);
  });

  test("the visitor's admin holds every chart of their space, and nothing else", async () => {
    expect((await one<{ s: string }>("select scope as s from sync_scope where user_id = $1", [adminA])).s).toBe(
      "chart",
    );
    const mine = await held(adminA);
    expect(mine).toEqual(
      templatePatients.map((id) => `${spaces.demoCopyId(spaceA, id)}|space`).sort(),
    );
    // Accounts that aren't visitors hold what they held before.
    expect(await held(reviewer)).toEqual(reviewerHeldBefore);
    expect(await held(sara)).toEqual(saraHeldBefore);
    const { n } = await one<{ n: number }>(
      `select count(*)::int as n from patient_access pa join patients p on p.id = pa.patient_id
        join users u on u.id = pa.user_id
        where p.demo_space is distinct from u.demo_space`,
    );
    expect(n).toBe(0);
  });

  test("the doctor joins the same space and holds sara's charts, by the same rule", async () => {
    const doctor = await enter("doctor", "198.51.100.1", keyA);
    doctorA = doctor.user.id;
    expect(await spaceOf(doctorA)).toBe(spaceA);
    // No second copy of the patients.
    const { n } = await one<{ n: number }>(
      "select count(*)::int as n from patients where demo_space = $1",
      [spaceA],
    );
    expect(n).toBe(templatePatients.length);
    // sara's charts (care team, specialty, case), copied: the same charts for the same reasons.
    expect(await held(doctorA)).toEqual(
      saraHeldBefore
        .map((k) => {
          const [patient, reason] = k.split("|");
          return `${spaces.demoCopyId(spaceA, patient)}|${reason}`;
        })
        .sort(),
    );
    expect(saraHeldBefore.length).toBeGreaterThan(0);
    // sara's places in the space are the doctor's now (case staff, care teams, authorship).
    for (const table of SPACE_TABLES) {
      const cols = await q<{ column_name: string }>(
        `select column_name from information_schema.columns
          where table_name = $1 and udt_name = 'uuid' and column_name not in ('id', 'demo_space')`,
        [table],
      );
      for (const { column_name } of cols) {
        const { n: left } = await one<{ n: number }>(
          `select count(*)::int as n from "${table}" where demo_space = $1 and "${column_name}" = $2`,
          [spaceA, sara],
        );
        expect(`${table}.${column_name} ${left}`).toBe(`${table}.${column_name} 0`);
      }
    }
    const team = await one<{ t: string }>(
      "select string_agg(care_team::text, ' ') as t from patients where demo_space = $1",
      [spaceA],
    );
    expect(team.t).toContain(doctorA);
    expect(team.t).not.toContain(sara);
  });

  test("My cases: the space has its own planner marker and draft, naming its own cases and patients", async () => {
    // The seeded doctor plans Amman (lib/demo/myCasesSample.ts): in the space the marker is the
    // visitor's doctor (docs/features/my-cases/contract.md, Demo spaces).
    const marker = await q<{ user_id: string }>(
      "select user_id from mission_roles where demo_space = $1 and role = 'planner'",
      [spaceA],
    );
    expect(marker.map((m) => m.user_id)).toContain(doctorA);
    const template = await one<{ data: { cases: Record<string, { new?: { patientId: string } }> } }>(
      "select data from case_list_drafts where demo_space is null",
    );
    const copy = await one<{ data: { cases: Record<string, { new?: { patientId: string } }>; assignments: Record<string, { caseId: string }> } }>(
      "select data from case_list_drafts where demo_space = $1",
      [spaceA],
    );
    const templateKeys = Object.keys(template.data.cases);
    expect(templateKeys.length).toBeGreaterThan(0);
    expect(Object.keys(copy.data.cases).sort()).toEqual(templateKeys.map((k) => spaces.demoCopyId(spaceA, k)).sort());
    for (const [key, change] of Object.entries(copy.data.cases)) {
      const original = templateKeys.find((k) => spaces.demoCopyId(spaceA, k) === key)!;
      expect(change.new?.patientId).toBe(spaces.demoCopyId(spaceA, template.data.cases[original].new!.patientId));
    }
    for (const a of Object.values(copy.data.assignments)) expect(Object.keys(copy.data.cases)).toContain(a.caseId);
  });

  test("a second visitor gets a space of their own; nothing is shared between the two", async () => {
    const b = await enter("admin", "198.51.100.2", null);
    adminB = b.user.id;
    spaceB = (await spaceOf(adminB))!;
    expect(spaceB).toBeTruthy();
    expect(spaceB).not.toBe(spaceA);
    const heldA = await held(adminA);
    const heldB = await held(adminB);
    expect(heldB.length).toBe(templatePatients.length);
    expect(heldA.filter((k) => heldB.includes(k))).toEqual([]);
  });

  let adminC = "";
  let spaceC = "";
  test("telehealth: a visitor who answers it gets telehealth clinicians in their own space, nobody else sees them", async () => {
    const tele = await import("./telehealthClinicians");
    const setupMod = await import("./visitorSetup");
    const { recipientsInPatientsSpace } = await import("./notificationSpace");
    const { notAnotherVisitor } = await import("./visitorLists");
    const { namesAnotherVisitor } = await import("./visitorTargets");
    const { demoAccountFilter } = await import("./spaceFilter");
    const { db } = await import("@/db/connection");
    const { users } = await import("@/db/schema");
    const accountsOf = async (space: string) =>
      (await q<{ id: string }>("select id from users where demo_space = $1 and demo_visitor_id is null order by id", [space])).map(
        (r) => r.id,
      );
    // The seed has none: no account outside a visitor's own is in a space.
    expect((await one<{ n: number }>("select count(*)::int as n from users where demo_space is not null and demo_visitor_id is null")).n).toBe(0);

    const c = await enter("admin", "198.51.100.4", null);
    adminC = c.user.id;
    spaceC = (await spaceOf(adminC))!;
    // Surgical (or not asked): none.
    expect(await accountsOf(spaceC)).toEqual([]);
    expect((await setupMod.writeVisitorSetup(adminC, "telehealth")).ok).toBe(true);
    const expected = tele.TELEHEALTH_CLINICIANS.map((x) => tele.telehealthClinicianId(spaceC, x.key)).sort();
    expect(await accountsOf(spaceC)).toEqual(expected);
    expect(await tele.telehealthCliniciansIn(db, spaceC)).toEqual(expected);
    // Again (the banner's switch back and forth): nothing new.
    expect((await setupMod.writeVisitorSetup(adminC, "surgical")).ok).toBe(true);
    expect((await setupMod.writeVisitorSetup(adminC, "telehealth")).ok).toBe(true);
    expect(await accountsOf(spaceC)).toEqual(expected);
    const cardiology = tele.telehealthClinicianId(spaceC, "samir");
    const row = await one<{ authorized: boolean; specialties: string[]; countries: string[]; scope: string }>(
      `select u.authorized, u.countries,
              array(select s.name from user_specialties us join specialties s on s.id = us.specialty_id
                     where us.user_id = u.id) as specialties,
              (select scope from sync_scope where user_id = u.id) as scope
         from users u where u.id = $1`,
      [cardiology],
    );
    expect(row).toMatchObject({ authorized: true, specialties: ["Cardiology"], scope: "chart" });
    expect(row.countries).toContain("Palestine - Gaza");
    // A phone of theirs would hold charts of their own space only.
    for (const k of await held(cardiology)) {
      const p = await one<{ s: string | null }>("select demo_space as s from patients where id = $1", [k.split("|")[0]]);
      expect(p.s).toBe(spaceC);
    }

    // Lists: the visitor sees their own clinicians; another visitor and the reviewer don't.
    const listed = async (viewerId: string) =>
      new Set((await db.select({ id: users.id }).from(users).where(notAnotherVisitor(viewerId))).map((r) => r.id));
    const named = async (viewerId: string) =>
      new Set((await db.select({ id: users.id }).from(users).where(demoAccountFilter(await sessionOf(viewerId)))).map((r) => r.id));
    for (const [viewer, sees] of [
      [adminC, true],
      [adminB, false],
      [reviewer, false],
    ] as const) {
      const inList = await listed(viewer);
      const inLookup = await named(viewer);
      for (const id of expected) {
        expect(`${viewer} lists ${id}: ${inList.has(id)}`).toBe(`${viewer} lists ${id}: ${sees}`);
        expect(`${viewer} names ${id}: ${inLookup.has(id)}`).toBe(`${viewer} names ${id}: ${sees}`);
      }
      expect(inList.has(seedId("users", "omar"))).toBe(true);
    }
    // By id: another visitor's clinician answers as missing; one's own doesn't.
    expect(await namesAnotherVisitor(adminB, [cardiology])).toBe(true);
    expect(await namesAnotherVisitor(adminC, [cardiology])).toBe(false);

    // A notification about a patient of the space reaches its clinicians, and only theirs.
    const patientC = spaces.demoCopyId(spaceC, templatePatients[0]);
    const omar = seedId("users", "omar");
    expect(await recipientsInPatientsSpace([omar, cardiology], patientC)).toEqual([cardiology]);

    // Visitor B answers telehealth too: clinicians of their own, other ids.
    expect((await setupMod.writeVisitorSetup(adminB, "telehealth")).ok).toBe(true);
    const inB = await accountsOf(spaceB);
    expect(inB).toHaveLength(expected.length);
    expect(inB.filter((id) => expected.includes(id))).toEqual([]);
  });

  test("telehealth: the visitor's lists leave out the surgical seed copies; surgical lists keep them", async () => {
    const { patientListPage } = await import("@/lib/patient/listPage");
    const { clearSetupCache } = await import("./visitorSetup");
    const setupMod = await import("./visitorSetup");
    clearSetupCache();
    const listed = async (space: string) =>
      new Set((await patientListPage({ demoSpace: space }, undefined, null, 500)).data.map((p: { id: string }) => p.id));
    const seededCopiesC = templatePatients.map((id) => spaces.demoCopyId(spaceC, id));
    // A patient of the visitor's own (not a copy) stays on the list.
    const own = (
      await one<{ id: string }>(
        `insert into patients (first_name, last_name, demo_space) values ('Own', 'Patient', $1) returning id`,
        [spaceC],
      )
    ).id;
    const forC = await listed(spaceC);
    for (const id of seededCopiesC) expect(forC.has(id)).toBe(false);
    expect(forC.has(own)).toBe(true);
    // The phone's half: the profile a telehealth visitor's session reads names the same copies
    // (demo.leftOutPatients), and nothing the list keeps.
    const { withLeftOutPatients } = await import("./setupPatients");
    const base = { roles: [], notice: "x" };
    const leftOut = (await withLeftOutPatients({ ...base, setup: "telehealth" }, { demoSpace: spaceC })).leftOutPatients ?? [];
    for (const id of seededCopiesC) expect(leftOut).toContain(id);
    for (const id of forC) expect(leftOut).not.toContain(id);
    expect((await withLeftOutPatients({ ...base, setup: "surgical" }, { demoSpace: spaceC })).leftOutPatients).toBeUndefined();
    expect((await withLeftOutPatients({ ...base, setup: "telehealth" }, { demoSpace: null })).leftOutPatients).toBeUndefined();
    // Switched back to surgical: every copy is on the list again, as it was left.
    expect((await setupMod.writeVisitorSetup(adminC, "surgical")).ok).toBe(true);
    clearSetupCache();
    const surgicalC = await listed(spaceC);
    for (const id of seededCopiesC) expect(surgicalC.has(id)).toBe(true);
    // A visitor who never answered telehealth (A) and the reviewer (no space) are unchanged.
    const forA = await listed(spaceA);
    for (const id of templatePatients.map((t) => spaces.demoCopyId(spaceA, t))) expect(forA.has(id)).toBe(true);
    const noSpace = new Set((await patientListPage({ demoSpace: null }, undefined, null, 500)).data.map((p: { id: string }) => p.id));
    for (const id of templatePatients) expect(noSpace.has(id)).toBe(true);
    expect((await setupMod.writeVisitorSetup(adminC, "telehealth")).ok).toBe(true);
    clearSetupCache();
  });

  test("telehealth: the visitor's mission lists leave out the seeded surgical missions; surgical keeps them", async () => {
    const { db } = await import("@/db");
    const { missions } = await import("@/db/schema/missions");
    const { clearSetupCache } = await import("./visitorSetup");
    const setupMod = await import("./visitorSetup");
    const m = await import("./setupMissions");
    clearSetupCache();
    const seeded = m.surgicalSeedMissionIds();
    // Every mission the seed wrote is one of them (and both are there).
    const inDb = (await q<{ id: string }>("select id from missions order by id")).map((r) => r.id);
    expect([...seeded].sort()).toEqual(inDb.filter((id) => seeded.includes(id)).sort());
    expect(seeded.every((id) => inDb.includes(id))).toBe(true);
    // A mission someone made on the demo stays on every list.
    const made = (
      await one<{ id: string }>(
        `insert into missions (name, country, status) values ('Made-up Telehealth Program', 'Jordan', 'active') returning id`,
      )
    ).id;
    const listed = async (space: string | null) =>
      (await db.select({ id: missions.id }).from(missions).where(await m.setupMissionFilter({ demoSpace: space }))).map((r) => r.id);
    const forC = await listed(spaceC);
    for (const id of seeded) expect(forC).not.toContain(id);
    expect(forC).toContain(made);
    expect(await m.missionIdsForSetup([...seeded, made], { demoSpace: spaceC })).toEqual([made]);
    expect(await m.rowsForSetup([{ missionId: seeded[0] }, { missionId: made }], { demoSpace: spaceC })).toEqual([{ missionId: made }]);
    // The phone's half: the profile names the same ids.
    const base = { roles: [], notice: "x" };
    expect(m.withLeftOutMissions({ ...base, setup: "telehealth" }, { demoSpace: spaceC }).leftOutMissions).toEqual(seeded);
    expect(m.withLeftOutMissions({ ...base, setup: "surgical" }, { demoSpace: spaceC }).leftOutMissions).toBeUndefined();
    expect(m.withLeftOutMissions({ ...base, setup: "telehealth" }, { demoSpace: null }).leftOutMissions).toBeUndefined();
    // A visitor who never answered telehealth (A) and the reviewer (no space) see every mission.
    for (const space of [spaceA, null]) {
      const all = await listed(space);
      for (const id of [...seeded, made]) expect(all).toContain(id);
      expect(await m.missionIdsForSetup(seeded, { demoSpace: space })).toEqual(seeded);
    }
    // Switched back to surgical: both are on C's list again.
    expect((await setupMod.writeVisitorSetup(adminC, "surgical")).ok).toBe(true);
    clearSetupCache();
    for (const id of seeded) expect(await listed(spaceC)).toContain(id);
    expect((await setupMod.writeVisitorSetup(adminC, "telehealth")).ok).toBe(true);
    clearSetupCache();
    await pool.query("delete from missions where id = $1", [made]);
  });

  test("by id: a visitor opens their own copies only; others answer as missing", async () => {
    const asA = await sessionOf(adminA);
    const asB = await sessionOf(adminB);
    const asReviewer = await sessionOf(reviewer);
    const seeded = templatePatients[0];
    const copyA = spaces.demoCopyId(spaceA, seeded);
    const copyB = spaces.demoCopyId(spaceB, seeded);
    expect((await chartDb.checkChartAccess(asA, copyA)).status).toBe("allowed");
    expect((await chartDb.checkChartAccess(asA, copyB)).status).toBe("missing");
    expect((await chartDb.checkChartAccess(asA, seeded)).status).toBe("missing");
    expect((await chartDb.checkChartAccess(asB, copyB)).status).toBe("allowed");
    expect((await chartDb.checkChartAccess(asReviewer, seeded)).status).toBe("allowed");
    expect((await chartDb.checkChartAccess(asReviewer, copyA)).status).toBe("missing");
  });

  test("lists: a visitor lists their own copies, everyone else the seeded patients", async () => {
    const ids = async (viewer: UserSession) =>
      (await listPage.patientListPage(viewer, undefined, null, 500)).data.map((p) => p.id).sort();
    expect(await ids(await sessionOf(adminA))).toEqual(
      templatePatients.map((id) => spaces.demoCopyId(spaceA, id)).sort(),
    );
    expect(await ids(await sessionOf(doctorA))).toEqual(
      templatePatients.map((id) => spaces.demoCopyId(spaceA, id)).sort(),
    );
    expect(await ids(await sessionOf(reviewer))).toEqual([...templatePatients].sort());
  });

  test("a patient a visitor creates, and what is written on it, belong to their space", async () => {
    const created = await one<{ id: string; demo_space: string | null }>(
      `insert into patients (first_name, last_name, created_by_id, status, priority)
       values ('Made', 'ByVisitor', $1, 'Pre-Op / Not Cleared', 'Routine')
       returning id, demo_space`,
      [doctorA],
    );
    expect(created.demo_space).toBe(spaceA);
    const note = await one<{ demo_space: string | null }>(
      `insert into notes (patient_id, author_id, email, note_type)
       select $1, $2, email, (select note_type from notes limit 1) from users where id = $2
       returning demo_space`,
      [created.id, doctorA],
    );
    expect(note.demo_space).toBe(spaceA);
    // A patient's space never changes.
    await pool.query("update patients set demo_space = null where id = $1", [created.id]);
    expect((await one<{ s: string }>("select demo_space as s from patients where id = $1", [created.id])).s).toBe(
      spaceA,
    );
    // The admin of the space holds it at once; the other visitor and the reviewer don't.
    expect((await held(adminA)).some((k) => k.startsWith(created.id))).toBe(true);
    expect((await held(adminB)).some((k) => k.startsWith(created.id))).toBe(false);
  });

  test("a reset keeps spaces in use with their changes, drops the others, and keeps the seed", async () => {
    const copy = spaces.demoCopyId(spaceA, templatePatients[0]);
    await pool.query("update patients set dashboard_notes = 'kept through the reset' where id = $1", [copy]);
    const madeBefore = await one<{ n: number }>(
      "select count(*)::int as n from patients where demo_space = $1",
      [spaceA],
    );
    const heldBefore = await held(doctorA);
    // Visitor B leaves: their space goes with this reset.
    await pool.query(
      "update demo_visitors set left_at = now() where id = (select demo_visitor_id from users where id = $1)",
      [adminB],
    );
    await markWritten();
    const result = await reset.resetDemo();
    expect(result.outcome).toBe("reset");

    const kept = await one<{ d: string }>("select dashboard_notes as d from patients where id = $1", [copy]);
    expect(kept.d).toBe("kept through the reset");
    expect(
      (await one<{ n: number }>("select count(*)::int as n from patients where demo_space = $1", [spaceA])).n,
    ).toBe(madeBefore.n);
    expect(await held(doctorA)).toEqual(heldBefore);
    for (const table of SPACE_TABLES) {
      const { n } = await one<{ n: number }>(
        `select count(*)::int as n from "${table}" where demo_space = $1`,
        [spaceB],
      );
      expect(`${table} ${n}`).toBe(`${table} 0`);
      const { n: seeded } = await one<{ n: number }>(
        `select count(*)::int as n from "${table}" where demo_space is null`,
      );
      expect(`${table} ${seeded}`).toBe(`${table} ${templateCounts[table]}`);
    }
    expect(await held(reviewer)).toEqual(reviewerHeldBefore);
    // Telehealth clinicians: a space still in use keeps its own (same ids, specialty rows made
    // again); the space that went takes its own with it.
    const tele = await import("./telehealthClinicians");
    const { db: appDb } = await import("@/db/connection");
    expect(await tele.telehealthCliniciansIn(appDb, spaceC)).toEqual(
      tele.TELEHEALTH_CLINICIANS.map((x) => tele.telehealthClinicianId(spaceC, x.key)).sort(),
    );
    expect(await tele.telehealthCliniciansIn(appDb, spaceB)).toEqual([]);
    const { n: cardiologyRows } = await one<{ n: number }>(
      `select count(*)::int as n from user_specialties us join specialties s on s.id = us.specialty_id
        where us.user_id = $1 and s.name = 'Cardiology'`,
      [tele.telehealthClinicianId(spaceC, "samir")],
    );
    expect(cardiologyRows).toBe(1);
    // The visitor's notifications about patients point at their own copies.
    const links = await q<{ patient_id: string | null; demo_space: string | null }>(
      `select n.patient_id, p.demo_space from user_notifications un
         join notifications n on n.id = un.notification_id
         left join patients p on p.id = n.patient_id
        where un.user_id = $1`,
      [adminA],
    );
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) if (l.patient_id) expect(l.demo_space).toBe(spaceA);
  });

  test("an account made before spaces existed gets one at its next entry (or the next reset)", async () => {
    const c = await enter("admin", "198.51.100.3", null);
    const key = c.visitor;
    const space = (await spaceOf(c.user.id))!;
    // Turn it into an account from before step B: no space, no copies.
    for (const table of [...SPACE_TABLES].reverse()) {
      await pool.query(`delete from "${table}" where demo_space = $1`, [space]);
    }
    await pool.query("update users set demo_space = null where id = $1", [c.user.id]);
    expect(await held(c.user.id)).toEqual([]);
    const again = await enter("admin", "198.51.100.3", key);
    expect(again.user.id).toBe(c.user.id);
    const now = await spaceOf(c.user.id);
    expect(now).toBeTruthy();
    expect((await held(c.user.id)).length).toBe(templatePatients.length);
    expect(
      (await one<{ n: number }>("select count(*)::int as n from admins where user_id = $1 and demo_space = $2", [
        c.user.id,
        now,
      ])).n,
    ).toBe(1);
  });
});
