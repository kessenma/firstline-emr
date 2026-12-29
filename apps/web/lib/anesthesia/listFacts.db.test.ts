// The theatre list's facts against a real Postgres (docs/features/anesthesia/round-2: theatre
// list facts): who GET /api/anesthesia/list-facts answers, caller by caller, and that a case's
// facts are exactly what GET /api/anesthesia/cases/{caseId} lets the same caller read.
//
// Both routes are the real ones, run with a session handed to them. The case is a seeded one of
// the Amman list (made-up people), started and charted here through the app's own functions.
//
// Runs only when LIST_FACTS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (without --my-cases
// it adds the case lists by one demo reset first, as the CI job's template needs):
//
//   LIST_FACTS_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/listFacts.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  chartWeightOf,
  listFacts,
  validateEntryInput,
  type CaseRecordResponse,
  type EntryInputByTable,
  type EntryTableName,
  type ListFacts,
  type ListFactsResponse,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { VITAL_SIGNS } from "@firstline/shared/visits";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.LIST_FACTS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const MONITORS = {
  pulse_oximeter: { inUse: true, reason: "" },
  bp_cuff: { inUse: true, reason: "" },
  ecg: { inUse: false, reason: "None in this theatre" },
  capnography: { inUse: false, reason: "None in this theatre" },
  temperature: { inUse: false, reason: "Short case" },
};
const DEVICE = "list-facts-test";
const MINUTE = 60_000;

describe.skipIf(!url)("the theatre list's facts on a scratch database", () => {
  let pool: Pool;
  let current: UserSession | null = null;
  const dal = dalStandIn(() => current);
  let appDb: typeof import("@/db").db;
  let svc: typeof import("./service");
  let charts: typeof import("@/lib/patient/chartAccessDb");
  let membership: typeof import("@/lib/missions/membership");
  let visits: typeof import("@/lib/visits/service");
  let amman: string;
  let listDay: string;
  let caseId: string;
  let patientId: string;
  let patientStatusBefore: string | null;
  let flagBefore: boolean | null;
  let startedStep: string;
  let triageRowsAtStart = -1;
  let admin: UserSession;
  let triage: UserSession; // triage, no admin rights; put on the mission for this file
  let onCase: UserSession; // the surgeon who starts and charts the case
  let closed: UserSession; // a clinician on the mission whose chart rule refuses this patient
  let otherSpace: UserSession; // the same surgeon, as if signed in to another demo visitor's space

  const q = async <T,>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[];
  const one = async <T,>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
  const sessionOf = async (email: string): Promise<UserSession> => {
    const u = await one<{ id: string; email: string; account_type: string; first_name: string; last_name: string; admin: boolean; doctor_specialty: string[] | null }>(
      `select u.id, u.email, u.account_type, u.first_name, u.last_name, u.doctor_specialty,
              exists (select 1 from admins a where a.user_id = u.id) as admin
         from users u where u.email = $1`,
      [email],
    );
    return {
      isAuth: true,
      userId: u.id,
      email: u.email,
      accountType: u.account_type,
      isAdmin: u.admin,
      doctorSpecialty: u.doctor_specialty ?? [],
      firstName: u.first_name,
      lastName: u.last_name,
      demoSpace: null,
    };
  };
  const setFeature = (on: boolean) =>
    pool.query(
      "insert into org_feature_flags (key, enabled) values ($1, $2) on conflict (key) do update set enabled = excluded.enabled",
      [ANESTHESIA_RECORD_FEATURE, on],
    );
  const entry = <T extends EntryTableName>(table: T, body: Record<string, unknown>): EntryInputByTable[T] => {
    const parsed = validateEntryInput(table, { id: randomUUID(), deviceId: DEVICE, ...body });
    if (!parsed.ok) throw new Error(parsed.errors.join(" "));
    return parsed.value;
  };

  /** A route's answer for one caller. */
  async function ask(who: UserSession | null, path: string): Promise<{ status: number; body: any }> {
    current = who;
    const { NextRequest } = await import("next/server");
    const request = new NextRequest(`http://localhost:3456${path}`);
    let res: Response;
    if (path.startsWith("/api/anesthesia/list-facts")) res = await (await import("@/app/api/anesthesia/list-facts/route")).GET(request);
    else if (path.startsWith("/api/anesthesia/cases/")) {
      const id = path.split("/").pop()!;
      res = await (await import("@/app/api/anesthesia/cases/[caseId]/route")).GET(request, { params: Promise.resolve({ caseId: id }) });
    } else res = await (await import("@/app/api/my-cases/cases/route")).GET(request);
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  const factsPath = (more = "") => `/api/anesthesia/list-facts?missionId=${amman}&from=${listDay}&to=${listDay}${more}`;
  const listPath = () => `/api/my-cases/cases?missionId=${amman}&from=${listDay}&to=${listDay}`;
  const recordPath = () => `/api/anesthesia/cases/${caseId}`;
  const factsOf = (answer: { body: ListFactsResponse }) => answer.body.cases.find((c) => c.caseId === caseId) ?? null;

  beforeAll(async () => {
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    pool = new Pool({ connectionString: url, max: 3 });
    // The case lists come with `seed-demo.ts --my-cases`. A database seeded without them (as
    // the CI job's template is) gets them the way a demo server does: one demo reset.
    const lists = await one<{ n: number }>("select count(*)::int as n from case_assignments");
    if (lists.n === 0) {
      const demoBefore = process.env.DEMO_MODE;
      const reviewerBefore = process.env.DEMO_REVIEWER_PASSWORD;
      process.env.DEMO_MODE = "true";
      process.env.DEMO_REVIEWER_PASSWORD = `list-facts-test-${Date.now()}`;
      try {
        await pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
        const reset = await import("@/lib/demo/reset");
        expect((await reset.resetDemo()).outcome).toBe("reset");
      } finally {
        if (demoBefore === undefined) delete process.env.DEMO_MODE;
        else process.env.DEMO_MODE = demoBefore;
        if (reviewerBefore === undefined) delete process.env.DEMO_REVIEWER_PASSWORD;
        else process.env.DEMO_REVIEWER_PASSWORD = reviewerBefore;
      }
    }
    mock.module("@/lib/dal", () => dal.module);
    appDb = (await import("@/db")).db;
    svc = await import("./service");
    charts = await import("@/lib/patient/chartAccessDb");
    membership = await import("@/lib/missions/membership");
    visits = await import("@/lib/visits/service");
    const myCases = await import("@/lib/my-cases/cases");

    flagBefore = (await q<{ enabled: boolean }>("select enabled from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]))[0]?.enabled ?? null;
    await setFeature(true);
    amman = (await one<{ id: string }>("select id from missions where name = 'Amman Orthopedic Mission'")).id;
    admin = await sessionOf("amira@demo.firstline.local");
    triage = await sessionOf("karim@demo.firstline.local");
    onCase = await sessionOf("james@demo.firstline.local");
    otherSpace = { ...onCase, demoSpace: randomUUID() };
    expect(triage.isAdmin).toBe(false);
    await membership.addMember(appDb, { userId: triage.userId, missionId: amman, how: "admin", byId: admin.userId });
    triageRowsAtStart = (await one<{ n: number }>("select count(*)::int as n from chart_access_log where user_id = $1", [triage.userId])).n;

    // A planned case of the Amman list whose surgeon is James.
    const planned = await one<{ id: string; patient_id: string; planned_on: string; status: string | null }>(
      `select c.id, c.patient_id, c.planned_on::text as planned_on, p.status
         from surgical_cases c join patients p on p.id = c.patient_id
        where c.mission_id = $1 and c.status = 'planned' and c.cancelled_at is null and p.demo_space is null
          and exists (select 1 from case_assignments a where a.case_id = c.id and a.user_id = $2 and a.role = 'surgeon' and a.removed_at is null)
        order by c.planned_on limit 1`,
      [amman, onCase.userId],
    );
    caseId = planned.id;
    patientId = planned.patient_id;
    listDay = planned.planned_on;
    patientStatusBefore = planned.status;

    // A clinician on the mission whom the chart rule refuses for this patient, and who is not on the case.
    for (const email of ["youssef", "sara", "omar", "lina"].map((who) => `${who}@demo.firstline.local`)) {
      const s = await sessionOf(email);
      const member = await membership.isMissionMember(appDb, s.userId, amman);
      if (member && (await charts.checkChartAccess(s, patientId)).status === "denied") {
        closed = s;
        break;
      }
    }
    expect(closed).toBeTruthy();

    // The surgeon starts the case from the list and charts on it, as the app writes it.
    const now = Date.now();
    const at = (minutesAgo: number) => new Date(now - minutesAgo * MINUTE).toISOString();
    await myCases.startCase(caseId, { staffingMode: "provider", monitors: MONITORS, deviceId: DEVICE, startedAt: at(45) }, onCase);
    const actor = { id: onCase.userId, name: "James Whitfield" };
    startedStep = at(40);
    await svc.createEntry(appDb, "case_events", entry("case_events", { caseId, happenedAt: startedStep, enteredAt: startedStep, kind: "anesthesia_start" }), actor);
    await svc.createEntry(appDb, "case_readings", entry("case_readings", { caseId, happenedAt: at(20), enteredAt: at(20), pulse: 80, systolic: 121, diastolic: 77, spo2: 97 }), actor);
    await svc.createEntry(appDb, "case_readings", entry("case_readings", { caseId, happenedAt: at(6), enteredAt: at(6), pulse: 72, systolic: 118, diastolic: 76, spo2: 98 }), actor);
    await svc.createEntry(
      appDb,
      "anesthesia_assessments",
      entry("anesthesia_assessments", { patientId, caseId, happenedAt: at(90), enteredAt: at(90), asaClass: 4 }),
      actor,
    );
  });

  afterAll(async () => {
    if (caseId) {
      for (const t of ["case_events", "case_readings", "anesthesia_assessments", "case_staff"]) {
        await pool.query(`delete from ${t} where case_id = $1 and device_id = $2`, [caseId, DEVICE]);
      }
      await pool.query(
        `update surgical_cases set status = 'planned', started_at = null, staffing_mode = null, monitors = null,
                charting_user_id = null, charting_user_name = null, charting_device_id = null, charting_since = null
          where id = $1`,
        [caseId],
      );
      await pool.query("update patients set status = $2 where id = $1", [patientId, patientStatusBefore]);
    }
    await pool.query("delete from mission_anesthesia_settings where updated_by_name = 'list facts test'");
    await pool.query("delete from team_members where how = 'admin' and user_id in (select id from users where email = 'karim@demo.firstline.local')");
    if (flagBefore === null) await pool.query("delete from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]);
    else await setFeature(flagBefore);
    dal.handOver();
    await pool.end();
  });

  test("signed out: 401", async () => {
    const r = await ask(null, factsPath());
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: "Unauthorized" });
  });

  test("an admin, a triage account and the clinician on the case get the case's facts", async () => {
    for (const who of [admin, triage, onCase]) {
      const r = await ask(who, factsPath());
      expect({ who: who.email, status: r.status }).toEqual({ who: who.email, status: 200 });
      expect(factsOf(r)?.facts.chartingBy).toBe("James Whitfield");
      expect(Number.isNaN(Date.parse(r.body.readAt))).toBe(false);
    }
  });

  test("a case whose facts are answered is written to the record of chart access; a case left out is not", async () => {
    const rows = async (who: UserSession) =>
      (await one<{ n: number }>("select count(*)::int as n from chart_access_log where patient_id = $1 and user_id = $2", [patientId, who.userId])).n;
    // The triage account has asked only for the facts so far (the test above): that is a read
    // of this chart, written as the record's own route writes one.
    expect(triageRowsAtStart).toBe(0);
    const once = await rows(triage);
    expect(once).toBeGreaterThan(0);
    // Asked again within the record's repeat window: no second row.
    expect(factsOf(await ask(triage, factsPath()))).not.toBeNull();
    expect(await rows(triage)).toBe(once);
    // The clinician the chart rule refuses is left out, and nothing is written for them.
    expect(factsOf(await ask(closed, factsPath()))).toBeNull();
    expect(await rows(closed)).toBe(0);
  });

  test("a clinician who cannot open the chart gets the list's row and no facts for it", async () => {
    // The row is theirs to read, as before: they are on the mission.
    const list = await ask(closed, listPath());
    expect(list.status).toBe(200);
    expect(list.body.cases.map((c: { id: string }) => c.id)).toContain(caseId);
    expect(list.body.cases.find((c: { id: string }) => c.id === caseId).status).toBe("running");
    // The record is not: the same answer as for a case that does not exist.
    expect((await ask(closed, recordPath())).status).toBe(404);
    const r = await ask(closed, factsPath());
    expect(r.status).toBe(200);
    expect(factsOf(r)).toBeNull();
  });

  // One test per fact: the caller who may open the record gets it, and the answer for the caller
  // who may not holds neither the case nor the fact's value.
  const FACTS: Array<[string, (f: ListFacts) => unknown, unknown, (f: ListFacts) => string[]]> = [
    ["the time since the charted anesthesia start", (f) => [f.startedAt, /^4\d min$/.test(f.sinceStart ?? "")], () => [startedStep, true], (f) => [f.startedAt!, "sinceStart"]],
    ["who is charting", (f) => f.chartingBy, "James Whitfield", (f) => [f.chartingBy!, "chartingBy"]],
    ["the count of Missing lines", (f) => typeof f.missingCount, "number", () => ["missingCount"]],
    ["the ASA class", (f) => f.asa, "IV", () => ['"asa"']],
    ["the last round with its age", (f) => [f.lastRound?.text, /^\d+ min ago$/.test(f.lastRound?.age ?? "")], ["118/76 · pulse 72 · SpO2 98", true], (f) => [f.lastRound!.text, "lastRound"]],
  ];
  FACTS.forEach(([name, read, expected, words]) => {
    test(`${name}: answered to someone who may open the record, and not to someone who may not`, async () => {
      const open = factsOf(await ask(onCase, factsPath()))!.facts;
      expect(read(open)).toEqual(typeof expected === "function" ? (expected as () => unknown)() : expected);
      const shut = await ask(closed, factsPath());
      expect(shut.status).toBe(200);
      const text = JSON.stringify(shut.body);
      expect(text).not.toContain(caseId);
      for (const word of words(open)) expect(`${word}: ${text.includes(word)}`).toBe(`${word}: false`);
    });
  });

  test("a case's facts are what the record's own route lets the same caller read, for every caller", async () => {
    const templates = await svc.listTemplates(appDb);
    const drugs = await svc.listDrugs(appDb);
    const assessments = await svc.listEntries(appDb, "anesthesia_assessments", { patientId });
    const typed = await one<{ value: number | null; unit: string | null }>("select weight_value as value, weight_unit as unit from patients where id = $1", [patientId]);
    const weight = chartWeightOf(
      { value: typed.value === null ? null : Number(typed.value), unit: typed.unit },
      (await visits.listObservations(appDb, patientId, {})).filter((o) => o.code === VITAL_SIGNS.weight.code),
    );
    for (const who of [admin, triage, onCase, closed, otherSpace]) {
      const record = await ask(who, recordPath());
      const facts = await ask(who, who === otherSpace ? `/api/anesthesia/list-facts?mine=1&from=${listDay}&to=${listDay}` : factsPath());
      const mine = facts.status === 200 ? factsOf(facts) : null;
      // Facts exactly when the record opens.
      expect({ who: who.email, space: who.demoSpace, facts: mine !== null }).toEqual({ who: who.email, space: who.demoSpace, facts: record.status === 200 });
      if (!mine) continue;
      const expected = listFacts({
        response: record.body as CaseRecordResponse,
        templates,
        drugs,
        patientAssessments: assessments,
        weightKg: weight?.kg ?? null,
        nowMs: Date.parse(facts.body.readAt),
      });
      expect(mine.facts).toEqual(expected);
      expect(mine.lastRoundShown).toBe(true);
      expect(mine.caseStartedAt).toBe((await one<{ at: Date }>("select started_at as at from surgical_cases where id = $1", [caseId])).at.toISOString());
    }
  });

  test("the lead label after the charting person: answered to someone who may open the record, and not to someone who may not", async () => {
    const settings = await import("@/lib/my-cases/settings");
    const { MISSION_ROLE_LABELS } = await import("@firstline/shared/my-cases");
    const label = MISSION_ROLE_LABELS.anesthesia_lead.label;
    const mark = (who: UserSession, role: "planner" | "anesthesia_lead" | "surgical_lead", on: boolean) =>
      settings.setRole({ missionId: amman, userId: who.userId, role, on }, admin);
    // Nobody marked, and a planner: no label.
    expect(factsOf(await ask(onCase, factsPath()))!.chartingLead).toBeNull();
    const before = { list: (await ask(closed, listPath())).body.cases.length, facts: (await ask(closed, factsPath())).body.cases };
    try {
      await mark(onCase, "planner", true);
      expect(factsOf(await ask(admin, factsPath()))!.chartingLead).toBeNull();
      await mark(onCase, "planner", false);
      // The person charting is marked the mission's anesthesia lead.
      await mark(onCase, "anesthesia_lead", true);
      for (const who of [admin, triage, onCase]) expect({ who: who.email, label: factsOf(await ask(who, factsPath()))!.chartingLead }).toEqual({ who: who.email, label });
      // The caller who may not open the record: no case, no label, no word of it.
      const shut = await ask(closed, factsPath());
      expect(shut.status).toBe(200);
      const text = JSON.stringify(shut.body);
      for (const word of [caseId, label, "chartingLead"]) expect(`${word}: ${text.includes(word)}`).toBe(`${word}: false`);
      // A label decides nothing: a lead's marker of the caller's own opens no record and no facts.
      await mark(closed, "surgical_lead", true);
      expect((await ask(closed, recordPath())).status).toBe(404);
      expect((await ask(closed, factsPath())).body.cases).toEqual(before.facts);
      expect((await ask(closed, listPath())).body.cases.length).toBe(before.list);
      // And everyone else's facts are the same with the label as without it.
      const withLabel = factsOf(await ask(triage, factsPath()))!;
      await mark(onCase, "anesthesia_lead", false);
      const without = factsOf(await ask(triage, factsPath()))!;
      expect({ ...withLabel.facts, lastRound: withLabel.facts.lastRound?.text, sinceStartMs: 0, sinceStart: "" }).toEqual({ ...without.facts, lastRound: without.facts.lastRound?.text, sinceStartMs: 0, sinceStart: "" });
      expect(without.chartingLead).toBeNull();
    } finally {
      await mark(onCase, "planner", false);
      await mark(onCase, "anesthesia_lead", false);
      await mark(closed, "surgical_lead", false);
    }
  });

  test("the airway tick: answered to someone who may open the record when it was answered yes, and not to someone who may not", async () => {
    const { keyFacts } = await import("@firstline/shared/anesthesia");
    const actor = { id: onCase.userId, name: "James Whitfield" };
    const assess = async (minutesAgo: number, airway: Record<string, string>) => {
      const at = new Date(Date.now() - minutesAgo * MINUTE).toISOString();
      await svc.createEntry(appDb, "anesthesia_assessments", entry("anesthesia_assessments", { patientId, caseId, happenedAt: at, enteredAt: at, asaClass: 4, airway }), actor);
    };
    // The assessment so far has no answer for the tick: nothing is said.
    expect(factsOf(await ask(onCase, factsPath()))!.airway).toBeNull();
    // Answered no, with findings beside it: still nothing. The tick is read, never worked out.
    await assess(30, { expected_difficult: "no", mallampati: "4", mouth_opening: "limited" });
    expect(factsOf(await ask(onCase, factsPath()))!.airway).toBeNull();
    // Answered yes on a newer assessment.
    await assess(10, { expected_difficult: "yes" });
    for (const who of [admin, triage, onCase]) {
      const mine = factsOf(await ask(who, factsPath()))!;
      expect({ who: who.email, airway: mine.airway }).toEqual({ who: who.email, airway: "Airway expected to be difficult" });
      // The same words as the chart's key facts line for the assessment the record's route gives.
      const record = (await ask(who, recordPath())).body as CaseRecordResponse;
      const newest = [...record.assessments].sort((a, b) => b.happenedAt.localeCompare(a.happenedAt))[0];
      expect(keyFacts([newest]).line.split(" · ")).toContain(mine.airway!);
      expect(mine.facts.asa).toBe("IV");
    }
    const shut = await ask(closed, factsPath());
    expect(shut.status).toBe(200);
    const text = JSON.stringify(shut.body);
    for (const word of [caseId, "Airway expected", "airway"]) expect(`${word}: ${text.includes(word)}`).toBe(`${word}: false`);
  });

  test("someone signed in to another demo space gets nothing of this case, by either route", async () => {
    expect((await ask(otherSpace, recordPath())).status).toBe(404);
    const mine = await ask(otherSpace, `/api/anesthesia/list-facts?mine=1&from=${listDay}&to=${listDay}`);
    expect(mine.status).toBe(200);
    expect(mine.body.cases).toEqual([]);
    const byMission = await ask(otherSpace, factsPath());
    expect(JSON.stringify(byMission.body)).not.toContain(caseId);
  });

  test("a mission's list the caller may not read is refused as the list itself refuses it", async () => {
    const stranger = await sessionOf("huda@demo.firstline.local");
    expect(await membership.isMissionMember(appDb, stranger.userId, amman)).toBe(false);
    const list = await ask(stranger, listPath());
    const facts = await ask(stranger, factsPath());
    expect(list.status).toBe(404);
    expect(facts).toEqual(list);
  });

  test("my own cases (mine=1): the facts of the cases I am on", async () => {
    const mine = await ask(onCase, `/api/anesthesia/list-facts?mine=1&from=${listDay}&to=${listDay}`);
    expect(mine.status).toBe(200);
    expect(factsOf(mine)?.facts.asa).toBe("IV");
    const notOn = await ask(closed, `/api/anesthesia/list-facts?mine=1&from=${listDay}&to=${listDay}`);
    expect(factsOf(notOn)).toBeNull();
  });

  test("only running and recovering cases are answered", async () => {
    const r = await ask(admin, factsPath());
    const statuses = await q<{ id: string; status: string }>("select id, status from surgical_cases where id = any($1::uuid[])", [r.body.cases.map((c: { caseId: string }) => c.caseId)]);
    expect(statuses.length).toBe(r.body.cases.length);
    for (const s of statuses) expect(["running", "recovery"]).toContain(s.status);
  });

  test("the mission's setting leaves the last round out of the answer, and nothing else", async () => {
    const withRound = factsOf(await ask(onCase, factsPath()))!;
    await pool.query(
      "insert into mission_anesthesia_settings (mission_id, scope_key, list_last_round, updated_by_name) values ($1::uuid, $2, false, 'list facts test')",
      [amman, amman],
    );
    try {
      const without = factsOf(await ask(onCase, factsPath()))!;
      expect(without.lastRoundShown).toBe(false);
      expect(without.facts.lastRound).toBeNull();
      expect(JSON.stringify(without)).not.toContain("118/76");
      expect({ ...without.facts, lastRound: null, sinceStart: "", sinceStartMs: 0 }).toEqual({ ...withRound.facts, lastRound: null, sinceStart: "", sinceStartMs: 0 });
    } finally {
      await pool.query("delete from mission_anesthesia_settings where updated_by_name = 'list facts test'");
    }
    expect(factsOf(await ask(onCase, factsPath()))!.facts.lastRound?.text).toBe("118/76 · pulse 72 · SpO2 98");
  });

  test("the settings page's own save and the line agree: the switch off takes the last round off the line, on brings it back", async () => {
    const { readSettingsDraft, settingsDraftOf, listFactsLineText } = await import("@firstline/shared/anesthesia");
    const { NextRequest } = await import("next/server");
    const route = await import("@/app/api/anesthesia/mission-settings/route");
    /** What the page does on Save: the draft against what is in force, sent as its client sends it (settingsApi.ts). */
    const save = async (who: UserSession, listLastRound: boolean) => {
      current = who;
      const inForce = (await (await route.GET(new NextRequest(`http://localhost:3456/api/anesthesia/mission-settings?missionId=${amman}`))).json()).settings;
      const read = readSettingsDraft({ ...settingsDraftOf(inForce), listLastRound }, inForce);
      if (!read.ok) throw new Error(read.errors.join(" "));
      const res = await route.PUT(
        new NextRequest("http://localhost:3456/api/anesthesia/mission-settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ missionId: amman, ...read.input }),
        }),
      );
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    const lineOf = async (who: UserSession) => {
      const answer = await ask(who, factsPath());
      const mine = factsOf(answer)!;
      return { mine, line: listFactsLineText({ entry: mine, readAtMs: Date.parse(answer.body.readAt) }) };
    };
    const before = await lineOf(onCase);
    expect(before.line).toContain("118/76 · pulse 72 · SpO2 98");
    try {
      const off = await save(admin, false);
      expect({ status: off.status, stored: off.body?.settings?.listLastRound }).toEqual({ status: 200, stored: false });
      for (const who of [admin, triage, onCase]) {
        const now = await lineOf(who);
        expect(now.mine.lastRoundShown).toBe(false);
        expect(now.mine.facts.lastRound).toBeNull();
        expect(now.line).not.toContain("118/76");
        expect(now.line).not.toContain("ago");
        // The rest of the line stays: who is charting and what is missing.
        expect(now.line).toContain("charting");
        expect(now.line).toContain("missing");
      }
      const on = await save(admin, true);
      expect({ status: on.status, stored: on.body?.settings?.listLastRound }).toEqual({ status: 200, stored: true });
      expect((await lineOf(onCase)).line).toContain("118/76 · pulse 72 · SpO2 98");
      // Someone who may not change the settings changes nothing on the line either.
      const refused = await save(closed, false);
      expect(refused.status).toBe(403);
      expect((await lineOf(onCase)).mine.lastRoundShown).toBe(true);
    } finally {
      await pool.query("delete from mission_anesthesia_settings where scope_key = $1 and demo_space is null", [amman]);
    }
    expect((await lineOf(onCase)).line).toContain("118/76 · pulse 72 · SpO2 98");
  });

  test("the feature off: no case is answered to anyone", async () => {
    await setFeature(false);
    try {
      for (const who of [admin, triage, onCase, closed]) {
        const r = await ask(who, factsPath());
        expect(r.status).toBe(200);
        expect(r.body.cases).toEqual([]);
      }
      // Not even a mission's name is checked: a stranger gets the same empty answer.
      const stranger = await sessionOf("huda@demo.firstline.local");
      expect((await ask(stranger, factsPath())).body.cases).toEqual([]);
    } finally {
      await setFeature(true);
    }
    expect(factsOf(await ask(onCase, factsPath()))).not.toBeNull();
  });
});
