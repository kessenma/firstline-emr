// A mission's Drugs page against a real Postgres (docs/features/anesthesia/drugs-on-a-mission,
// phase DR1): who GET /api/anesthesia/mission-drugs answers, caller by caller, and what the
// answer adds up.
//
// The route is the real one, run with a session handed to it. Every row is made up here: two
// missions, four patients without a history, cases, doses, drips and requests for medicines.
// The drugs are not drugs ("Testdrug One") and every number is a test value.
//
// Runs only when MISSION_DRUGS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   MISSION_DRUGS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/missionDrugs.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import type { MissionDrugsResponse } from "./missionDrugsShape";

const url = process.env.MISSION_DRUGS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const DEVICE = "mission-drugs-test";
const AUTHOR = "Quill Testauthor";
const LONG_AGO = "2020-01-01T10:00:00Z";

describe.skipIf(!url)("a mission's drugs on a scratch database", () => {
  let pool: Pool;
  let current: UserSession | null = null;
  const dal = dalStandIn(() => current);
  let flagBefore: boolean | null;
  let admin: UserSession;
  let doctor: UserSession; // a Doctor account without admin rights
  let triage: UserSession; // a triage account without admin rights
  let adminInSpace: UserSession; // the admin, as if signed in to a demo visitor's space
  let adminElsewhere: UserSession; // the admin, as if signed in to another visitor's space
  const space = randomUUID();
  let mission: string;
  let other: string;
  const ids: string[] = []; // every patient and case made here: none may be in an answer

  const q = async <T,>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[];
  const one = async <T,>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
  const sessionOf = async (email: string): Promise<UserSession> => {
    const u = await one<{ id: string; email: string; account_type: string; first_name: string; last_name: string; admin: boolean }>(
      `select u.id, u.email, u.account_type, u.first_name, u.last_name,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.email = $1`,
      [email],
    );
    return { isAuth: true, userId: u.id, email: u.email, accountType: u.account_type, isAdmin: u.admin, doctorSpecialty: [], firstName: u.first_name, lastName: u.last_name, demoSpace: null };
  };
  const setFeature = (on: boolean) =>
    pool.query("insert into org_feature_flags (key, enabled) values ($1, $2) on conflict (key) do update set enabled = excluded.enabled", [
      ANESTHESIA_RECORD_FEATURE,
      on,
    ]);

  const makeMission = async (name: string) => (await one<{ id: string }>("insert into missions (name, country) values ($1, 'Testland') returning id", [name])).id;
  const makePatient = async (first: string, missionId: string, inSpace: string | null = null) => {
    const p = await one<{ id: string }>(
      "insert into patients (first_name, last_name, gender, mission_id, demo_space) values ($1, 'Nobody', 'Female', $2, $3) returning id",
      [first, missionId, inSpace],
    );
    ids.push(p.id);
    return p.id;
  };
  const makeCase = async (patientId: string, missionId: string) => {
    const id = randomUUID();
    await q(
      `insert into surgical_cases (id, patient_id, mission_id, operation, status, created_at, created_by_name, device_id)
       values ($1, $2, $3, 'Made-up operation', 'signed', now(), $4, $5)`,
      [id, patientId, missionId, AUTHOR, DEVICE],
    );
    ids.push(id);
    return id;
  };
  type Where = { caseId: string; patientId: string };
  const dose = (w: Where, drug: string, drugKey: string | null, amount: string, unit: string, more: { struck?: boolean; at?: string } = {}) =>
    q(
      `insert into case_doses (id, case_id, patient_id, happened_at, entered_at, author_name, device_id, drug, drug_key, dose, unit, status)
       values ($1, $2, $3, $4::timestamptz, now(), $5, $6, $7, $8, $9::numeric, $10, $11)`,
      [randomUUID(), w.caseId, w.patientId, more.at ?? new Date().toISOString(), AUTHOR, DEVICE, drug, drugKey, amount, unit, more.struck ? "entered_in_error" : "final"],
    );
  const drip = (w: Where, step: "start" | "rate" | "stop", more: { total?: string; unit?: string; source?: "typed" | "taken"; struck?: boolean } = {}) =>
    q(
      `insert into case_infusion_steps (id, case_id, patient_id, happened_at, entered_at, author_name, device_id, infusion_id, step, drug, drug_key,
                                        rate, rate_unit, total, total_unit, total_source, status)
       values ($1, $2, $3, now(), now(), $4, $5, $1, $6, 'Testdrug One', 'testdrug_one', $7::numeric, $8, $9::numeric, $10, $11, $12)`,
      [
        randomUUID(),
        w.caseId,
        w.patientId,
        AUTHOR,
        DEVICE,
        step,
        step === "stop" ? null : "1",
        step === "stop" ? null : "ml/h",
        more.total ?? null,
        more.total ? (more.unit ?? "mg") : null,
        more.total ? (more.source ?? "typed") : null,
        more.struck ? "entered_in_error" : "final",
      ],
    );
  const request = (patientId: string, at: string, names: string[]) =>
    q(
      `insert into med_orders (doctor_specialty, prescribing_dr, dr_email, dr_id, order_date, patient_name, patient_phone, patient_city, patient_country, patient_id, medications)
       values ('Test specialty', $1, 'nobody@example.test', $2, $3::timestamptz, 'Zed Nobody', '000', 'Testville', 'Testland', $4, $5::json)`,
      [
        AUTHOR,
        admin.userId,
        at,
        patientId,
        JSON.stringify(names.map((medication, i) => ({ _id: String(i + 1), diagnosis: "Made-up", medication, dosage: "9 units", frequency: "Never", quantity: "77" }))),
      ],
    );

  /** The route's answer for one caller. */
  async function ask(who: UserSession | null, query: string): Promise<{ status: number; body: any }> {
    current = who;
    const { NextRequest } = await import("next/server");
    const route = await import("@/app/api/anesthesia/mission-drugs/route");
    const res = await route.GET(new NextRequest(`http://localhost:3456/api/anesthesia/mission-drugs${query}`));
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  const drugsOf = async (who: UserSession, missionId: string): Promise<MissionDrugsResponse> => {
    const r = await ask(who, `?missionId=${missionId}`);
    expect(r.status).toBe(200);
    return r.body;
  };

  beforeAll(async () => {
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    pool = new Pool({ connectionString: url, max: 3 });
    mock.module("@/lib/dal", () => dal.module);

    flagBefore = (await q<{ enabled: boolean }>("select enabled from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]))[0]?.enabled ?? null;
    await setFeature(true);
    admin = await sessionOf("amira@demo.firstline.local");
    doctor = await sessionOf("james@demo.firstline.local");
    triage = await sessionOf("karim@demo.firstline.local");
    expect([admin.isAdmin, doctor.isAdmin, triage.isAdmin]).toEqual([true, false, false]);
    adminInSpace = { ...admin, demoSpace: space };
    adminElsewhere = { ...admin, demoSpace: randomUUID() };

    mission = await makeMission("Made-up Drugs Test Mission");
    other = await makeMission("Made-up Other Test Mission");
    const p1 = await makePatient("Zed", mission);
    const p2 = await makePatient("Yan", mission);
    const p3 = await makePatient("Xiu", other);
    const p4 = await makePatient("Wes", mission, space);
    const c1 = { caseId: await makeCase(p1, mission), patientId: p1 };
    const c2 = { caseId: await makeCase(p2, mission), patientId: p2 };
    const c3 = { caseId: await makeCase(p3, other), patientId: p3 };
    const c4 = { caseId: await makeCase(p4, mission), patientId: p4 };
    // The case takes its space from its patient (the database's own rule).
    expect((await one<{ demo_space: string | null }>("select demo_space from surgical_cases where id = $1", [c4.caseId])).demo_space).toBe(space);

    // The first case: one drug from the list in two units, a struck dose, and two typed names.
    await dose(c1, "Testdrug One", "testdrug_one", "1", "mg");
    await dose(c1, "Testdrug One", "testdrug_one", "0.1", "mg", { at: LONG_AGO });
    await dose(c1, "Testdrug One", "testdrug_one", "2", "ml");
    await dose(c1, "Testdrug One", "testdrug_one", "100", "mg", { struck: true });
    await dose(c1, "Typed Testdrug", null, "5", "mg");
    await dose(c1, "typed testdrug", null, "7", "mg");
    // Three doses that a floating-point sum gets wrong (0.30000000000000004).
    for (let i = 0; i < 3; i++) await dose(c1, "Exact Testdrug", "exact_testdrug", "0.1", "mcg");
    // The second case: the same list drug under an older name, and the first typed name again.
    await dose(c2, "Testdrug One (old name)", "testdrug_one", "0.2", "mg");
    await dose(c2, "Typed Testdrug", null, "5", "mg");
    // Drips on the first case: two totals, a struck one, a stop without a total, a start, a rate.
    await drip(c1, "start");
    await drip(c1, "rate");
    await drip(c1, "stop", { total: "3", source: "typed" });
    await drip(c1, "stop", { total: "4.50", source: "taken" });
    await drip(c1, "stop", { total: "50", struck: true });
    await drip(c1, "stop");
    // Another mission, and another visitor's space on this mission.
    await dose(c3, "Testdrug One", "testdrug_one", "40", "mg");
    await dose(c3, "Other Mission Testdrug", null, "1", "mg");
    await drip(c3, "stop", { total: "60" });
    await dose(c4, "Testdrug One", "testdrug_one", "500", "mg");
    await drip(c4, "stop", { total: "700" });

    await request(p1, "2026-01-01T08:00:00Z", ["Testmed Alpha", " testmed alpha ", "Testmed Beta", "   "]);
    await request(p2, "2026-01-02T08:00:00Z", ["TESTMED ALPHA"]);
    await request(p3, "2026-01-03T08:00:00Z", ["Testmed Alpha", "Testmed Gamma"]);
    await request(p4, "2026-01-04T08:00:00Z", ["Testmed Alpha", "Testmed Delta"]);
  });

  afterAll(async () => {
    await pool.query("delete from surgical_cases where device_id = $1", [DEVICE]);
    await pool.query("delete from patients where id = any($1::uuid[])", [ids]);
    await pool.query("delete from missions where id = any($1::uuid[])", [[mission, other].filter(Boolean)]);
    if (flagBefore === null) await pool.query("delete from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]);
    else await setFeature(flagBefore);
    dal.handOver();
    await pool.end();
  });

  test("signed out: 401", async () => {
    const r = await ask(null, `?missionId=${mission}`);
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: "Unauthorized" });
  });

  test("a caller who is not an admin is answered as if there were nothing here, whatever they sent", async () => {
    const nothing = await ask(admin, `?missionId=${randomUUID()}`);
    expect(nothing.status).toBe(404);
    for (const who of [doctor, triage]) {
      for (const query of [`?missionId=${mission}`, `?missionId=${randomUUID()}`, "?missionId=not-a-uuid", ""]) {
        const r = await ask(who, query);
        expect({ who: who.email, query, status: r.status, body: r.body }).toEqual({ who: who.email, query, status: 404, body: nothing.body });
      }
    }
  });

  test("an admin: a missionId that is not a uuid is 400, a mission that does not exist is 404", async () => {
    expect((await ask(admin, "?missionId=not-a-uuid")).status).toBe(400);
    expect((await ask(admin, "")).status).toBe(400);
    expect((await ask(admin, `?missionId=${randomUUID()}`)).status).toBe(404);
  });

  test("the feature off: everyone is answered as the record's other routes answer", async () => {
    await setFeature(false);
    try {
      current = admin;
      const { NextRequest } = await import("next/server");
      const given = await (await import("@/app/api/anesthesia/given/route")).GET(new NextRequest(`http://localhost:3456/api/anesthesia/given?patientId=${ids[0]}`));
      const asRecord = { status: given.status, body: await given.json() };
      expect(asRecord.status).toBe(403);
      expect(asRecord.body.code).toBe("feature_off");
      for (const who of [admin, doctor]) {
        const r = await ask(who, `?missionId=${mission}`);
        expect({ who: who.email, ...r }).toEqual({ who: who.email, ...asRecord });
      }
    } finally {
      await setFeature(true);
    }
  });

  test("used: per drug and unit, the doses that are not struck added, with the number of cases", async () => {
    const { used } = await drugsOf(admin, mission);
    expect(used).toEqual([
      // 0.1 three times is 0.3, exactly: the database adds decimals, and nothing is rounded.
      { drug: "Exact Testdrug", drugKey: "exact_testdrug", unit: "mcg", sum: "0.3", cases: 1 },
      // 1 + 0.1 + 0.2, exactly; the struck 100 is out; the older name of the same key is the same drug.
      { drug: "Testdrug One", drugKey: "testdrug_one", unit: "mg", sum: "1.3", cases: 2 },
      // The same drug in another unit is another line. Nothing is converted.
      { drug: "Testdrug One", drugKey: "testdrug_one", unit: "ml", sum: "2", cases: 1 },
      // A dose typed without the list is counted under its name as typed.
      { drug: "Typed Testdrug", drugKey: null, unit: "mg", sum: "10", cases: 2 },
      { drug: "typed testdrug", drugKey: null, unit: "mg", sum: "7", cases: 1 },
    ]);
  });

  test("a struck dose is out: striking one more changes the sum, and nothing else", async () => {
    const before = await drugsOf(admin, mission);
    await q("update case_doses set status = 'entered_in_error' where device_id = $1 and drug = 'typed testdrug'", [DEVICE]);
    try {
      const after = await drugsOf(admin, mission);
      expect(after.used).toEqual(before.used.filter((l) => l.drug !== "typed testdrug"));
    } finally {
      await q("update case_doses set status = 'final' where device_id = $1 and drug = 'typed testdrug'", [DEVICE]);
    }
  });

  test("drip totals are listed apart, one line per drip, as filled in: not added up and not in the doses", async () => {
    const { used, dripTotals } = await drugsOf(admin, mission);
    expect(dripTotals.map((l) => `${l.drug}|${l.drugKey}|${l.total}|${l.unit}`).sort()).toEqual(["Testdrug One|testdrug_one|3|mg", "Testdrug One|testdrug_one|4.5|mg"]);
    expect(used.find((l) => l.drugKey === "testdrug_one" && l.unit === "mg")?.sum).toBe("1.3");
  });

  test("another mission's doses, drips and requests are out", async () => {
    const mine = JSON.stringify(await drugsOf(admin, mission));
    for (const word of ["Other Mission Testdrug", "Testmed Gamma", '"40"', '"60"', "41.3"]) expect(`${word}: ${mine.includes(word)}`).toBe(`${word}: false`);
    const theirs = await drugsOf(admin, other);
    expect(theirs.used).toEqual([
      { drug: "Other Mission Testdrug", drugKey: null, unit: "mg", sum: "1", cases: 1 },
      { drug: "Testdrug One", drugKey: "testdrug_one", unit: "mg", sum: "40", cases: 1 },
    ]);
    expect(theirs.dripTotals).toEqual([{ drug: "Testdrug One", drugKey: "testdrug_one", total: "60", unit: "mg" }]);
    expect(theirs.askedFor).toEqual([
      { name: "Testmed Alpha", requests: 1 },
      { name: "Testmed Gamma", requests: 1 },
    ]);
  });

  test("asked for: by the name as typed, trimmed and without regard to capitals; a request counts once per name", async () => {
    const { askedFor } = await drugsOf(admin, mission);
    expect(askedFor).toEqual([
      { name: "Testmed Alpha", requests: 2 },
      { name: "Testmed Beta", requests: 1 },
    ]);
  });

  test("a demo visitor's space: an admin reads their own space only, and gets nothing of another", async () => {
    // Without a space (an organization's server): the visitor's 500 and 700 are not in the answer.
    const open = JSON.stringify(await drugsOf(admin, mission));
    for (const word of ['"500"', '"700"', "501.3", "Testmed Delta"]) expect(`${word}: ${open.includes(word)}`).toBe(`${word}: false`);
    // The visitor: their own copy and nothing else.
    expect(await drugsOf(adminInSpace, mission)).toEqual({
      used: [{ drug: "Testdrug One", drugKey: "testdrug_one", unit: "mg", sum: "500", cases: 1 }],
      dripTotals: [{ drug: "Testdrug One", drugKey: "testdrug_one", total: "700", unit: "mg" }],
      askedFor: [
        { name: "Testmed Alpha", requests: 1 },
        { name: "Testmed Delta", requests: 1 },
      ],
    });
    // An admin of another space gets nothing of this one, on either mission.
    for (const m of [mission, other]) expect(await drugsOf(adminElsewhere, m)).toEqual({ used: [], dripTotals: [], askedFor: [] });
  });

  test("the answer names no patient, no case and no author, and holds nothing but the three lists", async () => {
    const body = await drugsOf(admin, mission);
    expect(Object.keys(body).sort()).toEqual(["askedFor", "dripTotals", "used"]);
    for (const l of body.used) expect(Object.keys(l).sort()).toEqual(["cases", "drug", "drugKey", "sum", "unit"]);
    for (const l of body.dripTotals) expect(Object.keys(l).sort()).toEqual(["drug", "drugKey", "total", "unit"]);
    for (const l of body.askedFor) expect(Object.keys(l).sort()).toEqual(["name", "requests"]);
    const text = JSON.stringify(body);
    for (const word of [...ids, AUTHOR, "Nobody", "Zed", "Yan", admin.userId, DEVICE, "9 units", "77", "Made-up"]) {
      expect(`${word}: ${text.includes(word)}`).toBe(`${word}: false`);
    }
  });

  test("the count takes a range of time: only doses and drips that happened inside it", async () => {
    const use = await import("./missionUse");
    const from = new Date("2021-01-01T00:00:00Z");
    const recent = await use.usedOnMission(mission, admin, { from });
    expect(recent.find((l) => l.drugKey === "testdrug_one" && l.unit === "mg")).toEqual({ drug: "Testdrug One", drugKey: "testdrug_one", unit: "mg", sum: "1.2", cases: 2 });
    const old = await use.usedOnMission(mission, admin, { to: from });
    expect(old).toEqual([{ drug: "Testdrug One", drugKey: "testdrug_one", unit: "mg", sum: "0.1", cases: 1 }]);
    expect(await use.dripTotalsOnMission(mission, admin, { to: from })).toEqual([]);
    expect(await use.dripTotalsOnMission(mission, admin, { from })).toHaveLength(2);
  });

  test("a read: asking stores nothing", async () => {
    const count = async () =>
      (await one<{ n: number }>("select (select count(*) from case_doses) + (select count(*) from case_infusion_steps) + (select count(*) from med_orders) + (select count(*) from chart_access_log) as n")).n;
    const before = await count();
    await drugsOf(admin, mission);
    expect(await count()).toBe(before);
  });
});
