// A mission's drugs sheet against a real Postgres (docs/features/anesthesia/drugs-on-a-mission,
// phases DR2 and DR2A): who GET, PUT and POST /api/anesthesia/drug-sheet answer, caller by
// caller and for both choices of who keeps the sheet; what a save stores; what two people who
// change the same part get; and that nothing is ever deleted.
//
// The route is the real one, run with a session handed to it. Every person, mission and row is
// made up here. The drugs are not drugs ("Testdrug One"), and a note is plainly a test value.
//
// Runs only when DRUG_SHEET_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   DRUG_SHEET_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/drugSheet.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { DRUG_LIST, type DrugSheetResponse, type DrugSheetRowView, type DrugSheetSaveResponse, type SheetKeepers } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.DRUG_SHEET_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const PATH = "http://localhost:3456/api/anesthesia/drug-sheet";

describe.skipIf(!url)("a mission's drugs sheet on a scratch database", () => {
  let pool: Pool;
  let appDb: typeof import("@/db").db;
  let membership: typeof import("@/lib/missions/membership");
  let assign: typeof import("@/lib/specialties/assign");
  let route: typeof import("@/app/api/anesthesia/drug-sheet/route");
  let settingsRoute: typeof import("@/app/api/anesthesia/mission-settings/route");
  let lib: typeof import("./drugSheet");
  let opener: typeof import("./drugSheetOpen");
  let current: UserSession | null = null;
  const stand = dalStandIn(() => current);
  let flagBefore: boolean | null;
  const tag = randomUUID().slice(0, 8);
  const space = randomUUID();
  const A = { id: "", name: `Made-up Sheet Mission A ${tag}` };
  const B = { id: "", name: `Made-up Sheet Mission B ${tag}` };
  const C = { id: "", name: `Made-up Sheet Mission C ${tag}` };
  const people: Record<string, UserSession> = {};
  const ANESTHESIA = "Anesthesia";
  const SPINE = "Spine";

  const q = async <T,>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[];
  const one = async <T,>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
  const setFeature = (on: boolean) =>
    pool.query("insert into org_feature_flags (key, enabled) values ($1, $2) on conflict (key) do update set enabled = excluded.enabled", [ANESTHESIA_RECORD_FEATURE, on]);

  async function person(name: string, options: { type?: string; admin?: boolean; specialties?: string[]; space?: string | null } = {}): Promise<UserSession> {
    const type = options.type ?? CLINICIAN;
    const email = `zz-sheet-${name}-${tag}@example.test`;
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

  type Answer<T = any> = { status: number; body: T };
  async function get(who: UserSession | null, query: string): Promise<Answer> {
    current = who;
    const res = await route.GET(new NextRequest(`${PATH}${query}`));
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  async function send(who: UserSession | null, method: "PUT" | "POST", body: unknown): Promise<Answer> {
    current = who;
    const res = await route[method](new NextRequest(PATH, { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  const sheetOf = async (who: UserSession, m: { id: string }): Promise<DrugSheetResponse> => {
    const r = await get(who, `?missionId=${m.id}`);
    expect(r.status).toBe(200);
    return r.body;
  };
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  /** Adds a made-up row as this person and answers it. */
  async function addRow(who: UserSession, m: { id: string }, name: string, strength: string | null = null): Promise<DrugSheetRowView> {
    const r = await send(who, "PUT", { missionId: m.id, add: { name, strength } });
    expect({ name, status: r.status }).toEqual({ name, status: 200 });
    return (r.body as DrugSheetSaveResponse).row;
  }
  async function setKeepers(m: { id: string }, keepers: SheetKeepers, who: UserSession = people.admin): Promise<number> {
    current = who;
    const res = await settingsRoute.PUT(
      new NextRequest("http://localhost:3456/api/anesthesia/mission-settings", { method: "PUT", body: JSON.stringify({ missionId: m.id, sheetKeepers: keepers }), headers: { "content-type": "application/json" } }),
    );
    return res.status;
  }
  const historyCount = async (rowId: string) => (await one<{ n: number }>("select count(*)::int as n from mission_drug_sheet_changes where row_id = $1", [rowId])).n;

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
    route = await import("@/app/api/anesthesia/drug-sheet/route");
    settingsRoute = await import("@/app/api/anesthesia/mission-settings/route");
    lib = await import("./drugSheet");
    opener = await import("./drugSheetOpen");

    flagBefore = (await q<{ enabled: boolean }>("select enabled from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]))[0]?.enabled ?? null;
    await setFeature(true);
    // Anesthesia is a specialty of a field a new server has not switched on.
    await q(`update specialty_fields set in_use = true where id in (select field_id from specialties where name = $1)`, [ANESTHESIA]);

    await mission(A);
    await mission(B);
    await mission(C, "completed");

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
  });

  afterAll(async () => {
    current = null;
    const userIds = Object.values(people).map((p) => p.userId);
    const missionIds = [A.id, B.id, C.id].filter(Boolean);
    await q(`delete from mission_roles where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from mission_anesthesia_settings where mission_id = any($1::uuid[])`, [missionIds]);
    await q(`delete from team_members where user_id = any($1::uuid[])`, [userIds]);
    // The sheet's rows and their history go with their mission (the schema's own cascade).
    await q(`delete from missions where id = any($1::uuid[])`, [missionIds]);
    await q(`delete from admins where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from users where id = any($1::uuid[])`, [userIds]);
    if (flagBefore === null) await pool.query("delete from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]);
    else await setFeature(flagBefore);
    stand.handOver();
    await pool.end();
  });

  // ── Who gets an answer ─────────────────────────────────────────────────────────────────

  test("signed out: 401 for every method, before anything is read", async () => {
    for (const r of [await get(null, `?missionId=${A.id}`), await send(null, "PUT", { missionId: A.id, add: { name: "Testdrug Nobody" } }), await send(null, "POST", { missionId: A.id, fromDrugList: true })]) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: "Unauthorized" });
    }
  });

  test("the record switched off: 403 for every method and every caller, and the page is not there", async () => {
    await setFeature(false);
    try {
      for (const who of [people.admin, people.lead, people.outsider]) {
        for (const r of [await get(who, `?missionId=${A.id}`), await send(who, "PUT", { missionId: A.id, add: { name: "Testdrug Off" } }), await send(who, "POST", { missionId: A.id, fromDrugList: true })]) {
          expect({ status: r.status, code: r.body?.code }).toEqual({ status: 403, code: "feature_off" });
        }
      }
      expect(await opener.openDrugSheetPage(A.id, people.lead)).toBeNull();
      expect(await q("select 1 from mission_drug_sheet_rows where name = 'Testdrug Off'")).toEqual([]);
    } finally {
      await setFeature(true);
    }
  });

  /** What each caller gets on mission A (or on the mission named), for each choice of who keeps the sheet. */
  const CALLERS: { who: string; on?: "C"; lead: { read: boolean; may: string[] }; staff: { read: boolean; may: string[] } }[] = [
    { who: "admin", lead: { read: true, may: ["keep", "choose_keepers"] }, staff: { read: true, may: ["keep", "choose_keepers"] } },
    { who: "lead", lead: { read: true, may: ["keep", "choose_keepers"] }, staff: { read: true, may: ["keep", "choose_keepers"] } },
    { who: "leadB", lead: { read: false, may: [] }, staff: { read: false, may: [] } },
    { who: "anes", lead: { read: true, may: [] }, staff: { read: true, may: ["keep"] } },
    { who: "surgeon", lead: { read: true, may: [] }, staff: { read: true, may: [] } },
    { who: "planner", lead: { read: true, may: [] }, staff: { read: true, may: [] } },
    { who: "triage", lead: { read: true, may: [] }, staff: { read: true, may: [] } },
    { who: "outsider", lead: { read: false, may: [] }, staff: { read: false, may: [] } },
    { who: "exLead", lead: { read: false, may: [] }, staff: { read: false, may: [] } },
    // A completed mission: its members still read; only an admin still changes.
    { who: "admin", on: "C", lead: { read: true, may: ["keep", "choose_keepers"] }, staff: { read: true, may: ["keep", "choose_keepers"] } },
    { who: "leadC", on: "C", lead: { read: true, may: [] }, staff: { read: true, may: [] } },
    { who: "anesC", on: "C", lead: { read: true, may: [] }, staff: { read: true, may: [] } },
    { who: "lead", on: "C", lead: { read: false, may: [] }, staff: { read: false, may: [] } },
  ];

  for (const keepers of ["lead", "anesthesia_staff"] as const) {
    test(`keepers = ${keepers}: every caller gets what the rule says, and the answer's list agrees with what a save does`, async () => {
      expect(await setKeepers(A, keepers)).toBe(200);
      expect(await setKeepers(C, keepers)).toBe(200);
      const unknown = await get(people.outsider, `?missionId=${randomUUID()}`);
      expect(unknown.status).toBe(404);
      const seen: unknown[] = [];
      const expected: unknown[] = [];
      for (const c of CALLERS) {
        const m = c.on === "C" ? C : A;
        const want = keepers === "lead" ? c.lead : c.staff;
        const who = people[c.who];
        const read = await get(who, `?missionId=${m.id}`);
        const name = `Testdrug ${c.who} ${c.on ?? "A"} ${keepers}`;
        const save = await send(who, "PUT", { missionId: m.id, add: { name } });
        const fromList = await send(who, "POST", { missionId: m.id, fromDrugList: false });
        const stored = (await q("select 1 from mission_drug_sheet_rows where name = $1", [name])).length;
        const row = `${c.who} on ${c.on ?? "A"}`;
        seen.push({ row, read: read.status, may: read.body?.may ?? null, keepers: read.body?.keepers ?? null, save: save.status, stored, badBody: fromList.status });
        expected.push({
          row,
          read: want.read ? 200 : 404,
          may: want.read ? want.may : null,
          keepers: want.read ? keepers : null,
          // Named in the answer, and the save goes through; not named, and it is refused and nothing is stored.
          save: !want.read ? 404 : want.may.includes("keep") ? 200 : 403,
          stored: want.may.includes("keep") ? 1 : 0,
          badBody: 400,
        });
        // Someone who may not read the mission gets, letter for letter, the answer of a mission that is not there.
        if (!want.read) {
          expect(read.body).toEqual(unknown.body);
          expect(save.body).toEqual(unknown.body);
          expect((await get(who, `?missionId=${m.id}&rowId=${randomUUID()}`)).body).toEqual(unknown.body);
          expect(await opener.openDrugSheetPage(m.id, who)).toBeNull();
        } else {
          expect((await opener.openDrugSheetPage(m.id, who))?.mission).toEqual({ id: m.id, name: m.name });
          if (!want.may.includes("keep")) expect(save.body).toMatchObject({ code: "not_allowed" });
        }
      }
      expect(seen).toEqual(expected);
    });
  }

  test("who keeps the sheet is chosen by an admin or the mission's head of anesthesia, and by nobody else", async () => {
    expect(await setKeepers(A, "anesthesia_staff", people.lead)).toBe(200);
    // Anesthesia staff keep the sheet now; they still cannot choose who keeps it.
    expect((await sheetOf(people.anes, A)).may).toEqual(["keep"]);
    expect(await setKeepers(A, "lead", people.anes)).toBe(403);
    expect(await setKeepers(A, "lead", people.surgeon)).toBe(403);
    expect(await setKeepers(A, "lead", people.leadB)).toBe(404);
    expect((await sheetOf(people.admin, A)).keepers).toBe("anesthesia_staff");
    expect(await setKeepers(A, "lead", people.lead)).toBe(200);
    // The choice is read on every request: the same person's next save is refused.
    expect((await send(people.anes, "PUT", { missionId: A.id, add: { name: "Testdrug After The Choice" } })).status).toBe(403);
  });

  test("the organization's own sheet and an address that names no mission", async () => {
    expect((await get(people.surgeon, "?missionId=not-a-mission")).status).toBe(404);
    const org = await get(people.surgeon, "?missionId=org");
    expect({ status: org.status, mission: org.body?.mission?.id, may: org.body?.may }).toEqual({ status: 200, mission: null, may: [] });
    expect((await get(people.admin, "")).body?.may).toEqual(["keep", "choose_keepers"]);
  });

  // ── What a save stores ─────────────────────────────────────────────────────────────────

  test("a row is what was typed: its parts, who typed each and when, and nothing else", async () => {
    const row = await addRow(people.lead, A, "Testdrug One", "test strength 9%");
    expect(row).toMatchObject({ name: "Testdrug One", strength: "test strength 9%", drugKey: null, onSite: "not_known", needed: false, amount: null, neededAmount: null, amountUnit: null, note: null, listState: "typed", source: "team" });
    const typedAt = at(5);
    const saved = await send(people.lead, "PUT", {
      missionId: A.id,
      rowId: row.id,
      onSite: { onSite: "yes", amountNote: "made-up note, on site", typedAt },
      needed: { needed: true, neededNote: "made-up note, needed", typedAt },
      rest: { note: "made-up row note", typedAt },
    });
    expect(saved.status).toBe(200);
    const after = (saved.body as DrugSheetSaveResponse).row;
    expect(after).toMatchObject({
      onSite: "yes",
      amountNote: "made-up note, on site",
      onSiteByName: "Made-up lead",
      onSiteAt: typedAt,
      needed: true,
      neededNote: "made-up note, needed",
      neededByName: "Made-up lead",
      neededAt: typedAt,
      note: "made-up row note",
      updatedByName: "Made-up lead",
    });
    expect((saved.body as DrugSheetSaveResponse).outcomes.map((o) => `${o.part}:${o.outcome}`).sort()).toEqual(["needed:saved", "on_site:saved", "row:saved"]);
    // No patient, no case, no author of a record: the row's keys are the table's columns and two marks.
    expect(Object.keys(after).sort()).toEqual(
      [
        "amount", "amountNote", "amountUnit", "clashes", "createdAt", "drugKey", "id", "listState", "missionId", "name", "needed", "neededAmount", "neededAt",
        "neededByName", "neededNote", "note", "onSite", "onSiteAt", "onSiteByName", "reportedByName", "scopeKey", "source", "strength", "updatedAt",
        "updatedById", "updatedByName",
      ].sort(),
    );
    // The same parts again change nothing and leave no line.
    const lines = await historyCount(row.id);
    const again = await send(people.lead, "PUT", { missionId: A.id, rowId: row.id, onSite: { onSite: "yes", amountNote: "made-up note, on site", typedAt: at(1) } });
    expect((again.body as DrugSheetSaveResponse).outcomes).toEqual([{ part: "on_site", outcome: "unchanged" }]);
    expect(await historyCount(row.id)).toBe(lines);
    // A member reads exactly what was stored.
    const read = (await sheetOf(people.surgeon, A)).rows.find((r) => r.id === row.id);
    expect(read).toEqual(after);
  });

  test("a body with a field that is not the sheet's is refused whole, and so is a bad value", async () => {
    const row = await addRow(people.lead, A, "Testdrug Refusals");
    const typedAt = at(1);
    const bad: unknown[] = [
      { missionId: A.id, rowId: row.id, onSite: { onSite: "yes", typedAt, dose: "9 test units" } },
      { missionId: A.id, rowId: row.id, onSite: { onSite: "plenty", typedAt } },
      { missionId: A.id, rowId: row.id, onSite: { onSite: "yes", amountNote: "x".repeat(41), typedAt } },
      { missionId: A.id, rowId: row.id, needed: { needed: "perhaps", typedAt } },
      { missionId: A.id, rowId: row.id, needed: { needed: true, neededNote: "x".repeat(41), typedAt } },
      { missionId: A.id, rowId: row.id, rest: { note: "x".repeat(201), typedAt } },
      { missionId: A.id, rowId: row.id, rest: { note: "no time" } },
      { missionId: A.id, rowId: row.id, patientId: randomUUID(), rest: { note: "n", typedAt } },
      { missionId: A.id, rowId: row.id },
      { missionId: A.id, rowId: row.id, add: { name: "Both" }, rest: { note: "n", typedAt } },
      { missionId: A.id, add: { name: "" } },
      { missionId: A.id, add: { name: "Testdrug Long", strength: "x".repeat(81) } },
      { missionId: A.id, rowId: "not-a-uuid", rest: { note: "n", typedAt } },
    ];
    const lines = await historyCount(row.id);
    for (const body of bad) {
      const r = await send(people.lead, "PUT", body);
      expect({ body, status: r.status, code: r.body?.code }).toEqual({ body, status: 400, code: "invalid" });
    }
    expect(await historyCount(row.id)).toBe(lines);
    expect((await sheetOf(people.lead, A)).rows.find((r) => r.id === row.id)).toMatchObject({ onSite: "not_known", needed: false, note: null });
  });

  test("the same drug and strength twice is refused; another strength is another row", async () => {
    await addRow(people.lead, A, "Testdrug Twice", "1 test");
    const again = await send(people.lead, "PUT", { missionId: A.id, add: { name: "Testdrug Twice", strength: "1 test" } });
    expect({ status: again.status, code: again.body?.code }).toEqual({ status: 409, code: "id_conflict" });
    await addRow(people.lead, A, "Testdrug Twice", "2 test");
    await addRow(people.lead, A, "Testdrug Twice");
    const none = await send(people.lead, "PUT", { missionId: A.id, add: { name: "Testdrug Twice" } });
    expect(none.status).toBe(409);
  });

  test("a row of another mission is answered like a row that does not exist", async () => {
    const onB = await addRow(people.leadB, B, "Testdrug On B");
    const typedAt = at(1);
    const unknownRow = await send(people.lead, "PUT", { missionId: A.id, rowId: randomUUID(), rest: { note: "made-up", typedAt } });
    const otherMission = await send(people.lead, "PUT", { missionId: A.id, rowId: onB.id, rest: { note: "made-up", typedAt } });
    expect(unknownRow.status).toBe(404);
    expect({ status: otherMission.status, body: otherMission.body }).toEqual({ status: 404, body: unknownRow.body });
    expect((await get(people.lead, `?missionId=${A.id}&rowId=${onB.id}`)).status).toBe(404);
    expect((await sheetOf(people.leadB, B)).rows.find((r) => r.id === onB.id)?.note).toBeNull();
  });

  // ── Two people, one row (D11) ──────────────────────────────────────────────────────────

  test("two saves on one part: the one typed last is kept, the saver is shown both, and the history has both", async () => {
    const row = await addRow(people.lead, A, "Testdrug Clash");
    const blank = { onSite: "not_known", amountNote: null };
    // The lead and the admin both open the row as it is. The lead saves first.
    const first = await send(people.lead, "PUT", { missionId: A.id, rowId: row.id, onSite: { onSite: "no", amountNote: "made-up, the lead", typedAt: at(10), seen: blank } });
    expect((first.body as DrugSheetSaveResponse).outcomes).toEqual([{ part: "on_site", outcome: "saved", replaced: null }]);
    // The admin typed later, on the row as it was before the lead's save.
    const typedAt = at(4);
    const second = await send(people.admin, "PUT", { missionId: A.id, rowId: row.id, onSite: { onSite: "yes", amountNote: "made-up, the admin", typedAt, seen: blank } });
    const body = second.body as DrugSheetSaveResponse;
    expect(body.row).toMatchObject({ onSite: "yes", amountNote: "made-up, the admin", onSiteByName: "Made-up admin", onSiteAt: typedAt });
    expect(body.outcomes).toEqual([
      { part: "on_site", outcome: "saved", replaced: { values: { onSite: "no", amount: null, amountNote: "made-up, the lead" }, byName: "Made-up lead", at: expect.any(String) } },
    ]);
    // The row says so to everyone who reads it, for a day.
    const read = (await sheetOf(people.surgeon, A)).rows.find((r) => r.id === row.id)!;
    expect(read.clashes).toHaveLength(1);
    expect(read.clashes[0]).toMatchObject({ part: "on_site", kept: true, byName: "Made-up admin", after: { onSite: "yes", amountNote: "made-up, the admin" }, before: { onSite: "no", amountNote: "made-up, the lead", byName: "Made-up lead", unseen: true } });

    // A change typed BEFORE the one that stands arrives last (a device that was offline): it is not kept.
    const late = await send(people.lead, "PUT", { missionId: A.id, rowId: row.id, onSite: { onSite: "not_known", amountNote: "made-up, typed earlier", typedAt: at(7), seen: { onSite: "no", amountNote: "made-up, the lead" } } });
    const lateBody = late.body as DrugSheetSaveResponse;
    expect(lateBody.outcomes).toEqual([
      { part: "on_site", outcome: "not_kept", stands: { values: { onSite: "yes", amount: null, amountNote: "made-up, the admin" }, byName: "Made-up admin", at: typedAt } },
    ]);
    expect(lateBody.row).toMatchObject({ onSite: "yes", amountNote: "made-up, the admin", onSiteByName: "Made-up admin" });

    // The history has all three, newest first, and the one that was not kept says so.
    const history = await get(people.surgeon, `?missionId=${A.id}&rowId=${row.id}`);
    expect(history.status).toBe(200);
    expect(history.body.capped).toBe(false);
    expect(history.body.changes.map((c: any) => [c.part, c.byName, c.kept, c.after?.amountNote ?? c.after?.name])).toEqual([
      ["on_site", "Made-up lead", false, "made-up, typed earlier"],
      ["on_site", "Made-up admin", true, "made-up, the admin"],
      ["on_site", "Made-up lead", true, "made-up, the lead"],
      ["row", "Made-up lead", true, "Testdrug Clash"],
    ]);
    expect((await sheetOf(people.surgeon, A)).rows.find((r) => r.id === row.id)!.clashes).toHaveLength(2);
  });

  test("two saves on different parts of one row: both are kept, and neither is a clash", async () => {
    const row = await addRow(people.lead, A, "Testdrug Two Parts");
    const a = await send(people.lead, "PUT", { missionId: A.id, rowId: row.id, needed: { needed: true, neededNote: "made-up, needed", typedAt: at(6), seen: { needed: false, neededNote: null } } });
    const b = await send(people.admin, "PUT", { missionId: A.id, rowId: row.id, onSite: { onSite: "yes", amountNote: "made-up, on site", typedAt: at(9), seen: { onSite: "not_known", amountNote: null } } });
    expect((a.body as DrugSheetSaveResponse).outcomes).toEqual([{ part: "needed", outcome: "saved", replaced: null }]);
    expect((b.body as DrugSheetSaveResponse).outcomes).toEqual([{ part: "on_site", outcome: "saved", replaced: null }]);
    const read = (await sheetOf(people.surgeon, A)).rows.find((r) => r.id === row.id)!;
    expect(read).toMatchObject({ needed: true, neededNote: "made-up, needed", neededByName: "Made-up lead", onSite: "yes", amountNote: "made-up, on site", onSiteByName: "Made-up admin" });
    expect(read.clashes).toEqual([]);
  });

  test("a time that has not come yet is not believed: the moment it arrived is used, and the history says so", async () => {
    const row = await addRow(people.lead, A, "Testdrug Clock");
    const before = Date.now();
    const saved = await send(people.lead, "PUT", { missionId: A.id, rowId: row.id, needed: { needed: true, typedAt: new Date(before + 3 * 60 * 60_000).toISOString() } });
    const neededAt = Date.parse((saved.body as DrugSheetSaveResponse).row.neededAt!);
    expect(neededAt).toBeGreaterThanOrEqual(before - 1000);
    expect(neededAt).toBeLessThanOrEqual(Date.now() + 1000);
    const [line] = (await get(people.lead, `?missionId=${A.id}&rowId=${row.id}`)).body.changes;
    expect({ part: line.part, typedAt: line.typedAt, kept: line.kept }).toEqual({ part: "needed", typedAt: null, kept: true });
  });

  test("nothing is deleted: the route has no way to remove a row or a line, and the history only grows", async () => {
    expect(Object.keys(route).filter((k) => ["DELETE", "PATCH"].includes(k))).toEqual([]);
    const row = await addRow(people.lead, A, "Testdrug Kept");
    let lines = await historyCount(row.id);
    expect(lines).toBe(1);
    for (const [i, note] of ["made-up one", "made-up two", null].entries()) {
      const r = await send(people.lead, "PUT", { missionId: A.id, rowId: row.id, rest: { note, typedAt: at(3 - i) } });
      expect(r.status).toBe(200);
      expect(await historyCount(row.id)).toBe(++lines);
    }
    // A note that was taken out again is still in the history, with who typed it.
    const history = (await get(people.lead, `?missionId=${A.id}&rowId=${row.id}`)).body.changes;
    expect(history.map((c: any) => c.after?.note ?? null).slice(0, 3)).toEqual([null, "made-up two", "made-up one"]);
    expect(history[0].before).toMatchObject({ note: "made-up two", byName: "Made-up lead" });
  });

  // ── The drug list, a copy, a demo visitor ──────────────────────────────────────────────

  test("Start from the drug list adds every drug of the list in use once, as a name and nothing about it", async () => {
    const own = await q<{ key: string; name: string; active: boolean; strengths: string[] | null }>("select key, name, active, strengths from drug_list");
    const want = own.length > 0 ? own.filter((d) => d.active).flatMap((d) => ((d.strengths ?? []).length > 0 ? d.strengths!.map(() => d.key) : [d.key])) : DRUG_LIST.map((d) => d.key);
    const first = await send(people.leadB, "POST", { missionId: B.id, fromDrugList: true });
    expect(first.status).toBe(200);
    expect(first.body.added).toBe(want.length);
    const fromList = (first.body.sheet as DrugSheetResponse).rows.filter((r) => r.drugKey !== null);
    expect(fromList.map((r) => r.drugKey).sort()).toEqual([...want].sort());
    for (const r of fromList) expect(r).toMatchObject({ onSite: "not_known", needed: false, amount: null, neededAmount: null, amountUnit: null, amountNote: null, neededNote: null, note: null, listState: "listed" });
    // Rows come by name, never by anything typed about them.
    const names = (first.body.sheet as DrugSheetResponse).rows.map((r) => r.name.toLowerCase());
    expect(names).toEqual([...names].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
    const second = await send(people.leadB, "POST", { missionId: B.id, fromDrugList: true });
    expect(second.body.added).toBe(0);
    expect((await send(people.surgeon, "POST", { missionId: A.id, fromDrugList: true })).status).toBe(403);
    expect((await send(people.outsider, "POST", { missionId: A.id, fromDrugList: true })).status).toBe(404);
  });

  test("a copy to another mission keeps what is needed and sets what is on site back to not known", async () => {
    const from = { id: "", name: `Made-up Sheet Source ${tag}` };
    const to = { id: "", name: `Made-up Sheet Target ${tag}` };
    await mission(from);
    await mission(to);
    try {
      const row = await addRow(people.admin, from, "Testdrug Copied", "copy strength");
      const typedAt = at(30);
      await send(people.admin, "PUT", { missionId: from.id, rowId: row.id, onSite: { onSite: "yes", amountNote: "made-up, on site", typedAt }, needed: { needed: true, neededNote: "made-up, needed", typedAt }, rest: { note: "made-up row note", typedAt } });
      const held = await addRow(people.admin, to, "Testdrug Copied", "copy strength");
      await send(people.admin, "PUT", { missionId: to.id, rowId: held.id, rest: { note: "made-up, already here", typedAt } });
      await addRow(people.admin, from, "Testdrug Copied Too");
      // Someone who is on neither mission copies nothing. Someone who reads both sheets and keeps
      // neither copies nothing either: a copy is a change of the target, under the rule of a save.
      expect(await appDb.transaction((tx) => lib.copyDrugSheet(tx, from.id, to.id, people.lead, "Made-up copier"))).toBe(0);
      await join(people.surgeon, from);
      await join(people.surgeon, to);
      expect((await sheetOf(people.surgeon, to)).may).toEqual([]);
      expect(await appDb.transaction((tx) => lib.copyDrugSheet(tx, from.id, to.id, people.surgeon, "Made-up copier"))).toBe(0);
      expect((await sheetOf(people.surgeon, to)).rows.map((r) => r.id)).toEqual([held.id]);
      expect(await appDb.transaction((tx) => lib.copyDrugSheet(tx, from.id, from.id, people.admin, "Made-up copier"))).toBe(0);
      const copied = await appDb.transaction((tx) => lib.copyDrugSheet(tx, from.id, to.id, people.admin, "Made-up copier"));
      expect(copied).toBe(1);
      const rows = (await sheetOf(people.admin, to)).rows;
      // The row the target held is left as it was.
      expect(rows.find((r) => r.id === held.id)).toMatchObject({ note: "made-up, already here", needed: false });
      expect(rows.find((r) => r.name === "Testdrug Copied Too")).toMatchObject({ onSite: "not_known", amountNote: null, onSiteByName: null, onSiteAt: null, needed: false, note: null });
      // A second source row that IS needed: needed is kept, on site is not.
      const other = await addRow(people.admin, from, "Testdrug Copied Needed");
      await send(people.admin, "PUT", { missionId: from.id, rowId: other.id, onSite: { onSite: "yes", amountNote: "made-up, on site", typedAt }, needed: { needed: true, neededNote: "made-up, needed", typedAt } });
      expect(await appDb.transaction((tx) => lib.copyDrugSheet(tx, from.id, to.id, people.admin, "Made-up copier"))).toBe(1);
      const kept = (await sheetOf(people.admin, to)).rows.find((r) => r.name === "Testdrug Copied Needed")!;
      expect(kept).toMatchObject({ onSite: "not_known", amount: null, amountNote: null, onSiteByName: null, onSiteAt: null, needed: true, neededNote: "made-up, needed", neededByName: "Made-up admin", neededAt: typedAt, note: null });
      const [line] = (await get(people.admin, `?missionId=${to.id}&rowId=${kept.id}`)).body.changes;
      expect(line.after).toMatchObject({ name: "Testdrug Copied Needed", copiedFrom: from.name });
      // The source is as it was.
      expect((await sheetOf(people.admin, from)).rows.find((r) => r.id === other.id)).toMatchObject({ onSite: "yes", amountNote: "made-up, on site", needed: true });
    } finally {
      await q(`delete from team_members where mission_id = any($1::uuid[])`, [[from.id, to.id]]);
      await q(`delete from missions where id = any($1::uuid[])`, [[from.id, to.id]]);
    }
  });

  test("a demo visitor keeps a sheet of their own: their rows stay in their space, and nobody else's are theirs", async () => {
    const shared = await addRow(people.lead, A, "Testdrug Shared Clinic");
    const before = await sheetOf(people.visitor, A);
    // The visitor leads A's anesthesia in their own space, and sees no row of the clinic without a space.
    expect(before.may).toEqual(["keep", "choose_keepers"]);
    expect(before.rows).toEqual([]);
    const own = await addRow(people.visitor, A, "Testdrug Shared Clinic");
    expect((await one<{ demo_space: string | null }>("select demo_space from mission_drug_sheet_rows where id = $1", [own.id])).demo_space).toBe(space);
    expect((await q<{ demo_space: string | null }>("select distinct demo_space from mission_drug_sheet_changes where row_id = $1", [own.id])).map((r) => r.demo_space)).toEqual([space]);
    expect((await sheetOf(people.visitor, A)).rows.map((r) => r.id)).toEqual([own.id]);
    // Another account of the same space reads it and cannot change it.
    const reader = await sheetOf(people.visitorReader, A);
    expect({ may: reader.may, rows: reader.rows.map((r) => r.id) }).toEqual({ may: [], rows: [own.id] });
    // The clinic outside the space never sees the visitor's row, and the visitor cannot touch the clinic's.
    expect((await sheetOf(people.lead, A)).rows.some((r) => r.id === own.id)).toBe(false);
    const typedAt = at(1);
    const unknown = await send(people.visitor, "PUT", { missionId: A.id, rowId: randomUUID(), rest: { note: "made-up", typedAt } });
    const theirs = await send(people.visitor, "PUT", { missionId: A.id, rowId: shared.id, rest: { note: "made-up", typedAt } });
    expect({ status: theirs.status, body: theirs.body }).toEqual({ status: 404, body: unknown.body });
    const mine = await send(people.lead, "PUT", { missionId: A.id, rowId: own.id, rest: { note: "made-up", typedAt } });
    expect({ status: mine.status, body: mine.body }).toEqual({ status: 404, body: unknown.body });
    expect((await get(people.lead, `?missionId=${A.id}&rowId=${own.id}`)).status).toBe(404);
    // A session in a space its account is not of (another visitor's space): the answer of a mission that is not there.
    for (const who of [people.lead, people.admin, people.visitor]) {
      const elsewhere = { ...who, demoSpace: randomUUID() };
      const r = await get(elsewhere, `?missionId=${A.id}`);
      expect({ status: r.status, body: r.body }).toEqual({ status: 404, body: unknown.body });
      const w = await send(elsewhere, "PUT", { missionId: A.id, rowId: own.id, rest: { note: "made-up", typedAt } });
      expect({ status: w.status, body: w.body }).toEqual({ status: 404, body: unknown.body });
    }
    expect((await sheetOf(people.visitor, A)).rows.find((r) => r.id === own.id)?.note).toBeNull();
  });
});
