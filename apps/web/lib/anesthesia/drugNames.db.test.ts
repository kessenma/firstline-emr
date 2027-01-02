// Names to tick for a mission's drugs sheet against a real Postgres (docs/features/anesthesia/
// drugs-on-a-mission, phase DR4): who GET /api/anesthesia/drug-names answers, caller by caller
// and for both choices of who keeps the sheet (the people who keep it, and nobody else: a
// member who only reads the sheet is refused as the sheet's own save refuses them); what each
// of the three lists holds; that the read stores nothing; and that a ticked name reaches the
// sheet only through the sheet's own save, which asks who keeps it.
//
// The routes are the real ones, run with a session handed to them. Every person, mission,
// patient, case and dose is made up here. The drugs are not drugs ("Testdrug Keyed"), and every
// number is a test value.
//
// Runs only when DRUG_NAMES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   DRUG_NAMES_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/drugNames.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { DRUG_LIST, SHEET_KEEP_REFUSED_MESSAGE, TEMPLATES, type DrugNameOffer, type DrugNamesResponse, type DrugSheetResponse, type SheetKeepers } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { tickedNameSave } from "@/components/anesthesia-drugs/addNames";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.DRUG_NAMES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const NAMES = "http://localhost:3456/api/anesthesia/drug-names";
const SHEET = "http://localhost:3456/api/anesthesia/drug-sheet";
const DEVICE = "drug-names-test";
const AUTHOR = "Quill Testauthor";
// Test values no answer may carry: the amounts of the made-up doses.
const AMOUNTS = ["7391", "0.4173", "8264"];

describe.skipIf(!url)("names to tick for a drugs sheet on a scratch database", () => {
  let pool: Pool;
  let appDb: typeof import("@/db").db;
  let membership: typeof import("@/lib/missions/membership");
  let assign: typeof import("@/lib/specialties/assign");
  let route: typeof import("@/app/api/anesthesia/drug-names/route");
  let sheetRoute: typeof import("@/app/api/anesthesia/drug-sheet/route");
  let settingsRoute: typeof import("@/app/api/anesthesia/mission-settings/route");
  let current: UserSession | null = null;
  const stand = dalStandIn(() => current);
  let flagBefore: boolean | null;
  const tag = randomUUID().slice(0, 8);
  const space = randomUUID();
  const A = { id: "", name: `Made-up Names Mission A ${tag}` };
  const B = { id: "", name: `Made-up Names Mission B ${tag}` };
  const C = { id: "", name: `Made-up Names Mission C ${tag}` }; // completed, with members
  const E1 = { id: "", name: `Made-up Earlier Mission One ${tag}` }; // completed
  const E2 = { id: "", name: `Made-up Earlier Mission Two ${tag}` }; // completed
  const P = { id: "", name: `Made-up Running Mission ${tag}` }; // active: its records are not read
  const people: Record<string, UserSession> = {};
  const made: { patients: string[]; cases: string[] } = { patients: [], cases: [] };
  const ANESTHESIA = "Anesthesia";
  const SPINE = "Spine";
  const KEY = `zz_keyed_${tag}`;
  const KEYED = `Testdrug Keyed ${tag}`;
  const TYPED = `Testdrug Typed ${tag}`;
  const typedLower = `testdrug typed ${tag}`;
  const OWN_C = `Testdrug Own C ${tag}`;
  const STRUCK = `Testdrug Struck ${tag}`;
  const RUNNING = `Testdrug Running Only ${tag}`;
  const IN_SPACE = `Testdrug Space Only ${tag}`;

  const q = async <T,>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[];
  const one = async <T,>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
  const setFeature = (on: boolean) =>
    pool.query("insert into org_feature_flags (key, enabled) values ($1, $2) on conflict (key) do update set enabled = excluded.enabled", [ANESTHESIA_RECORD_FEATURE, on]);

  async function person(name: string, options: { type?: string; admin?: boolean; specialties?: string[]; space?: string | null } = {}): Promise<UserSession> {
    const type = options.type ?? CLINICIAN;
    const email = `zz-names-${name}-${tag}@example.test`;
    const row = await one<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, demo_space) values ($1, 'Made-up', $2, $3, true, $4) returning id`,
      [email, name, type, options.space ?? null],
    );
    if (options.specialties?.length) expect((await assign.assignPersonSpecialties(appDb, row.id, options.specialties)).ok).toBe(true);
    if (options.admin) {
      await q(`insert into admins (user_id, first_name, last_name, email, demo_space) values ($1, 'Made-up', $2, $3, $4)`, [row.id, name, email, options.space ?? null]);
    }
    const session: UserSession = {
      isAuth: true,
      userId: row.id,
      email,
      accountType: type,
      isAdmin: options.admin === true,
      doctorSpecialty: options.specialties ?? [],
      firstName: "Made-up",
      lastName: name,
      demoSpace: options.space ?? null,
    };
    people[name] = session;
    return session;
  }
  const mission = async (m: { id: string; name: string }, status: "active" | "completed" = "active") => {
    m.id = (await one<{ id: string }>(`insert into missions (name, country, status) values ($1, 'Made-up land', $2) returning id`, [m.name, status])).id;
  };
  const join = (who: UserSession, m: { id: string }) => membership.addMember(appDb, { userId: who.userId, missionId: m.id, how: "admin" });
  const leave = (who: UserSession, m: { id: string }) => membership.removeMember(appDb, { userId: who.userId, missionId: m.id });
  const marker = (who: UserSession, m: { id: string }, role: string, inSpace: string | null = null) =>
    q(`insert into mission_roles (mission_id, scope_key, user_id, role, demo_space) values ($1::uuid, $1::text, $2, $3, $4)`, [m.id, who.userId, role, inSpace]);

  /** A made-up patient with one signed case on a mission, and the doses its record holds. */
  async function record(m: { id: string }, doses: { drug: string; key?: string; amount: string; unit: string; struck?: boolean }[], inSpace: string | null = null) {
    const patient = await one<{ id: string }>("insert into patients (first_name, last_name, gender, mission_id, demo_space) values ('Zed', 'Nobody', 'Female', $1, $2) returning id", [m.id, inSpace]);
    made.patients.push(patient.id);
    const caseId = randomUUID();
    await q(
      `insert into surgical_cases (id, patient_id, mission_id, operation, status, created_at, created_by_name, device_id)
       values ($1, $2, $3, 'Made-up operation', 'signed', now(), $4, $5)`,
      [caseId, patient.id, m.id, AUTHOR, DEVICE],
    );
    made.cases.push(caseId);
    for (const d of doses) {
      await q(
        `insert into case_doses (id, case_id, patient_id, happened_at, entered_at, author_name, device_id, drug, drug_key, dose, unit, status)
         values ($1, $2, $3, now(), now(), $4, $5, $6, $7, $8::numeric, $9, $10)`,
        [randomUUID(), caseId, patient.id, AUTHOR, DEVICE, d.drug, d.key ?? null, d.amount, d.unit, d.struck ? "entered_in_error" : "final"],
      );
    }
  }

  type Answer<T = any> = { status: number; body: T };
  async function names(who: UserSession | null, query: string): Promise<Answer> {
    current = who;
    const res = await route.GET(new NextRequest(`${NAMES}${query}`));
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  const namesOf = async (who: UserSession, m: { id: string }): Promise<DrugNamesResponse> => {
    const r = await names(who, `?missionId=${m.id}`);
    expect(r.status).toBe(200);
    return r.body;
  };
  async function sheet(who: UserSession | null, query: string): Promise<Answer> {
    current = who;
    const res = await sheetRoute.GET(new NextRequest(`${SHEET}${query}`));
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  async function send(who: UserSession | null, method: "PUT" | "POST", body: unknown): Promise<Answer> {
    current = who;
    const res = await sheetRoute[method](new NextRequest(SHEET, { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  async function setKeepers(m: { id: string }, keepers: SheetKeepers): Promise<number> {
    current = people.admin;
    const res = await settingsRoute.PUT(
      new NextRequest("http://localhost:3456/api/anesthesia/mission-settings", { method: "PUT", body: JSON.stringify({ missionId: m.id, sheetKeepers: keepers }), headers: { "content-type": "application/json" } }),
    );
    return res.status;
  }
  const sheetCounts = async () =>
    one<{ rows: number; changes: number }>("select (select count(*)::int from mission_drug_sheet_rows) as rows, (select count(*)::int from mission_drug_sheet_changes) as changes");
  const mine = (body: DrugNamesResponse) => body.earlier.names.filter((n) => n.name.toLowerCase().includes(tag));

  beforeAll(async () => {
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    mock.module("@/lib/dal", () => stand.module);
    pool = new Pool({ connectionString: url, max: 3 });
    appDb = (await import("@/db")).db;
    membership = await import("@/lib/missions/membership");
    assign = await import("@/lib/specialties/assign");
    route = await import("@/app/api/anesthesia/drug-names/route");
    sheetRoute = await import("@/app/api/anesthesia/drug-sheet/route");
    settingsRoute = await import("@/app/api/anesthesia/mission-settings/route");

    flagBefore = (await q<{ enabled: boolean }>("select enabled from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]))[0]?.enabled ?? null;
    await setFeature(true);
    // Anesthesia is a specialty of a field a new server has not switched on.
    await q(`update specialty_fields set in_use = true where id in (select field_id from specialties where name = $1)`, [ANESTHESIA]);

    await mission(A);
    await mission(B);
    await mission(C, "completed");
    await mission(E1, "completed");
    await mission(E2, "completed");
    await mission(P);

    await person("admin", { type: TRIAGE, admin: true }); // an admin who is on no mission
    await person("lead", { specialties: [SPINE] }); // A's head of anesthesia: the marker, a member
    await person("leadB", { specialties: [ANESTHESIA] }); // head of anesthesia of another mission
    await person("anes", { specialties: [ANESTHESIA] }); // holds Anesthesia, on A
    await person("surgeon", { specialties: [SPINE] }); // on A, holds no Anesthesia
    await person("planner"); // on A with a planner's marker
    await person("triage", { type: TRIAGE }); // a triage account on A
    await person("outsider", { specialties: [ANESTHESIA] }); // on no mission
    await person("exLead"); // marked on A, then gone from it
    await person("leadC"); // marked and a member of the completed mission
    await person("anesC", { specialties: [ANESTHESIA] }); // holds Anesthesia, on the completed mission
    await person("visitor", { space }); // a demo visitor's own account, on A in their space
    await person("visitorReader", { space }); // another account of the same visitor's space, on A

    for (const name of ["lead", "anes", "surgeon", "planner", "triage", "exLead", "visitor", "visitorReader"]) await join(people[name], A);
    await join(people.leadB, B);
    await join(people.leadC, C);
    await join(people.anesC, C);
    await marker(people.lead, A, "anesthesia_lead");
    await marker(people.leadB, B, "anesthesia_lead");
    await marker(people.planner, A, "planner");
    await marker(people.exLead, A, "anesthesia_lead");
    await leave(people.exLead, A);
    await marker(people.leadC, C, "anesthesia_lead");
    await marker(people.visitor, A, "anesthesia_lead", space);

    // What the records of the missions hold. One drug in two units is two lines of "used" and one name.
    await record(E1, [
      { drug: KEYED, key: KEY, amount: AMOUNTS[0], unit: "mg" },
      { drug: KEYED, key: KEY, amount: AMOUNTS[1], unit: "ml" },
      { drug: TYPED, amount: AMOUNTS[2], unit: "mg" },
      { drug: STRUCK, amount: AMOUNTS[0], unit: "mg", struck: true },
    ]);
    await record(E2, [
      { drug: KEYED, key: KEY, amount: AMOUNTS[2], unit: "mg" },
      { drug: typedLower, amount: AMOUNTS[1], unit: "mg" },
    ]);
    await record(C, [{ drug: OWN_C, amount: AMOUNTS[0], unit: "mg" }]);
    await record(P, [{ drug: RUNNING, amount: AMOUNTS[0], unit: "mg" }]);
    await record(E1, [{ drug: IN_SPACE, amount: AMOUNTS[2], unit: "mg" }], space);
  });

  afterAll(async () => {
    current = null;
    const userIds = Object.values(people).map((p) => p.userId);
    const missionIds = [A.id, B.id, C.id, E1.id, E2.id, P.id].filter(Boolean);
    await q(`delete from case_doses where case_id = any($1::uuid[])`, [made.cases]);
    await q(`delete from surgical_cases where id = any($1::uuid[])`, [made.cases]);
    await q(`delete from patients where id = any($1::uuid[])`, [made.patients]);
    await q(`delete from mission_roles where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from mission_anesthesia_settings where mission_id = any($1::uuid[])`, [missionIds]);
    await q(`delete from team_members where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from missions where id = any($1::uuid[])`, [missionIds]);
    await q(`delete from admins where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from users where id = any($1::uuid[])`, [userIds]);
    if (flagBefore === null) await pool.query("delete from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]);
    else await setFeature(flagBefore);
    stand.handOver();
    await pool.end();
  });

  // ── Who gets an answer ─────────────────────────────────────────────────────────────────

  test("signed out: 401, before anything is read", async () => {
    const r = await names(null, `?missionId=${A.id}`);
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: "Unauthorized" });
  });

  test("the record switched off: 403 for every caller", async () => {
    await setFeature(false);
    try {
      for (const who of [people.admin, people.lead, people.surgeon, people.outsider]) {
        const r = await names(who, `?missionId=${A.id}`);
        expect({ status: r.status, code: r.body?.code }).toEqual({ status: 403, code: "feature_off" });
      }
    } finally {
      await setFeature(true);
    }
  });

  /**
   * What the route answers each caller on mission A (or on the completed mission C), for each
   * choice of who keeps the sheet: the lists (200) for someone who keeps it, the save's own
   * refusal (403) for someone who reads it and does not, an unknown mission (404) for anyone else.
   */
  type Get = 200 | 403 | 404;
  const CALLERS: { who: string; on?: "C"; lead: Get; staff: Get }[] = [
    { who: "admin", lead: 200, staff: 200 },
    { who: "lead", lead: 200, staff: 200 },
    { who: "leadB", lead: 404, staff: 404 },
    // Holds Anesthesia: keeps the sheet only when the mission's setting says so.
    { who: "anes", lead: 403, staff: 200 },
    { who: "surgeon", lead: 403, staff: 403 },
    { who: "planner", lead: 403, staff: 403 },
    { who: "triage", lead: 403, staff: 403 },
    { who: "outsider", lead: 404, staff: 404 },
    { who: "exLead", lead: 404, staff: 404 },
    // A demo visitor marked head of anesthesia in their own space, and another account of that space.
    { who: "visitor", lead: 200, staff: 200 },
    { who: "visitorReader", lead: 403, staff: 403 },
    // A completed mission: its members still read the sheet; only an admin still keeps it.
    { who: "admin", on: "C", lead: 200, staff: 200 },
    { who: "leadC", on: "C", lead: 403, staff: 403 },
    { who: "anesC", on: "C", lead: 403, staff: 403 },
    { who: "lead", on: "C", lead: 404, staff: 404 },
  ];

  for (const keepers of ["lead", "anesthesia_staff"] as const) {
    test(`keepers = ${keepers}: the names go to exactly the callers the sheet names as keepers; a reader gets the save's refusal, an outsider an unknown mission`, async () => {
      expect(await setKeepers(A, keepers)).toBe(200);
      expect(await setKeepers(C, keepers)).toBe(200);
      const unknown = await names(people.outsider, `?missionId=${randomUUID()}`);
      expect(unknown.status).toBe(404);
      // What the sheet's own save says to someone who reads the sheet and does not keep it.
      const refused = await send(people.surgeon, "PUT", { missionId: A.id, add: { name: `Testdrug Refused ${keepers} ${tag}` } });
      expect(refused).toEqual({ status: 403, body: { error: SHEET_KEEP_REFUSED_MESSAGE, code: "not_allowed" } });
      const seen: unknown[] = [];
      const expected: unknown[] = [];
      for (const c of CALLERS) {
        const m = c.on === "C" ? C : A;
        const who = people[c.who];
        const want = keepers === "lead" ? c.lead : c.staff;
        const read = await names(who, `?missionId=${m.id}`);
        const theSheet = await sheet(who, `?missionId=${m.id}`);
        const row = `${c.who} on ${c.on ?? "A"}`;
        seen.push({
          row,
          names: read.status,
          // What the sheet's own answer says of this caller: not there, a reader, or a keeper.
          sheet: theSheet.status !== 200 ? "not there" : theSheet.body.may.includes("keep") ? "keeps" : "reads",
          lists: read.status === 200 ? Object.keys(read.body).sort() : null,
        });
        expected.push({ row, names: want, sheet: want === 404 ? "not there" : want === 200 ? "keeps" : "reads", lists: want === 200 ? ["earlier", "list", "templates"] : null });
        // Letter for letter: the answer of a mission that is not there, or the save's refusal.
        if (want === 404) expect(read.body).toEqual(unknown.body);
        if (want === 403) expect(read.body).toEqual(refused.body);
      }
      expect(seen).toEqual(expected);
    });
  }

  test("a member who only reads the sheet is refused as the sheet's save refuses them, and is sent no name", async () => {
    expect(await setKeepers(A, "lead")).toBe(200);
    for (const who of [people.surgeon, people.anes, people.planner, people.triage]) {
      // They read the sheet, and the sheet's answer lists no move for them.
      const theSheet = await sheet(who, `?missionId=${A.id}`);
      expect({ status: theSheet.status, may: theSheet.body?.may }).toEqual({ status: 200, may: [] });
      const save = await send(who, "PUT", { missionId: A.id, add: { name: `Testdrug Reader ${who.lastName} ${tag}` } });
      const read = await names(who, `?missionId=${A.id}`);
      // The same status, the same sentence, the same code.
      expect(read).toEqual(save);
      expect(read).toEqual({ status: 403, body: { error: SHEET_KEEP_REFUSED_MESSAGE, code: "not_allowed" } });
      // Nothing of the lists is in the refusal: no drug of the list, no template, no name from a record.
      expect(Object.keys(read.body).sort()).toEqual(["code", "error"]);
      for (const word of [KEYED, TYPED, OWN_C, DRUG_LIST[0].name, TEMPLATES[0].name]) expect(JSON.stringify(read.body)).not.toContain(word);
    }
  });

  test("the organization's own sheet, an address that names no mission, and a session in a space its account is not of", async () => {
    const unknown = await names(people.outsider, `?missionId=${randomUUID()}`);
    const bad = await names(people.surgeon, "?missionId=not-a-mission");
    expect({ status: bad.status, body: bad.body }).toEqual({ status: 404, body: unknown.body });
    // The organization's own sheet: the lists for whoever the sheet names as a keeper, the refusal for its other readers.
    for (const who of [people.surgeon, people.admin, people.outsider]) {
      for (const query of ["?missionId=org", ""]) {
        const theSheet = await sheet(who, query);
        const want = theSheet.status !== 200 ? 404 : theSheet.body.may.includes("keep") ? 200 : 403;
        expect({ who: who.lastName, query, status: (await names(who, query)).status }).toEqual({ who: who.lastName, query, status: want });
      }
    }
    expect((await names(people.admin, "?missionId=org")).status).toBe(200);
    expect((await names(people.surgeon, "?missionId=org")).status).toBe(403);
    for (const who of [people.lead, people.admin, people.visitor]) {
      const elsewhere = { ...who, demoSpace: randomUUID() };
      const r = await names(elsewhere, `?missionId=${A.id}`);
      expect({ status: r.status, body: r.body }).toEqual({ status: 404, body: unknown.body });
    }
  });

  test("the route answers a read and nothing else, and a read stores nothing", async () => {
    expect(Object.keys(route).filter((k) => ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(k))).toEqual(["GET"]);
    const before = await sheetCounts();
    for (const who of [people.admin, people.lead, people.surgeon, people.visitor, people.outsider]) await names(who, `?missionId=${A.id}`);
    expect(await sheetCounts()).toEqual(before);
  });

  // ── The three lists ────────────────────────────────────────────────────────────────────

  test("the first list is the drug list in use, line for line what Start from the drug list writes; a drug switched off is left out", async () => {
    const line = (o: DrugNameOffer) => JSON.stringify([o.drugKey, o.name, o.strength]);
    // The list in use before anything is added here: the organization's rows, else the built-in list.
    const before = await namesOf(people.lead, A);
    const own = await q<{ key: string }>("select key from drug_list");
    if (own.length === 0) expect(before.list.map(line)).toEqual(DRUG_LIST.map((d) => JSON.stringify([d.key, d.name, null])));
    const ON = `zz_on_${tag}`;
    const OFF = `zz_off_${tag}`;
    await q(
      `insert into drug_list (key, name, strengths, unit, route, active, position) values
         ($1, $2, '["test strength 1%", " test strength 2% ", ""]'::jsonb, 'mg', 'IV', true, 9001),
         ($3, $4, '["test strength 3%"]'::jsonb, 'mg', 'IV', false, 9002)`,
      [ON, `Testdrug Listed ${tag}`, OFF, `Testdrug Switched Off ${tag}`],
    );
    try {
      const body = await namesOf(people.lead, A);
      const listed = body.list.filter((o) => o.drugKey === ON);
      expect(listed).toEqual([
        { drugKey: ON, name: `Testdrug Listed ${tag}`, strength: "test strength 1%" },
        { drugKey: ON, name: `Testdrug Listed ${tag}`, strength: "test strength 2%" },
        { drugKey: ON, name: `Testdrug Listed ${tag}`, strength: null },
      ]);
      // The drug that is switched off is in no line, by its key or by its name.
      expect(body.list.filter((o) => o.drugKey === OFF || o.name.includes("Switched Off"))).toEqual([]);
      // A name is a key, a name and a strength: nothing else is sent about a drug.
      for (const o of body.list) expect(Object.keys(o).sort()).toEqual(["drugKey", "name", "strength"]);
      // The same lines "Start from the drug list" puts on a sheet.
      const started = await send(people.leadB, "POST", { missionId: B.id, fromDrugList: true });
      expect(started.status).toBe(200);
      const rows = (started.body.sheet as DrugSheetResponse).rows.filter((r) => r.drugKey !== null).map(line).sort();
      expect(body.list.map(line).sort()).toEqual(rows);
    } finally {
      await q(`delete from drug_list where key = any($1::text[])`, [[ON, OFF]]);
    }
  });

  test("the second list is the templates in use, each with its drug buttons as names of the drug list; a retired template and a button without a drug name nothing", async () => {
    const before = await namesOf(people.lead, A);
    const ownTemplates = await q<{ key: string }>("select key from case_templates");
    const ownDrugs = await q<{ key: string }>("select key from drug_list");
    if (ownTemplates.length === 0 && ownDrugs.length === 0) {
      expect(before.templates.map((t) => t.key)).toEqual(TEMPLATES.map((t) => t.key));
      const first = before.templates[0];
      expect(first.drugs.map((d) => d.drugKey)).toEqual(TEMPLATES[0].drugButtons.filter((k) => DRUG_LIST.some((d) => d.key === k)));
      for (const t of before.templates) expect(Object.keys(t).sort()).toEqual(["drugs", "key", "name"]);
    }
    const ON = `zz_on_${tag}`;
    const OFF = `zz_off_${tag}`;
    const T = `zz_template_${tag}`;
    await q(
      `insert into drug_list (key, name, strengths, unit, route, active, position) values
         ($1, $2, '["test strength 1%"]'::jsonb, 'mg', 'IV', true, 9001),
         ($3, $4, '[]'::jsonb, 'mg', 'IV', false, 9002)`,
      [ON, `Testdrug Listed ${tag}`, OFF, `Testdrug Switched Off ${tag}`],
    );
    await q(
      `insert into case_templates (key, name, drug_buttons, active, position) values
         ($1, $2, $3::jsonb, true, 9001),
         ($4, $5, $3::jsonb, false, 9002)`,
      [T, `Made-up template ${tag}`, JSON.stringify([ON, OFF, `zz_never_${tag}`, ON]), `${T}_retired`, `Made-up retired template ${tag}`],
    );
    try {
      const body = await namesOf(people.lead, A);
      const template = body.templates.find((t) => t.key === T);
      expect(template).toEqual({ key: T, name: `Made-up template ${tag}`, drugs: [{ drugKey: ON, name: `Testdrug Listed ${tag}`, strength: "test strength 1%" }] });
      expect(body.templates.some((t) => t.key === `${T}_retired`)).toBe(false);
      // A template holds no dose, and the answer carries none of its steps or reminders.
      expect(JSON.stringify(body.templates)).not.toMatch(/steps|reminders|technique|dose/);
    } finally {
      await q(`delete from case_templates where key = any($1::text[])`, [[T, `${T}_retired`]]);
      await q(`delete from drug_list where key = any($1::text[])`, [[ON, OFF]]);
    }
  });

  test("the third list: names the records of completed missions hold and in how many of them, by name, with no amount", async () => {
    const body = await namesOf(people.lead, A);
    expect(mine(body)).toEqual([
      // One drug in two units, on two missions: one name, two missions.
      { drugKey: KEY, name: KEYED, strength: null, missions: 2 },
      { drugKey: null, name: OWN_C, strength: null, missions: 1 },
      // Two spellings are two names.
      { drugKey: null, name: TYPED, strength: null, missions: 1 },
      { drugKey: null, name: typedLower, strength: null, missions: 1 },
    ]);
    // A struck dose, the records of a mission that is not completed, and another space's records name nothing.
    const all = JSON.stringify(body);
    for (const name of [STRUCK, RUNNING, IN_SPACE]) expect(all).not.toContain(name);
    // No amount, no unit of a dose and no count of cases: a name and a number of missions.
    for (const n of body.earlier.names) expect(Object.keys(n).sort()).toEqual(["drugKey", "missions", "name", "strength"]);
    for (const amount of AMOUNTS) expect(all).not.toContain(amount);
    expect(Object.keys(body.earlier).sort()).toEqual(["capped", "missions", "names"]);
    // By name, never by the number of missions.
    const order = body.earlier.names.map((n) => n.name);
    expect(order).toEqual([...order].sort((x, y) => x.localeCompare(y, "en", { sensitivity: "base" }) || (x < y ? -1 : x > y ? 1 : 0)));
    // How many completed missions were read: every completed mission of this server but the sheet's own.
    const completed = (await one<{ n: number }>("select count(*)::int as n from missions where status = 'completed' and id <> $1", [A.id])).n;
    expect({ missions: body.earlier.missions, capped: body.earlier.capped }).toEqual({ missions: Math.min(completed, 50), capped: completed > 50 });
    // No patient, no case and no author is in the answer.
    for (const id of [...made.patients, ...made.cases]) expect(all).not.toContain(id);
    expect(all).not.toContain(AUTHOR);
    expect(all).not.toMatch(/Nobody|Made-up operation/);
  });

  test("the sheet's own mission is not an earlier one; everyone who keeps a sheet gets the same names", async () => {
    // Asked for the completed mission C (by an admin: nobody else keeps its sheet), its own records are left out.
    const onC = await namesOf(people.admin, C);
    expect(mine(onC).map((n) => n.name)).toEqual([KEYED, TYPED, typedLower]);
    const lead = await namesOf(people.lead, A);
    expect(await namesOf(people.admin, A)).toEqual(lead);
    // Someone who holds Anesthesia gets them once the mission's setting makes them a keeper, and not before.
    expect(await setKeepers(A, "lead")).toBe(200);
    expect((await names(people.anes, `?missionId=${A.id}`)).status).toBe(403);
    expect(await setKeepers(A, "anesthesia_staff")).toBe(200);
    try {
      expect(await namesOf(people.anes, A)).toEqual(lead);
      // The setting makes no keeper of a member who does not hold Anesthesia.
      expect((await names(people.surgeon, `?missionId=${A.id}`)).status).toBe(403);
    } finally {
      expect(await setKeepers(A, "lead")).toBe(200);
    }
  });

  test("a demo visitor reads the records of their own space and nobody else's", async () => {
    const own = await namesOf(people.visitor, A);
    expect(mine(own)).toEqual([{ drugKey: null, name: IN_SPACE, strength: null, missions: 1 }]);
    // Another account of the same space that does not keep the sheet is refused, and is sent no name.
    const reader = await names(people.visitorReader, `?missionId=${A.id}`);
    expect(reader).toEqual({ status: 403, body: { error: SHEET_KEEP_REFUSED_MESSAGE, code: "not_allowed" } });
    expect(JSON.stringify(await namesOf(people.lead, A))).not.toContain(IN_SPACE);
  });

  // ── A ticked name reaches the sheet only through the sheet's own save ──────────────────────

  test("a ticked name is saved by the sheet's save: whoever keeps the sheet gets a needed row without a number, a reader is refused and nothing is stored", async () => {
    expect(await setKeepers(A, "lead")).toBe(200);
    const typedAt = new Date(Date.now() - 60_000).toISOString();
    const offer = (who: string): DrugNameOffer => ({ drugKey: null, name: `Testdrug Ticked ${who} ${tag}`, strength: null });
    const seen: unknown[] = [];
    for (const who of ["admin", "lead", "anes", "surgeon", "planner", "triage", "outsider", "exLead"]) {
      const body = tickedNameSave(offer(who), [], typedAt);
      const r = await send(people[who], "PUT", { missionId: A.id, ...body });
      const stored = await q<{ needed: boolean; needed_amount: string | null; amount: string | null; on_site: string; amount_unit: string | null }>(
        "select needed, needed_amount, amount, on_site, amount_unit from mission_drug_sheet_rows where name = $1",
        [offer(who).name],
      );
      seen.push({ who, status: r.status, stored });
    }
    const kept = [{ needed: true, needed_amount: null, amount: null, on_site: "not_known", amount_unit: null }];
    expect(seen).toEqual([
      { who: "admin", status: 200, stored: kept },
      { who: "lead", status: 200, stored: kept },
      { who: "anes", status: 403, stored: [] },
      { who: "surgeon", status: 403, stored: [] },
      { who: "planner", status: 403, stored: [] },
      { who: "triage", status: 403, stored: [] },
      { who: "outsider", status: 404, stored: [] },
      { who: "exLead", status: 404, stored: [] },
    ]);
    // A name already on the sheet, not needed: the tick is put on that row, and no number with it.
    const plain = await send(people.lead, "PUT", { missionId: A.id, add: { name: `Testdrug Plain ${tag}`, strength: null } });
    expect(plain.status).toBe(200);
    const rows = ((await sheet(people.lead, `?missionId=${A.id}`)).body as DrugSheetResponse).rows;
    const tick = tickedNameSave({ drugKey: null, name: `Testdrug Plain ${tag}`, strength: null }, rows, typedAt);
    expect(tick?.rowId).toBe(plain.body.row.id);
    const ticked = await send(people.lead, "PUT", { missionId: A.id, ...tick });
    expect({ status: ticked.status, needed: ticked.body?.row?.needed, neededAmount: ticked.body?.row?.neededAmount, by: ticked.body?.row?.neededByName }).toEqual({ status: 200, needed: true, neededAmount: null, by: "Made-up lead" });
    // Ticked again: the sheet says it is needed already, and nothing is sent.
    const again = ((await sheet(people.lead, `?missionId=${A.id}`)).body as DrugSheetResponse).rows;
    expect(tickedNameSave({ drugKey: null, name: `Testdrug Plain ${tag}`, strength: null }, again, typedAt)).toBeNull();
  });
});
