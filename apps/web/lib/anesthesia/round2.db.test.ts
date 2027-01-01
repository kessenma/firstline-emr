// lib/anesthesia/round2.db.test.ts
// The routes and rights of the anesthesia record's second round, with the real route handlers
// against a real Postgres (docs/features/anesthesia/round-2/contract.md, Routes):
//
//   * the lead's rights on the routes: what the named marker gives a current member, and that a
//     marker left on someone who has gone, a marker that is only a label, a completed mission
//     and a marker taken away each give nothing;
//   * an open request opens no chart; taking it adds the care-team place, giving it back takes
//     away only a place that taking added;
//   * every new route answers someone who may not see a thing exactly as it answers an id that
//     does not exist, and refuses with the Beta feature off;
//   * entries sent twice, a stop before its start, a handoff's place, the short case, a request
//     closed by a short case and not by an unrelated operation, two takers, "still not taken"
//     told once, the settings' defaults with no row, the two lists with the switch on and off
//     and their history, a paper page on the upload route, and the notices on a demo.
//
// Runs only when ANESTHESIA_ROUTES_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It makes its own
// missions, people and patients (made-up, addresses at example.test), replaces the session
// module for its whole process and ends the app's connection pool: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { LEAD_EDITABLE_LISTS, LIST_CHANGES_MAX, REQUEST_TOLD_AGAIN_MINUTES, SHORT_CASE_KIND_LABELS, missionAnesthesiaDefaults } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.ANESTHESIA_ROUTES_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

type Handler = (request: NextRequest, props: { params: Promise<Record<string, string>> }) => Promise<Response>;

// Four files of My cases call into this phase, each by a commit of its own that can be left
// out. A check of such a call runs only when the call is in the tree.
const WEB = join(import.meta.dir, "../..");
const inTree = (file: string, call: string) => readFileSync(join(WEB, file), "utf8").includes(call);
const MOUNTED = {
  shortCaseGap: inTree("lib/my-cases/list.ts", "shortCase:"),
  listItemKind: inTree("lib/my-cases/list.ts", "shortKind:"),
  copySettings: inTree("lib/my-cases/settings.ts", "copyMissionAnesthesiaSettings("),
  leadNotice: inTree("app/api/my-cases/roles/route.ts", "tellLeadMarked("),
  sweep: inTree("lib/my-cases/sweep.ts", "runAnesthesiaRequestSweep"),
};
interface Answer {
  status: number;
  body: any;
}

describe.skipIf(!url)("anesthesia round 2: routes and rights on a scratch database", () => {
  let pool: Pool;
  let current: UserSession | null = null;
  const stand = dalStandIn(() => current);
  const q = async <T = Record<string, any>>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];
  const one = async <T = Record<string, any>>(text: string, values: unknown[] = []) => (await q<T>(text, values))[0]!;

  let settingsRoute: typeof import("@/app/api/anesthesia/mission-settings/route");
  let requestsRoute: typeof import("@/app/api/anesthesia/requests/route");
  let requestRoute: typeof import("@/app/api/anesthesia/requests/[id]/route");
  let entriesRoute: typeof import("@/app/api/anesthesia/[table]/route");
  let entryRoute: typeof import("@/app/api/anesthesia/[table]/[id]/route");
  let casesRoute: typeof import("@/app/api/anesthesia/cases/route");
  let caseRoute: typeof import("@/app/api/anesthesia/cases/[caseId]/route");
  let drugRoute: typeof import("@/app/api/anesthesia/drug-list/route");
  let templateRoute: typeof import("@/app/api/anesthesia/templates/route");
  let listChangesRoute: typeof import("@/app/api/anesthesia/list-changes/route");
  let orgProfileRoute: typeof import("@/app/api/admin/POST/org-profile/route");
  let limitRoute: typeof import("@/app/api/anesthesia/limit-table/route");
  let clearanceRoute: typeof import("@/app/api/anesthesia/clearance-setting/route");
  let uploadRoute: typeof import("@/app/api/patient/[id]/upload-photo/route");
  let rolesRoute: typeof import("@/app/api/my-cases/roles/route");
  let teamRoute: typeof import("@/app/api/anesthesia-settings/team/route");
  let pageOpen: typeof import("@/lib/anesthesia-settings/open");
  let requests: typeof import("./requests");
  let settingsLib: typeof import("./missionSettings");
  let myCases: typeof import("@/lib/my-cases/cases");
  let myCasesSettings: typeof import("@/lib/my-cases/settings");
  let myCasesSweep: typeof import("@/lib/my-cases/sweep");
  let leadNotice: typeof import("./leadNotice");
  let notices: typeof import("./round2Notices");
  let chart: typeof import("@/lib/patient/chartAccessDb");
  let membership: typeof import("@/lib/missions/membership");
  let assign: typeof import("@/lib/specialties/assign");
  let beta: typeof import("@/lib/betaFeatures");
  let demoConfig: typeof import("@/lib/demo/config");
  let storage: typeof import("@/lib/storage");
  let appDb: (typeof import("@/db"))["db"];

  const started = new Date();
  const tag = randomUUID().slice(0, 8);
  const A = { id: "", name: `Made-up mission A ${tag}` };
  const B = { id: "", name: `Made-up mission B ${tag}` };
  const C = { id: "", name: `Made-up mission C ${tag}` };
  const SPINE = "Spine";
  const FOOT = "Foot & Ankle";
  const ANESTHESIA = "Anesthesia";
  const people: Record<string, UserSession> = {};
  const patientIds: string[] = [];
  const listKeys: string[] = [];
  const unknown = () => randomUUID();
  const saved = { demo: process.env.DEMO_MODE };

  // ── Fixtures ─────────────────────────────────────────────────────────────────────────────

  async function person(
    name: string,
    options: { type?: string; admin?: boolean; specialties?: string[]; space?: string | null; approved?: boolean } = {},
  ): Promise<UserSession> {
    const type = options.type ?? CLINICIAN;
    const email = `zz-anes2-${name}-${tag}@example.test`;
    const row = await one<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, demo_space)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [email, "Made-up", name, type, options.approved ?? true, options.space ?? null],
    );
    if (options.specialties?.length) {
      const done = await assign.assignPersonSpecialties(appDb, row.id, options.specialties);
      expect({ name, specialties: done.ok }).toEqual({ name, specialties: true });
    }
    if (options.admin) {
      await q(`insert into admins (user_id, first_name, last_name, email, demo_space) values ($1, $2, $3, $4, $5)`, [
        row.id,
        "Made-up",
        name,
        email,
        options.space ?? null,
      ]);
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

  async function mission(m: { id: string; name: string }, status: "active" | "completed" = "active") {
    m.id = (await one<{ id: string }>(`insert into missions (name, country, status) values ($1, 'Made-up land', $2) returning id`, [m.name, status])).id;
  }

  const join = (who: UserSession, m: { id: string }) => membership.addMember(appDb, { userId: who.userId, missionId: m.id, how: "admin" });
  const leave = (who: UserSession, m: { id: string }) => membership.removeMember(appDb, { userId: who.userId, missionId: m.id });

  /** A marker row written straight into the table, as a restore or another branch's code would. */
  async function marker(who: UserSession, m: { id: string }, role: string, space: string | null = null) {
    await q(`insert into mission_roles (mission_id, scope_key, user_id, role, demo_space) values ($1::uuid, $1::text, $2, $3, $4)`, [m.id, who.userId, role, space]);
  }
  const unmark = (who: UserSession, m: { id: string }, role: string) =>
    q(`delete from mission_roles where scope_key = $1 and user_id = $2 and role = $3`, [m.id, who.userId, role]);

  async function patient(m: { id: string } | null, specialties: string[] = [SPINE], space: string | null = null): Promise<string> {
    const row = await one<{ id: string }>(
      `insert into patients (first_name, last_name, gender, mission_id, demo_space) values ('Zed', 'Madeup', 'Female', $1, $2) returning id`,
      [m?.id ?? null, space],
    );
    const done = await assign.assignPatientSpecialties(appDb, row.id, specialties);
    expect(done.ok).toBe(true);
    patientIds.push(row.id);
    return row.id;
  }

  // ── Calling the routes ───────────────────────────────────────────────────────────────────

  async function call(as: UserSession | null, handler: Handler, method: string, path: string, body?: unknown, params: Record<string, string> = {}): Promise<Answer> {
    current = as;
    const request = new NextRequest(`http://localhost${path}`, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });
    const response = await handler(request, { params: Promise.resolve(params) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }

  const getSettings = (as: UserSession | null, missionId: string) =>
    call(as, settingsRoute.GET as Handler, "GET", `/api/anesthesia/mission-settings?missionId=${missionId}`);
  const putSettings = (as: UserSession | null, missionId: string, change: Record<string, unknown>) =>
    call(as, settingsRoute.PUT as Handler, "PUT", "/api/anesthesia/mission-settings", { missionId, ...change });
  const ask = (as: UserSession | null, patientId: string, over: Record<string, unknown> = {}) =>
    call(as, requestsRoute.POST as Handler, "POST", "/api/anesthesia/requests", { patientId, reason: "nerve_block", urgency: "now", ...over });
  const queue = (as: UserSession | null, query: string) => call(as, requestsRoute.GET as Handler, "GET", `/api/anesthesia/requests?${query}`);
  const readRequest = (as: UserSession | null, id: string) => call(as, requestRoute.GET as Handler, "GET", `/api/anesthesia/requests/${id}`, undefined, { id });
  const move = (as: UserSession | null, id: string, action: string, toUserId?: string) =>
    call(as, requestRoute.PATCH as Handler, "PATCH", `/api/anesthesia/requests/${id}`, toUserId ? { action, toUserId } : { action }, { id });
  const postEntry = (as: UserSession | null, table: string, body: Record<string, unknown>) =>
    call(as, entriesRoute.POST as Handler, "POST", `/api/anesthesia/${table}`, body, { table });
  const listEntries = (as: UserSession | null, table: string, caseId: string) =>
    call(as, entriesRoute.GET as Handler, "GET", `/api/anesthesia/${table}?caseId=${caseId}`, undefined, { table });
  const patchEntry = (as: UserSession | null, table: string, id: string, body: Record<string, unknown>) =>
    call(as, entryRoute.PATCH as Handler, "PATCH", `/api/anesthesia/${table}/${id}`, body, { table, id });
  const postCase = (as: UserSession | null, body: Record<string, unknown>) => call(as, casesRoute.POST as Handler, "POST", "/api/anesthesia/cases", body);
  const saveDrug = (as: UserSession | null, body: Record<string, unknown>) => call(as, drugRoute.POST as Handler, "POST", "/api/anesthesia/drug-list", body);
  const saveTemplate = (as: UserSession | null, body: Record<string, unknown>) =>
    call(as, templateRoute.POST as Handler, "POST", "/api/anesthesia/templates", body);

  async function upload(as: UserSession | null, patientId: string, fields: Record<string, string> = {}): Promise<Answer> {
    current = as;
    const form = new FormData();
    form.set("file", new File(["%PDF-1.4\n% a made-up page\n"], "page.pdf", { type: "application/pdf" }));
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    const request = new NextRequest(`http://localhost/api/patient/${patientId}/upload-photo`, { method: "POST", body: form });
    const response = await uploadRoute.POST(request);
    return { status: response.status, body: await response.json().catch(() => null) };
  }

  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const MONITORS = Object.fromEntries(["pulse_oximeter", "bp_cuff", "ecg", "capnography", "temperature"].map((k) => [k, { inUse: k === "pulse_oximeter" }]));
  const operationBody = (patientId: string, over: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    patientId,
    operation: "Made-up spine operation",
    staffingMode: "provider",
    monitors: MONITORS,
    createdAt: at(30),
    deviceId: "device-a",
    ...over,
  });
  const shortBody = (patientId: string, over: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    patientId,
    kind: "short",
    shortKind: "nerve_block",
    createdAt: at(1),
    deviceId: "device-a",
    ...over,
  });
  const entryBase = (caseId: string, minutesAgo: number) => ({ id: randomUUID(), caseId, happenedAt: at(minutesAgo), enteredAt: at(minutesAgo), deviceId: "device-a" });

  const setFeature = (on: boolean) => beta.setBetaFeature(ANESTHESIA_RECORD_FEATURE, on, people.admin.userId);
  const setSwitch = (on: boolean) =>
    q(`insert into organization_profile (id, anesthesia_leads_edit_lists) values (1, $1) on conflict (id) do update set anesthesia_leads_edit_lists = $1`, [on]);
  const setMissionStatus = (m: { id: string }, status: string) => q(`update missions set status = $2 where id = $1`, [m.id, status]);
  const chartOf = async (who: UserSession, patientId: string) => (await chart.checkChartAccess(who, patientId)).status;
  const careTeamRow = (who: UserSession, patientId: string) =>
    q(`select role, is_lead, removed_at, assigned_at from patient_care_team where patient_id = $1 and user_id = $2`, [patientId, who.userId]);
  const toldOf = async (who: UserSession, sourceId: string) =>
    (
      await q<{ message: string }>(
        `select n.message from user_notifications un join notifications n on n.id = un.notification_id
          where un.user_id = $1 and n.source_id = $2 order by n.created_at, n.id`,
        [who.userId, sourceId],
      )
    ).map((r) => r.message);
  const drugBody = (key: string, over: Record<string, unknown> = {}) => ({ key, name: `Made-up drug ${key}`, strengths: ["1 mg/ml"], unit: "mg", route: "IV", ...over });
  const templateBody = (key: string, over: Record<string, unknown> = {}) => ({ key, name: `Made-up template ${key}`, technique: "Made-up", steps: ["anesthesia_start"], drugButtons: [], reminders: [], ...over });
  const newKey = (word: string) => {
    const key = `zz_${word}_${tag}_${listKeys.length}`;
    listKeys.push(key);
    return key;
  };

  beforeAll(async () => {
    process.env.DEMO_MODE = "";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    mock.module("@/lib/dal", () => stand.module);

    pool = new Pool({ connectionString: url, max: 3 });
    appDb = (await import("@/db")).db;
    membership = await import("@/lib/missions/membership");
    assign = await import("@/lib/specialties/assign");
    beta = await import("@/lib/betaFeatures");
    chart = await import("@/lib/patient/chartAccessDb");
    demoConfig = await import("@/lib/demo/config");
    storage = await import("@/lib/storage");
    requests = await import("./requests");
    settingsLib = await import("./missionSettings");
    myCases = await import("@/lib/my-cases/cases");
    myCasesSettings = await import("@/lib/my-cases/settings");
    myCasesSweep = await import("@/lib/my-cases/sweep");
    leadNotice = await import("./leadNotice");
    notices = await import("./round2Notices");
    settingsRoute = await import("@/app/api/anesthesia/mission-settings/route");
    requestsRoute = await import("@/app/api/anesthesia/requests/route");
    requestRoute = await import("@/app/api/anesthesia/requests/[id]/route");
    entriesRoute = await import("@/app/api/anesthesia/[table]/route");
    entryRoute = await import("@/app/api/anesthesia/[table]/[id]/route");
    casesRoute = await import("@/app/api/anesthesia/cases/route");
    caseRoute = await import("@/app/api/anesthesia/cases/[caseId]/route");
    drugRoute = await import("@/app/api/anesthesia/drug-list/route");
    templateRoute = await import("@/app/api/anesthesia/templates/route");
    listChangesRoute = await import("@/app/api/anesthesia/list-changes/route");
    orgProfileRoute = await import("@/app/api/admin/POST/org-profile/route");
    limitRoute = await import("@/app/api/anesthesia/limit-table/route");
    clearanceRoute = await import("@/app/api/anesthesia/clearance-setting/route");
    uploadRoute = await import("@/app/api/patient/[id]/upload-photo/route");
    rolesRoute = await import("@/app/api/my-cases/roles/route");
    teamRoute = await import("@/app/api/anesthesia-settings/team/route");
    pageOpen = await import("@/lib/anesthesia-settings/open");

    // Anesthesia is a specialty of a field a new server has not switched on.
    await q(`update specialty_fields set in_use = true where id in (select field_id from specialties where name = $1)`, [ANESTHESIA]);

    await mission(A);
    await mission(B);
    await mission(C, "completed");

    await person("admin", { type: TRIAGE, admin: true });
    await person("adminDoc", { admin: true, specialties: [FOOT] });
    await person("lead", { specialties: [FOOT] });
    await person("anes", { specialties: [ANESTHESIA] });
    await person("anes2", { specialties: [ANESTHESIA] });
    await person("surgeon", { specialties: [SPINE] });
    await person("planner", { specialties: [FOOT] });
    await person("triage", { type: TRIAGE });
    await person("exLead", { specialties: [FOOT] });
    await person("label", { specialties: [FOOT] });
    await person("outsider", { specialties: [ANESTHESIA] });
    await person("leadOfC", { specialties: [FOOT] });

    for (const name of ["lead", "anes", "anes2", "surgeon", "planner", "triage", "exLead", "label"]) await join(people[name], A);
    await join(people.outsider, B);
    await join(people.leadOfC, C);
    await marker(people.lead, A, "anesthesia_lead");
    await marker(people.planner, A, "planner");
    await marker(people.leadOfC, C, "anesthesia_lead");
    // Marked while a member, then gone: the marker row stays.
    await marker(people.exLead, A, "anesthesia_lead");
    await leave(people.exLead, A);

    await setFeature(true);
    await setSwitch(false);
  });

  afterAll(async () => {
    current = null;
    demoConfig?.setDemoMarkerLookupForTests(null);
    if (saved.demo === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = saved.demo;
    const userIds = Object.values(people).map((p) => p.userId);
    await q(`delete from notifications where created_at >= $1`, [started]);
    await q(`delete from anesthesia_list_changes where row_key = any($1::text[])`, [listKeys]);
    await q(`delete from drug_list where key = any($1::text[])`, [listKeys]);
    await q(`delete from case_templates where key = any($1::text[])`, [listKeys]);
    await q(`delete from chart_access_log where patient_id = any($1::uuid[])`, [patientIds]).catch(() => undefined);
    await q(`delete from patients where id = any($1::uuid[])`, [patientIds]);
    await q(`delete from mission_roles where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from mission_anesthesia_settings where scope_key = 'org' or mission_id = any($1::uuid[])`, [[A.id, B.id, C.id]]);
    await q(`delete from team_members where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from missions where id = any($1::uuid[])`, [[A.id, B.id, C.id]]);
    await q(`delete from admins where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from org_feature_flags where key = $1`, [ANESTHESIA_RECORD_FEATURE]);
    await q(`update organization_profile set anesthesia_leads_edit_lists = false where id = 1`);
    await q(`delete from users where id = any($1::uuid[])`, [userIds]);
    await pool.end();
    stand.handOver();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  // ── A mission's Anesthesia settings ──────────────────────────────────────────────────────

  describe("a mission's Anesthesia settings", () => {
    test("no row: the defaults, for a member; only the lead and admins may change them", async () => {
      const asMember = await getSettings(people.anes, A.id);
      expect(asMember).toEqual({ status: 200, body: { settings: missionAnesthesiaDefaults(), row: null, canEdit: false } });
      expect((await getSettings(people.lead, A.id)).body.canEdit).toBe(true);
      expect((await getSettings(people.admin, A.id)).body.canEdit).toBe(true);
      expect((await getSettings(null, A.id)).status).toBe(401);
    });

    test("the lead changes the settings of the mission they lead; the row keeps who and when", async () => {
      const saved = await putSettings(people.lead, A.id, { dripFigure: true, recoveryRoundMinutes: 20 });
      expect(saved.status).toBe(200);
      expect(saved.body.settings).toMatchObject({ dripFigure: true, recoveryRoundMinutes: 20, listLastRound: true, sheetKeepers: "lead" });
      expect(saved.body.row).toMatchObject({ missionId: A.id, scopeKey: A.id, updatedById: people.lead.userId, updatedByName: "Made-up lead" });
      // A second change keeps what was not sent, and there is still one row.
      const again = await putSettings(people.lead, A.id, { listLastRound: false });
      expect(again.body.settings).toMatchObject({ dripFigure: true, recoveryRoundMinutes: 20, listLastRound: false });
      expect((await one<{ n: number }>(`select count(*)::int as n from mission_anesthesia_settings where scope_key = $1`, [A.id])).n).toBe(1);
      expect((await getSettings(people.anes, A.id)).body.settings.recoveryRoundMinutes).toBe(20);
    });

    test("and of no other mission", async () => {
      expect((await putSettings(people.lead, B.id, { dripFigure: true })).status).toBe(404);
      expect((await getSettings(people.lead, B.id)).status).toBe(404);
      expect((await one<{ n: number }>(`select count(*)::int as n from mission_anesthesia_settings where scope_key = $1`, [B.id])).n).toBe(0);
    });

    test("a member who is not the lead, a planner and a triage account read and do not change", async () => {
      for (const who of [people.anes, people.surgeon, people.planner, people.triage]) {
        const refused = await putSettings(who, A.id, { dripFigure: false });
        expect({ who: who.lastName, status: refused.status, code: refused.body.code }).toEqual({ who: who.lastName, status: 403, code: "not_allowed" });
      }
      expect((await getSettings(people.anes, A.id)).body.settings.dripFigure).toBe(true);
    });

    test("an admin changes any mission's settings, a member or not", async () => {
      const saved = await putSettings(people.admin, B.id, { recoveryRoundMinutes: 30 });
      expect(saved.status).toBe(200);
      expect(saved.body.row.updatedByName).toBe("Made-up admin");
      await q(`delete from mission_anesthesia_settings where scope_key = $1`, [B.id]);
    });

    test("only the five settings are taken: nothing here can carry a dose, a rate or a limit", async () => {
      for (const extra of ["dose", "defaultRate", "maxDose", "limit"]) {
        const refused = await putSettings(people.lead, A.id, { [extra]: 5 });
        expect({ extra, status: refused.status }).toEqual({ extra, status: 400 });
        expect(refused.body.details).toContain(`${extra} is not one of the settings.`);
      }
      expect((await putSettings(people.lead, A.id, { recoveryRoundMinutes: 1 })).status).toBe(400);
    });

    test("a copy from another mission's settings is a change of the target, under the same rule", async () => {
      const copy = (who: UserSession, from: string, to: string) =>
        appDb.transaction((tx) => settingsLib.copyMissionAnesthesiaSettings(tx, from, to, who, "Made-up copier"));
      const rowOf = (m: { id: string }) => q(`select drip_figure, list_last_round, recovery_round_minutes, updated_by_name, mission_id from mission_anesthesia_settings where scope_key = $1`, [m.id]);
      // The lead of A may not change B; someone who sees neither copies nothing.
      expect(await copy(people.lead, A.id, B.id)).toBe(false);
      expect(await copy(people.outsider, A.id, B.id)).toBe(false);
      expect(await copy(people.anes, A.id, A.id)).toBe(false);
      expect(await rowOf(B)).toEqual([]);
      expect(await copy(people.admin, A.id, B.id)).toBe(true);
      expect(await rowOf(B)).toEqual([{ drip_figure: true, list_last_round: false, recovery_round_minutes: 20, updated_by_name: "Made-up copier", mission_id: B.id }]);
      // A source with no row of its own copies nothing: the target keeps what it has.
      expect(await copy(people.admin, C.id, B.id)).toBe(false);
      expect(await copy(people.admin, A.id, A.id)).toBe(false);
      expect((await rowOf(B))[0].recovery_round_minutes).toBe(20);
      expect((await rowOf(A))[0].updated_by_name).toBe("Made-up lead");
      await q(`delete from mission_anesthesia_settings where scope_key = $1`, [B.id]);
    });

    test("the organization's own list: every approved account reads it; an admin, or a lead marked for it, changes it", async () => {
      expect((await getSettings(people.outsider, "org")).status).toBe(200);
      expect((await putSettings(people.outsider, "org", { dripFigure: true })).status).toBe(403);
      await q(`insert into mission_roles (mission_id, scope_key, user_id, role) values (null, 'org', $1, 'anesthesia_lead')`, [people.outsider.userId]);
      const saved = await putSettings(people.outsider, "org", { dripFigure: true });
      expect(saved.status).toBe(200);
      expect(saved.body.row).toMatchObject({ missionId: null, scopeKey: "org" });
      await q(`delete from mission_roles where scope_key = 'org' and user_id = $1`, [people.outsider.userId]);
      expect((await putSettings(people.outsider, "org", { dripFigure: false })).status).toBe(403);
      await q(`delete from mission_anesthesia_settings where scope_key = 'org'`);
    });
  });

  // ── The lead's rights ────────────────────────────────────────────────────────────────────

  describe("the lead's rights", () => {
    /** Every write this phase lets a lead make, asked as one account; the answers as one object. */
    async function everyRight(who: UserSession, requestId: string): Promise<Record<string, string>> {
      const say = (a: Answer) => `${a.status}${a.body?.code ? ` ${a.body.code}` : ""}`;
      return {
        settingsRead: say(await getSettings(who, A.id)),
        settingsChange: say(await putSettings(who, A.id, { recoveryRoundMinutes: 20 })),
        drugList: say(await saveDrug(who, drugBody(`zz_probe_${tag}`))),
        templates: say(await saveTemplate(who, templateBody(`zz_probe_${tag}`))),
        limitTable: say(await call(who, limitRoute.POST as Handler, "POST", "/api/anesthesia/limit-table", { source: "none" })),
        clearance: say(await call(who, clearanceRoute.POST as Handler, "POST", "/api/anesthesia/clearance-setting", { rule: "triage" })),
        queue: say(await queue(who, `missionId=${A.id}`)),
        requestRead: say(await readRequest(who, requestId)),
        giveTo: say(await move(who, requestId, "give_to", people.anes2.userId)),
        withdraw: say(await move(who, requestId, "withdraw")),
      };
    }
    const NOTHING_AS_MEMBER = {
      settingsRead: "200",
      settingsChange: "403 not_allowed",
      drugList: "403 not_allowed",
      templates: "403 not_allowed",
      limitTable: "403 not_allowed",
      clearance: "403 not_allowed",
      queue: "200",
      requestRead: "200",
      giveTo: "403 not_allowed",
      withdraw: "403 not_allowed",
    };
    const NOTHING_AS_OUTSIDER = {
      ...NOTHING_AS_MEMBER,
      settingsRead: "404 not_found",
      settingsChange: "404 not_found",
      queue: "404 not_found",
      requestRead: "404 not_found",
      giveTo: "404 not_found",
      withdraw: "404 not_found",
    };
    let patientId = "";
    let requestId = "";

    beforeAll(async () => {
      listKeys.push(`zz_probe_${tag}`);
      patientId = await patient(A);
      const asked = await ask(people.surgeon, patientId, { urgency: "later" });
      expect(asked.status).toBe(201);
      requestId = asked.body.request.id;
    });

    afterAll(async () => {
      await setSwitch(false);
      await setMissionStatus(A, "active");
    });

    test("with the switch off the lead changes neither list, and never the limit table or the clearance setting", async () => {
      await setSwitch(false);
      const off = "An admin has switched this off. Your change was not saved.";
      const drug = await saveDrug(people.lead, drugBody(newKey("drug")));
      expect(drug).toEqual({ status: 403, body: { error: off, code: "lists_switch_off" } });
      const template = await saveTemplate(people.lead, templateBody(newKey("tpl")));
      expect(template).toEqual({ status: 403, body: { error: off, code: "lists_switch_off" } });
      expect((await call(people.lead, limitRoute.POST as Handler, "POST", "/api/anesthesia/limit-table", { source: "none" })).body.code).toBe("not_allowed");
      expect((await call(people.lead, clearanceRoute.POST as Handler, "POST", "/api/anesthesia/clearance-setting", { rule: "triage" })).body.code).toBe("not_allowed");
      expect((await one<{ n: number }>(`select count(*)::int as n from drug_list where key = any($1::text[])`, [listKeys])).n).toBe(0);
    });

    test("with the switch on: the drug list and the case templates, and nothing else", async () => {
      await setSwitch(true);
      const drugKey = newKey("drug");
      const drug = await saveDrug(people.lead, drugBody(drugKey));
      expect(drug.status).toBe(200);
      expect(drug.body.drug).toMatchObject({ key: drugKey, updatedByName: "Made-up lead" });
      const templateKey = newKey("tpl");
      expect((await saveTemplate(people.lead, templateBody(templateKey))).status).toBe(200);
      expect((await call(people.lead, limitRoute.POST as Handler, "POST", "/api/anesthesia/limit-table", { source: "none" })).status).toBe(403);
      expect((await call(people.lead, clearanceRoute.POST as Handler, "POST", "/api/anesthesia/clearance-setting", { rule: "triage" })).status).toBe(403);

      // The history says who, in which capacity, and for which mission.
      const lines = await q(`select list, row_key, change, before, by_id, by_name, by_as, mission_id from anesthesia_list_changes where row_key = any($1::text[]) order by at`, [
        [drugKey, templateKey],
      ]);
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatchObject({ list: "drug_list", row_key: drugKey, change: "added", before: null, by_id: people.lead.userId, by_as: "anesthesia_lead", mission_id: A.id });
      expect(lines[1]).toMatchObject({ list: "case_templates", row_key: templateKey, change: "added", by_as: "anesthesia_lead", mission_id: A.id });

      // Admins are told once per person and list in an hour; a second change sends nothing more.
      const before = await toldOf(people.admin, people.lead.userId);
      expect(before.filter((m) => m.includes("the drug list"))).toHaveLength(1);
      expect(before.filter((m) => m.includes("the case templates"))).toHaveLength(1);
      expect((await saveDrug(people.lead, drugBody(drugKey, { route: "IM" }))).status).toBe(200);
      const after = await toldOf(people.admin, people.lead.userId);
      expect(after.filter((m) => m.includes("the drug list"))).toHaveLength(1);
      expect(after.join(" ")).not.toContain("Made-up drug");
      const changed = await one(`select change, before, after, by_as from anesthesia_list_changes where row_key = $1 order by at desc limit 1`, [drugKey]);
      expect(changed).toMatchObject({ change: "changed", by_as: "anesthesia_lead" });
      expect(changed.before.route).toBe("IV");
      expect(changed.after.route).toBe("IM");
    });

    test("an admin's change is written to the same history, as admin, with no notice", async () => {
      const key = newKey("drug");
      expect((await saveDrug(people.admin, drugBody(key))).status).toBe(200);
      expect((await saveDrug(people.admin, drugBody(key, { active: false }))).status).toBe(200);
      // A save that changes nothing writes no line.
      expect((await saveDrug(people.admin, drugBody(key, { active: false }))).status).toBe(200);
      const lines = await q(`select change, by_as, mission_id from anesthesia_list_changes where row_key = $1 order by at`, [key]);
      expect(lines).toEqual([
        { change: "added", by_as: "admin", mission_id: null },
        { change: "switched_off", by_as: "admin", mission_id: null },
      ]);
      expect(await toldOf(people.adminDoc, people.admin.userId)).toEqual([]);
    });

    test("a save built on a row someone changed meanwhile is refused, with who and when", async () => {
      const key = newKey("tpl");
      const first = await saveTemplate(people.admin, templateBody(key));
      const second = await saveTemplate(people.admin, templateBody(key, { name: "Changed by the admin", basedOnUpdatedAt: first.body.template.updatedAt }));
      expect(second.status).toBe(200);
      const stale = await saveTemplate(people.lead, templateBody(key, { name: "Changed by the lead", basedOnUpdatedAt: first.body.template.updatedAt }));
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: "changed_meanwhile", changedByName: "Made-up admin", changedAt: second.body.template.updatedAt });
      expect((await one(`select name from case_templates where key = $1`, [key])).name).toBe("Changed by the admin");
      const fresh = await saveTemplate(people.lead, templateBody(key, { name: "Changed by the lead", basedOnUpdatedAt: second.body.template.updatedAt }));
      expect(fresh.status).toBe(200);
    });

    test("a template holds no dose, whoever saves it", async () => {
      for (const who of [people.lead, people.admin]) {
        const refused = await saveTemplate(who, templateBody(newKey("tpl"), { defaultDose: "5 mg" }));
        expect(refused.status).toBe(400);
        expect(refused.body.details).toContain("defaultDose is not a field of a template.");
        const drug = await saveDrug(who, drugBody(newKey("drug"), { maxDose: 5 }));
        expect(drug.status).toBe(400);
      }
      expect((await one<{ n: number }>(`select count(*)::int as n from case_templates where key = any($1::text[]) and name like 'Made-up template%'`, [listKeys])).n).toBe(1);
    });

    test("a lead's save that changes nothing writes no line and tells no admin", async () => {
      const quiet = await person("quietLead", { specialties: [FOOT] });
      await join(quiet, A);
      await marker(quiet, A, "anesthesia_lead");
      try {
        const key = newKey("drug");
        expect((await saveDrug(people.admin, drugBody(key))).status).toBe(200);
        const templateKey = newKey("tpl");
        expect((await saveTemplate(people.admin, templateBody(templateKey))).status).toBe(200);
        // The same row again, by a lead: saved, and nothing to tell.
        expect((await saveDrug(quiet, drugBody(key))).status).toBe(200);
        expect((await saveTemplate(quiet, templateBody(templateKey))).status).toBe(200);
        expect(await q(`select 1 from anesthesia_list_changes where by_id = $1`, [quiet.userId])).toEqual([]);
        expect(await toldOf(people.admin, quiet.userId)).toEqual([]);
        // A real change is told.
        expect((await saveDrug(quiet, drugBody(key, { route: "IM" }))).status).toBe(200);
        expect(await toldOf(people.admin, quiet.userId)).toHaveLength(1);
      } finally {
        // Whatever happened above, no later test meets a second lead of this mission.
        await q(`delete from mission_roles where user_id = $1`, [quiet.userId]);
        await leave(quiet, A);
      }
    });

    test("a template's drug buttons are drugs of the list, by key: anything else is refused, whoever saves", async () => {
      await setSwitch(true);
      const own = newKey("drug");
      expect((await saveDrug(people.admin, drugBody(own))).status).toBe(200);
      for (const who of [people.admin, people.lead]) {
        const key = newKey("tpl");
        // A dose typed after a key, a drug's name, a key of no list.
        const refused = await saveTemplate(who, templateBody(key, { drugButtons: ["propofol", "bupivacaine_heavy 12 mg", "Ketamine", own] }));
        expect({ who: who.lastName, status: refused.status, code: refused.body.code }).toEqual({ who: who.lastName, status: 400, code: "invalid" });
        expect(refused.body.details).toEqual([
          '"bupivacaine_heavy 12 mg" is not a drug on the drug list. A drug button is a drug from the list; a template holds no dose.',
          '"Ketamine" is not a drug on the drug list. A drug button is a drug from the list; a template holds no dose.',
        ]);
        expect(await q(`select 1 from case_templates where key = $1`, [key])).toEqual([]);
        // A built-in drug and a drug the organization added are buttons.
        const saved = await saveTemplate(who, templateBody(key, { drugButtons: ["propofol", "antibiotic", own] }));
        expect(saved.status).toBe(200);
        expect(saved.body.template.drugButtons).toEqual(["propofol", "antibiotic", own]);
      }
      // A drug that is switched off is still a drug: its button stays, and the template saves.
      expect((await saveDrug(people.admin, drugBody(own, { active: false }))).status).toBe(200);
      const kept = newKey("tpl");
      expect((await saveTemplate(people.admin, templateBody(kept, { drugButtons: [own] }))).status).toBe(200);

      // A template stored before this rule with a button that is no drug: still listed as it
      // is, refused on its next save, saved once the button is taken off.
      const old = newKey("tpl");
      await q(`insert into case_templates (key, name, steps, drug_buttons, reminders) values ($1, $2, '["anesthesia_start"]', '["ketamine 50 mg", "propofol"]', '[]')`, [old, `Made-up old ${old}`]);
      const listed = await call(people.surgeon, templateRoute.GET as Handler, "GET", "/api/anesthesia/templates");
      expect(listed.status).toBe(200);
      expect(listed.body.templates.find((t: { key: string }) => t.key === old).drugButtons).toEqual(["ketamine 50 mg", "propofol"]);
      const again = await saveTemplate(people.admin, templateBody(old, { name: `Made-up old ${old}`, drugButtons: ["ketamine 50 mg", "propofol"], active: false }));
      expect(again.status).toBe(400);
      expect(again.body.details).toEqual(['"ketamine 50 mg" is not a drug on the drug list. A drug button is a drug from the list; a template holds no dose.']);
      expect((await one(`select active from case_templates where key = $1`, [old])).active).toBe(true);
      expect((await saveTemplate(people.admin, templateBody(old, { name: `Made-up old ${old}`, drugButtons: ["propofol"] }))).status).toBe(200);
    });

    test("a limit table choice that does not say its table is refused and leaves the choice in use as it is", async () => {
      const post = (body: unknown) => call(people.admin, limitRoute.POST as Handler, "POST", "/api/anesthesia/limit-table", body);
      const inUse = async () => (await call(people.admin, limitRoute.GET as Handler, "GET", "/api/anesthesia/limit-table")).body.current;
      const rows = () => one<{ n: number }>(`select count(*)::int as n from la_limit_tables`);
      const row = { name: "Madeupcaine", mgPerKg: "", maxMg: "200", epiMgPerKg: "", epiMaxMg: "" };
      const before = await inUse();
      try {
        const own = await post({ tableId: "own", ownRows: [row] });
        expect(own.status).toBe(200);
        expect(own.body.current).toMatchObject({ tableId: "own", ownRows: [row] });
        const count = (await rows()).n;
        for (const body of [{}, { ownRows: [] }, { ownRows: [row] }, null]) {
          const refused = await post(body);
          expect({ body, status: refused.status, code: refused.body.code }).toEqual({ body, status: 400, code: "invalid" });
        }
        expect((await post({})).body.details).toEqual(["Say which table to use: tableId is the id of a table, or null for no table."]);
        expect((await rows()).n).toBe(count);
        expect(await inUse()).toMatchObject({ id: own.body.current.id, tableId: "own", ownRows: [row] });
        // "No table", said on purpose, still switches the check off, as before.
        const off = await post({ tableId: null });
        expect(off.status).toBe(200);
        expect(off.body.current).toMatchObject({ tableId: null, ownRows: [] });
        expect((await rows()).n).toBe(count + 1);
      } finally {
        // Back to what was in use before this test (nothing, on a fresh database).
        await q(`delete from la_limit_tables where picked_at > $1`, [before?.pickedAt ?? "1970-01-01"]);
      }
    });

    test("when the mission is completed both rights end at once, and come back with it", async () => {
      await setMissionStatus(A, "completed");
      expect((await putSettings(people.lead, A.id, { recoveryRoundMinutes: 25 })).body.code).toBe("not_allowed");
      expect((await getSettings(people.lead, A.id)).body.canEdit).toBe(false);
      expect((await saveDrug(people.lead, drugBody(newKey("drug")))).body.code).toBe("not_allowed");
      expect((await saveTemplate(people.lead, templateBody(newKey("tpl")))).body.code).toBe("not_allowed");
      // An admin still may.
      expect((await putSettings(people.admin, A.id, { recoveryRoundMinutes: 20 })).status).toBe(200);
      await setMissionStatus(A, "active");
      expect((await putSettings(people.lead, A.id, { recoveryRoundMinutes: 20 })).status).toBe(200);
    });

    test("a lead of a completed mission only has neither right", async () => {
      expect((await putSettings(people.leadOfC, C.id, { dripFigure: true })).body.code).toBe("not_allowed");
      expect((await saveDrug(people.leadOfC, drugBody(newKey("drug")))).body.code).toBe("not_allowed");
    });

    test("when the marker is taken away both rights end at once", async () => {
      await unmark(people.lead, A, "anesthesia_lead");
      expect((await putSettings(people.lead, A.id, { recoveryRoundMinutes: 25 })).body.code).toBe("not_allowed");
      expect((await saveDrug(people.lead, drugBody(newKey("drug")))).body.code).toBe("not_allowed");
      expect((await move(people.lead, requestId, "give_to", people.anes2.userId)).body.code).toBe("not_allowed");
      await marker(people.lead, A, "anesthesia_lead");
      expect((await putSettings(people.lead, A.id, { recoveryRoundMinutes: 20 })).status).toBe(200);
    });

    test("when the lead leaves the mission the marker that stays gives nothing; rejoining gives it back", async () => {
      await leave(people.lead, A);
      expect(await everyRight(people.lead, requestId)).toEqual(NOTHING_AS_OUTSIDER);
      await join(people.lead, A);
      expect((await putSettings(people.lead, A.id, { recoveryRoundMinutes: 20 })).status).toBe(200);
    });

    test("an ex-member with a leftover marker: every new right refused, with the switch on", async () => {
      expect((await one<{ n: number }>(`select count(*)::int as n from mission_roles where user_id = $1 and role = 'anesthesia_lead'`, [people.exLead.userId])).n).toBe(1);
      expect(await membership.isMissionMember(appDb, people.exLead.userId, A.id)).toBe(false);
      expect(await everyRight(people.exLead, requestId)).toEqual(NOTHING_AS_OUTSIDER);
      expect((await move(people.exLead, requestId, "take")).status).toBe(404);
      expect(await chartOf(people.exLead, patientId)).toBe("denied");
    });

    test("an account holding only a surgical_lead row gets nothing: the same answers before and after the row", async () => {
      const before = await everyRight(people.label, requestId);
      const takeBefore = await move(people.label, requestId, "take");
      await marker(people.label, A, "surgical_lead");
      const after = await everyRight(people.label, requestId);
      const takeAfter = await move(people.label, requestId, "take");
      expect(before).toEqual(NOTHING_AS_MEMBER);
      expect(after).toEqual(before);
      expect(takeAfter).toEqual(takeBefore);
      expect(takeAfter.body.code).toBe("not_allowed");
      expect(await chartOf(people.label, patientId)).toBe("denied");
      // And as someone who left with the row still there.
      await leave(people.label, A);
      expect(await everyRight(people.label, requestId)).toEqual(NOTHING_AS_OUTSIDER);
      await join(people.label, A);
    });

    test("a planner's marker gives none of the lead's rights either", async () => {
      expect(await everyRight(people.planner, requestId)).toEqual(NOTHING_AS_MEMBER);
    });
  });

  // ── Requests ─────────────────────────────────────────────────────────────────────────────

  describe("the lists' History and the admin's switch", () => {
    const history = (as: UserSession | null, query = "") => call(as, listChangesRoute.GET as Handler, "GET", `/api/anesthesia/list-changes${query}`);
    const saveProfile = (as: UserSession | null, body: Record<string, unknown>) => call(as, orgProfileRoute.POST as Handler, "POST", "/api/admin/POST/org-profile", body);
    const say = (a: Answer) => `${a.status}${a.body?.code ? ` ${a.body.code}` : ""}`;
    const pause = () => new Promise((done) => setTimeout(done, 5));
    const switchInTable = async () => (await one<{ on: boolean }>(`select anesthesia_leads_edit_lists as on from organization_profile where id = 1`)).on;
    /** Everyone who is neither an admin nor a lead of a running mission they are on. */
    const NOBODY = ["anes", "surgeon", "planner", "triage", "exLead", "label", "outsider", "leadOfC"];
    const EVERYONE = ["admin", "adminDoc", "lead", ...NOBODY];
    type Line = { id: string; list: string; rowKey: string; change: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; byName: string; byAs: string; missionId: string | null; at: string };

    beforeAll(async () => {
      // A label that gives nothing: an account holding only the surgical lead's marker.
      const has = await q(`select 1 from mission_roles where user_id = $1 and role = 'surgical_lead'`, [people.label.userId]);
      if (has.length === 0) await marker(people.label, A, "surgical_lead");
      await setFeature(true);
    });

    afterAll(async () => {
      await setSwitch(false);
      await setFeature(true);
    });

    test("who is answered: an admin always; a lead only while the switch is on; nobody else", async () => {
      for (const on of [false, true]) {
        await setSwitch(on);
        const got: Record<string, string> = {};
        for (const name of EVERYONE) got[name] = say(await history(people[name]));
        expect({ on, ...got }).toEqual({
          on,
          admin: "200",
          adminDoc: "200",
          lead: on ? "200" : "404 not_found",
          ...Object.fromEntries(NOBODY.map((name) => [name, "404 not_found"])),
        });
      }
      expect((await history(null)).status).toBe(401);
    });

    test("what the answer says the caller may change and what the two lists' POSTs let through never disagree", async () => {
      const post: Record<string, (who: UserSession, key: string) => Promise<Answer>> = {
        drug_list: (who, key) => saveDrug(who, drugBody(key)),
        case_templates: (who, key) => saveTemplate(who, templateBody(key)),
      };
      for (const on of [false, true]) {
        await setSwitch(on);
        for (const name of EVERYONE) {
          const answer = await history(people[name]);
          const mayChange: string[] = answer.status === 200 ? answer.body.about.mayChange : [];
          for (const list of LEAD_EDITABLE_LISTS) {
            const saved = await post[list](people[name], newKey("agree"));
            expect({ on, name, list, saved: saved.status === 200 }).toEqual({ on, name, list, saved: mayChange.includes(list) });
          }
          if (answer.status !== 200) continue;
          // Both lists or neither, the capacity, and the switch as it stands.
          expect(answer.body.about).toEqual({ as: people[name].isAdmin ? "admin" : "anesthesia_lead", mayChange: [...LEAD_EDITABLE_LISTS], leadsMayChange: on });
        }
      }
    });

    test("the lines: newest first, an admin's and a lead's with the capacity each acted in; one list when asked", async () => {
      await setSwitch(true);
      const drugKey = newKey("hist");
      const templateKey = newKey("hist");
      expect((await saveDrug(people.admin, drugBody(drugKey))).status).toBe(200);
      await pause();
      expect((await saveDrug(people.lead, drugBody(drugKey, { name: "Made-up renamed drug" }))).status).toBe(200);
      await pause();
      expect((await saveTemplate(people.lead, templateBody(templateKey))).status).toBe(200);

      const all = await history(people.admin);
      expect(all.status).toBe(200);
      const changes: Line[] = all.body.changes;
      const mine = changes.filter((c) => [drugKey, templateKey].includes(c.rowKey));
      expect(mine.map((c) => [c.list, c.change, c.byName, c.byAs, c.missionId])).toEqual([
        ["case_templates", "added", "Made-up lead", "anesthesia_lead", A.id],
        ["drug_list", "changed", "Made-up lead", "anesthesia_lead", A.id],
        ["drug_list", "added", "Made-up admin", "admin", null],
      ]);
      // What it was and what it is.
      expect([mine[1].before?.name, mine[1].after?.name]).toEqual([`Made-up drug ${drugKey}`, "Made-up renamed drug"]);
      // The admins' notice of a lead's change leads to where this History is shown.
      const noticed = await q<{ redirect_to: string }>(
        `select distinct redirect_to from notifications where source_id = $1 and (message like '% changed the drug list as %' or message like '% changed the case templates as %')`,
        [people.lead.userId],
      );
      expect(noticed).toEqual([{ redirect_to: "/admin?section=beta-features" }]);
      expect(mine[2].before).toBeNull();
      // Newest first over the whole answer, and never more than the cap.
      const times = changes.map((c) => c.at);
      expect([...times].sort().reverse()).toEqual(times);
      expect(changes.length).toBeLessThanOrEqual(LIST_CHANGES_MAX);
      // A line is the stored line: the name kept with it, and nothing else about a person.
      expect(Object.keys(mine[0]).sort()).toEqual(["after", "at", "before", "byAs", "byId", "byName", "change", "id", "list", "missionId", "rowKey"]);

      // The lead reads the same lines, the admin's among them.
      const asLead = await history(people.lead);
      expect((asLead.body.changes as Line[]).filter((c) => [drugKey, templateKey].includes(c.rowKey)).map((c) => c.id)).toEqual(mine.map((c) => c.id));

      // One list when asked.
      const drugs: Line[] = (await history(people.admin, "?list=drug_list")).body.changes;
      expect(drugs.every((c) => c.list === "drug_list")).toBe(true);
      expect(drugs.filter((c) => c.rowKey === drugKey)).toHaveLength(2);
      const templates: Line[] = (await history(people.lead, "?list=case_templates")).body.changes;
      expect(templates.every((c) => c.list === "case_templates")).toBe(true);
      expect(templates.filter((c) => c.rowKey === templateKey)).toHaveLength(1);

      // A list that is neither of the two: said so to one who may read; one who may not gets
      // the same answer as ever, whatever they sent.
      expect(say(await history(people.admin, "?list=la_limit_tables"))).toBe("400 invalid");
      expect(say(await history(people.surgeon, "?list=la_limit_tables"))).toBe("404 not_found");
      expect(say(await history(people.surgeon, "?list=drug_list"))).toBe("404 not_found");
    });

    test("reading the History writes nothing: no line, no notice, no chart opened", async () => {
      await setSwitch(true);
      const count = async () =>
        (
          await one<{ lines: number; notices: number; opened: number }>(
            `select (select count(*)::int from anesthesia_list_changes) as lines,
                    (select count(*)::int from notifications) as notices,
                    (select count(*)::int from chart_access_log) as opened`,
          )
        );
      const before = await count();
      for (const name of ["admin", "lead", "surgeon"]) await history(people[name]);
      expect(await count()).toEqual(before);
    });

    test("with the Beta feature off it is refused as the record's other routes are", async () => {
      await setSwitch(true);
      await setFeature(false);
      try {
        for (const name of ["admin", "lead", "surgeon"]) expect({ name, said: say(await history(people[name])) }).toEqual({ name, said: "403 feature_off" });
      } finally {
        await setFeature(true);
      }
    });

    test("the switch is saved by an admin through the organization's profile; a lead's next save and read follow it", async () => {
      await setSwitch(false);
      // Nobody but an admin saves it, the lead included.
      for (const name of ["lead", "surgeon", "planner", "label"]) expect({ name, status: (await saveProfile(people[name], { anesthesiaLeadsEditLists: true })).status }).toEqual({ name, status: 403 });
      expect(await switchInTable()).toBe(false);
      // On or off, nothing else.
      expect((await saveProfile(people.admin, { anesthesiaLeadsEditLists: "yes" })).status).toBe(400);
      expect(await switchInTable()).toBe(false);

      expect((await saveProfile(people.admin, { anesthesiaLeadsEditLists: true })).status).toBe(200);
      expect(await switchInTable()).toBe(true);
      expect(say(await history(people.lead))).toBe("200");
      const key = newKey("sw");
      expect((await saveDrug(people.lead, drugBody(key))).status).toBe(200);

      // Saving another part of the profile leaves the switch as it is.
      expect((await saveProfile(people.admin, { showPoweredBy: true })).status).toBe(200);
      expect(await switchInTable()).toBe(true);

      // Off while the lead has the row open: the next save is refused with the plan's sentence,
      // nothing is stored, and the History is closed to the lead again.
      expect((await saveProfile(people.adminDoc, { anesthesiaLeadsEditLists: false })).status).toBe(200);
      const refused = await saveDrug(people.lead, drugBody(key, { name: "Typed while it was switched off" }));
      expect(refused).toEqual({ status: 403, body: { error: "An admin has switched this off. Your change was not saved.", code: "lists_switch_off" } });
      expect((await one<{ name: string }>(`select name from drug_list where key = $1`, [key])).name).toBe(`Made-up drug ${key}`);
      expect(say(await history(people.lead))).toBe("404 not_found");

      // The admin reads the lead's change from before, and nothing of the refused one.
      const lines: Line[] = (await history(people.admin, "?list=drug_list")).body.changes;
      expect(lines.filter((c) => c.rowKey === key).map((c) => [c.change, c.byAs, c.byName])).toEqual([["added", "anesthesia_lead", "Made-up lead"]]);
    });

    test("a row someone changed meanwhile: the drug list refuses with who and when, as the templates do", async () => {
      await setSwitch(true);
      const key = newKey("stale");
      const first = await saveDrug(people.admin, drugBody(key));
      await pause();
      const second = await saveDrug(people.admin, drugBody(key, { name: "Changed by the admin", basedOnUpdatedAt: first.body.drug.updatedAt }));
      expect(second.status).toBe(200);
      const stale = await saveDrug(people.lead, drugBody(key, { name: "Typed by the lead", basedOnUpdatedAt: first.body.drug.updatedAt }));
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: "changed_meanwhile", changedByName: "Made-up admin", changedAt: second.body.drug.updatedAt });
      expect((await one<{ name: string }>(`select name from drug_list where key = $1`, [key])).name).toBe("Changed by the admin");
      // The refused save left no line.
      const lines: Line[] = (await history(people.admin, "?list=drug_list")).body.changes;
      expect(lines.filter((c) => c.rowKey === key).map((c) => [c.change, c.byAs])).toEqual([
        ["changed", "admin"],
        ["added", "admin"],
      ]);
    });
  });

  describe("asking for anesthesia", () => {
    test("an open request opens no chart, for anyone; taking adds the care-team place; giving back takes it away again", async () => {
      const patientId = await patient(A);
      const watched = [people.lead, people.anes, people.anes2, people.exLead, people.label, people.outsider, people.planner];
      const charts = async () => Object.fromEntries(await Promise.all(watched.map(async (w) => [w.lastName, await chartOf(w, patientId)] as const)));
      const closed = Object.fromEntries(watched.map((w) => [w.lastName, "denied"]));
      expect(await charts()).toEqual(closed);

      const asked = await ask(people.surgeon, patientId);
      expect(asked.status).toBe(201);
      const id = asked.body.request.id;
      // Open and untaken: nobody's chart access changed, the lead's included.
      expect(await charts()).toEqual(closed);
      expect(await careTeamRow(people.anes, patientId)).toEqual([]);
      // The queue line can be read without the chart.
      expect((await readRequest(people.anes, id)).status).toBe(200);
      expect(await charts()).toEqual(closed);

      const taken = await move(people.anes, id, "take");
      expect(taken.status).toBe(200);
      expect(taken.body.request).toMatchObject({ heldById: people.anes.userId, heldByName: "Made-up anes" });
      expect(await charts()).toEqual({ ...closed, anes: "allowed" });
      const [place] = await careTeamRow(people.anes, patientId);
      expect(place).toMatchObject({ role: "assistant", is_lead: false, removed_at: null });
      expect(new Date(taken.body.request.heldSince).getTime()).toBe(new Date(place.assigned_at).getTime());

      const back = await move(people.anes, id, "give_back");
      expect(back.status).toBe(200);
      expect(back.body.request).toMatchObject({ heldById: null, heldByName: null, heldSince: null, closedAt: null });
      expect(await charts()).toEqual(closed);
      expect((await careTeamRow(people.anes, patientId))[0].removed_at).not.toBeNull();
      expect(back.body.events.map((e: { what: string }) => e.what)).toEqual(["asked", "told", "taken", "given_back"]);
    });

    test("a person who was on the care team before keeps their place when they give the request back", async () => {
      const patientId = await patient(A);
      await q(`insert into patient_care_team (patient_id, user_id, role, is_lead, assigned_at) values ($1, $2, 'assistant', false, now() - interval '2 days')`, [
        patientId,
        people.anes2.userId,
      ]);
      expect(await chartOf(people.anes2, patientId)).toBe("allowed");
      const id = (await ask(people.surgeon, patientId)).body.request.id;
      expect((await move(people.anes2, id, "take")).status).toBe(200);
      expect((await move(people.anes2, id, "give_back")).status).toBe(200);
      const [place] = await careTeamRow(people.anes2, patientId);
      expect(place.removed_at).toBeNull();
      expect(await chartOf(people.anes2, patientId)).toBe("allowed");
    });

    test("a taker who was put on a case meanwhile keeps the place too", async () => {
      const patientId = await patient(A);
      const id = (await ask(people.surgeon, patientId, { reason: "assessment" })).body.request.id;
      expect((await move(people.anes, id, "take")).status).toBe(200);
      const made = await postCase(people.anes, shortBody(patientId, { kind: undefined, shortKind: undefined, operation: "Made-up operation", staffingMode: "provider", monitors: MONITORS }));
      expect(made.status).toBe(201);
      // An operation does not close a request for an assessment.
      expect((await readRequest(people.anes, id)).body.request.closedAt).toBeNull();
      expect((await move(people.anes, id, "give_back")).status).toBe(200);
      expect((await careTeamRow(people.anes, patientId))[0].removed_at).toBeNull();
    });

    test("now tells the mission's anesthesia staff and its lead once, and says how many", async () => {
      const patientId = await patient(A);
      const asked = await ask(people.surgeon, patientId, { reason: "airway_help" });
      expect(asked.status).toBe(201);
      expect(asked.body.told).toBe(3);
      expect(asked.body.request).toMatchObject({ missionId: A.id, scopeKey: A.id, urgency: "now", recipientCount: 3, askedById: people.surgeon.userId });
      const id = asked.body.request.id;
      for (const who of [people.anes, people.anes2, people.lead]) {
        expect(await toldOf(who, id)).toEqual(["Made-up surgeon asked for anesthesia (Z.M.): Airway help, now."]);
      }
      // Not the asker, not a planner, not a member without the specialty, not someone who left,
      // not anesthesia staff of another mission.
      for (const who of [people.surgeon, people.planner, people.label, people.exLead, people.outsider, people.admin]) {
        expect({ who: who.lastName, told: await toldOf(who, id) }).toEqual({ who: who.lastName, told: [] });
      }
    });

    test("later sends nothing; what was typed under Other is never in a notice", async () => {
      const patientId = await patient(A);
      const later = await ask(people.surgeon, patientId, { urgency: "later", wantedOn: "2027-01-05" });
      expect(later.body).toMatchObject({ told: 0, request: { urgency: "later", wantedOn: "2027-01-05", recipientCount: 0 } });
      expect(await toldOf(people.anes, later.body.request.id)).toEqual([]);

      const other = await ask(people.surgeon, await patient(A), { reason: "other", reasonOther: "Made-up diagnosis words" });
      expect(other.status).toBe(201);
      const messages = await toldOf(people.anes, other.body.request.id);
      expect(messages).toEqual(["Made-up surgeon asked for anesthesia (Z.M.): Other, now."]);
    });

    test("one open request per patient: the second is refused and carries the open one", async () => {
      const patientId = await patient(A);
      const first = await ask(people.surgeon, patientId, { urgency: "later" });
      const second = await ask(people.triage, patientId, { urgency: "later" });
      expect(second.status).toBe(409);
      expect(second.body.code).toBe("request_open");
      expect(second.body.request.id).toBe(first.body.request.id);
      // Withdrawn by the asker, the patient can be asked for again.
      expect((await move(people.surgeon, first.body.request.id, "withdraw")).body.request.closeReason).toBe("withdrawn");
      expect((await ask(people.triage, patientId, { urgency: "later" })).status).toBe(201);
    });

    test("two takers: the first is kept, the second is told who took it", async () => {
      const patientId = await patient(A);
      const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
      const [a, b] = await Promise.all([move(people.anes, id, "take"), move(people.anes2, id, "take")]);
      const statuses = [a.status, b.status].sort();
      expect(statuses).toEqual([200, 409]);
      const lost = a.status === 409 ? a : b;
      const won = a.status === 200 ? a : b;
      expect(lost.body.code).toBe("already_taken");
      expect(lost.body.request.heldById).toBe(won.body.request.heldById);
      expect(lost.body.error).toContain(won.body.request.heldByName);
      // Taking it again by the holder changes nothing and writes no second line.
      const holder = won.body.request.heldById === people.anes.userId ? people.anes : people.anes2;
      const again = await move(holder, id, "take");
      expect(again.status).toBe(200);
      expect(again.body.events.filter((e: { what: string }) => e.what === "taken")).toHaveLength(1);
      expect(await toldOf(people.surgeon, id)).toEqual([`${won.body.request.heldByName} took your request for anesthesia (Z.M.).`]);
    });

    test("who may take: anesthesia staff on the mission, the lead, a clinician admin; nobody else", async () => {
      for (const [who, expected] of [
        [people.surgeon, 403],
        [people.planner, 403],
        [people.triage, 403],
        [people.admin, 403],
        [people.outsider, 404],
        [people.lead, 200],
        [people.adminDoc, 200],
        [people.anes, 200],
      ] as const) {
        const patientId = await patient(A);
        const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
        const chartBefore = await chartOf(who, patientId);
        const taken = await move(who, id, "take");
        expect({ who: who.lastName, status: taken.status }).toEqual({ who: who.lastName, status: expected });
        expect({ who: who.lastName, chart: await chartOf(who, patientId) }).toEqual({ who: who.lastName, chart: expected === 200 ? "allowed" : chartBefore });
        expect(await careTeamRow(who, patientId)).toHaveLength(expected === 200 ? 1 : 0);
      }
    });

    test("a lead whose account is not a clinician takes nothing and is given nothing; the lead's other rights stay", async () => {
      const lead = await person("triageLead", { type: TRIAGE });
      await join(lead, A);
      await marker(lead, A, "anesthesia_lead");
      try {
        const patientId = await patient(A);
        const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
        const chartBefore = await chartOf(lead, patientId);
        const taken = await move(lead, id, "take");
        expect(taken.status).toBe(403);
        expect(taken.body).toMatchObject({ code: "not_allowed", error: "Only a clinician can take a request: anesthesia staff on this mission, the mission's head of anesthesia, or an admin." });
        const handed = await move(people.admin, id, "give_to", lead.userId);
        expect(handed.status).toBe(400);
        expect(handed.body.details).toEqual(["That person could not take this request."]);
        expect(await careTeamRow(lead, patientId)).toEqual([]);
        expect(await chartOf(lead, patientId)).toBe(chartBefore);
        expect((await one(`select held_by_id from anesthesia_requests where id = $1`, [id])).held_by_id).toBeNull();
        // Settings, give to, withdraw: as for any lead.
        expect((await putSettings(lead, A.id, { recoveryRoundMinutes: 20 })).status).toBe(200);
        expect((await move(lead, id, "give_to", people.anes.userId)).status).toBe(200);
        expect((await move(lead, id, "withdraw")).status).toBe(200);
      } finally {
        await q(`delete from mission_roles where user_id = $1`, [lead.userId]);
        await leave(lead, A);
        await q(`update mission_anesthesia_settings set updated_by_id = $2, updated_by_name = 'Made-up lead' where scope_key = $1`, [A.id, people.lead.userId]);
      }
    });

    test("give to a named person: the lead and admins, to someone who could take it; each move tells who it should", async () => {
      const patientId = await patient(A);
      const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
      expect((await move(people.anes, id, "give_to", people.anes2.userId)).body.code).toBe("not_allowed");
      const notOne = await move(people.lead, id, "give_to", people.surgeon.userId);
      expect(notOne.status).toBe(400);
      expect(notOne.body.details).toEqual(["That person could not take this request."]);
      expect((await move(people.lead, id, "give_to", people.outsider.userId)).status).toBe(400);
      expect((await move(people.lead, id, "give_to", people.exLead.userId)).status).toBe(400);
      expect((await move(people.lead, id, "give_to", unknown())).status).toBe(400);

      const given = await move(people.lead, id, "give_to", people.anes.userId);
      expect(given.status).toBe(200);
      expect(given.body.request).toMatchObject({ heldById: people.anes.userId });
      expect(given.body.events.at(-1)).toMatchObject({ what: "given_to", byId: people.lead.userId, toId: people.anes.userId, toName: "Made-up anes" });
      expect(await chartOf(people.anes, patientId)).toBe("allowed");
      expect(await toldOf(people.anes, id)).toEqual(["Made-up lead gave you a request for anesthesia (Z.M.): Nerve block, later."]);

      // An admin gives it on: the first holder's place, which holding gave, goes with it.
      const moved = await move(people.admin, id, "give_to", people.anes2.userId);
      expect(moved.status).toBe(200);
      expect(await chartOf(people.anes, patientId)).toBe("denied");
      expect(await chartOf(people.anes2, patientId)).toBe("allowed");

      // Close: the holder, the lead and admins. Then nothing more can be done with it.
      expect((await move(people.surgeon, id, "close")).body.code).toBe("not_allowed");
      const done = await move(people.anes2, id, "close");
      expect(done.body.request).toMatchObject({ closeReason: "done", closedById: people.anes2.userId });
      for (const action of ["take", "give_back", "withdraw", "close"]) {
        const late = await move(people.lead, id, action);
        expect({ action, status: late.status, code: late.body.code }).toEqual({ action, status: 409, code: "request_closed" });
      }
      expect((await toldOf(people.surgeon, id)).at(-1)).toBe("Made-up anes2 closed your request for anesthesia (Z.M.).");
      // The taker stays on the care team after a close.
      expect(await chartOf(people.anes2, patientId)).toBe("allowed");
    });

    test("withdraw: the asker, the lead and admins; the taker is told and stays on the care team", async () => {
      const patientId = await patient(A);
      const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
      await move(people.anes, id, "take");
      expect((await move(people.anes, id, "withdraw")).body.code).toBe("not_allowed");
      expect((await move(people.surgeon, id, "withdraw")).status).toBe(200);
      expect((await toldOf(people.anes, id)).at(-1)).toBe("Made-up surgeon withdrew the request for anesthesia (Z.M.).");
      expect(await chartOf(people.anes, patientId)).toBe("allowed");
    });

    test("the queue: a mission's requests for its members, open ones first; a patient's for whoever may open the chart", async () => {
      const mine = await queue(people.anes, `missionId=${A.id}`);
      expect(mine.status).toBe(200);
      const open = mine.body.requests.map((r: { closedAt: string | null }) => r.closedAt === null);
      expect(open.indexOf(false)).toBeGreaterThan(0);
      expect(open.slice(open.indexOf(false)).every((o: boolean) => !o)).toBe(true);
      expect(mine.body.requests.every((r: { missionId: string }) => r.missionId === A.id)).toBe(true);
      const patientId = mine.body.requests[0].patientId;
      expect((await queue(people.surgeon, `patientId=${patientId}`)).body.requests.length).toBeGreaterThan(0);
      expect((await queue(people.anes, "")).status).toBe(400);
      expect((await queue(null, `missionId=${A.id}`)).status).toBe(401);
    });

    test("a mission whose anesthesia is given by local staff sends no notice", async () => {
      await q(`insert into mission_case_settings (mission_id, scope_key, anesthesia_source) values ($1::uuid, $1::text, 'local_staff')`, [A.id]);
      try {
        const asked = await ask(people.surgeon, await patient(A));
        expect(asked.body).toMatchObject({ told: 0, request: { recipientCount: 0 } });
        expect(await toldOf(people.anes, asked.body.request.id)).toEqual([]);
        await requests.sweepUntakenRequests(new Date(Date.now() + 60 * 60_000));
        expect((await one(`select told_again_at from anesthesia_requests where id = $1`, [asked.body.request.id])).told_again_at).toBeNull();
        expect(await toldOf(people.lead, asked.body.request.id)).toEqual([]);
        expect(await toldOf(people.surgeon, asked.body.request.id)).toEqual([]);
        await move(people.surgeon, asked.body.request.id, "withdraw");
      } finally {
        await q(`delete from mission_case_settings where scope_key = $1`, [A.id]);
      }
    });

    test("nobody to tell: the request is saved, the asker reads that nobody was told, and admins get one notice", async () => {
      const patientId = await patient(B, [FOOT]);
      await join(people.planner, B);
      try {
        // The only anesthesia person on B asks: there is nobody else to tell, and B has no lead.
        await q(`insert into patient_care_team (patient_id, user_id, role) values ($1, $2, 'assistant')`, [patientId, people.outsider.userId]);
        const asked = await ask(people.outsider, patientId);
        expect(asked.status).toBe(201);
        expect(asked.body).toMatchObject({ told: 0, request: { recipientCount: 0, missionId: B.id } });
        expect(asked.body.events.map((e: { what: string }) => e.what)).toEqual(["asked"]);
        const told = await toldOf(people.admin, asked.body.request.id);
        expect(told).toHaveLength(1);
        expect(told[0]).toContain("Nobody could be told");
        expect(told[0]).toContain(B.name);
      } finally {
        await leave(people.planner, B);
      }
    });

    test("still not taken: told once more after the wait, the asker told it was passed up, never a third time", async () => {
      const patientId = await patient(A);
      // The other tests' open requests are not this test's: they count as passed up already.
      await q(`update anesthesia_requests set told_again_at = now() where told_again_at is null and closed_at is null`);
      const taken = (await ask(people.surgeon, await patient(A))).body.request.id;
      await move(people.anes, taken, "take");
      const later2 = (await ask(people.surgeon, await patient(A), { urgency: "later" })).body.request.id;
      const id = (await ask(people.surgeon, patientId)).body.request.id;
      // Before the wait is over nothing is sent.
      expect(await requests.sweepUntakenRequests(new Date(Date.now() + (REQUEST_TOLD_AGAIN_MINUTES - 1) * 60_000))).toBe(0);
      const later = new Date(Date.now() + (REQUEST_TOLD_AGAIN_MINUTES + 1) * 60_000);
      const sent = await requests.sweepUntakenRequests(later);
      expect(sent).toBe(3);
      const again = "Not taken after 10 minutes: Made-up surgeon asked for anesthesia (Z.M.): Nerve block.";
      expect((await toldOf(people.lead, id)).at(-1)).toBe(again);
      expect(await toldOf(people.planner, id)).toEqual([again]);
      expect((await toldOf(people.surgeon, id)).at(-1)).toContain("were told again");
      // Staff who are neither lead nor planner are not told a second time; nor is someone who left.
      expect(await toldOf(people.anes, id)).toHaveLength(1);
      expect(await toldOf(people.exLead, id)).toEqual([]);
      const row = await one(`select told_again_at from anesthesia_requests where id = $1`, [id]);
      expect(row.told_again_at).not.toBeNull();
      expect((await readRequest(people.surgeon, id)).body.events.map((e: { what: string }) => e.what)).toEqual(["asked", "told", "told_again"]);

      // Never a third time, however often the sweep runs.
      expect(await requests.sweepUntakenRequests(new Date(later.getTime() + 60 * 60_000))).toBe(0);
      expect(await requests.sweepUntakenRequests(new Date(later.getTime() + 120 * 60_000))).toBe(0);
      expect(await toldOf(people.planner, id)).toHaveLength(1);
      // A taken request and a later one are never passed up.
      const untouched = await q(`select told_again_at from anesthesia_requests where id = any($1::uuid[])`, [[taken, later2]]);
      expect(untouched.map((r) => r.told_again_at)).toEqual([null, null]);
      expect(await toldOf(people.planner, taken)).toEqual([]);
      expect(await toldOf(people.planner, later2)).toEqual([]);
      await move(people.surgeon, id, "withdraw");
    });

    test("a short case closes the patient's request; an unrelated operation does not; the asker is told once", async () => {
      const patientId = await patient(A);
      const status = async () => (await one(`select status from patients where id = $1`, [patientId])).status;
      const statusBefore = await status();
      const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
      // An operation, with a request for a block: the request stays open.
      const operation = await postCase(people.surgeon, operationBody(patientId));
      expect(operation.status).toBe(201);
      expect(operation.body.case).toMatchObject({ kind: "operation", shortKind: null });
      expect((await readRequest(people.surgeon, id)).body.request.closedAt).toBeNull();

      await move(people.anes, id, "take");
      const body = shortBody(patientId);
      const short = await postCase(people.anes, body);
      expect(short.status).toBe(201);
      expect(short.body.case).toMatchObject({ kind: "short", shortKind: "nerve_block", status: "running", operation: "Nerve block", staffingMode: null, monitors: null, missionId: A.id });
      const stored = await one(`select kind, short_kind, planned_on::text as planned_on, mission_id, started_at from surgical_cases where id = $1`, [body.id]);
      expect(stored).toMatchObject({ kind: "short", short_kind: "nerve_block", mission_id: A.id, planned_on: body.createdAt.slice(0, 10) });
      expect(stored.started_at).not.toBeNull();
      // It never moves the patient's status.
      expect(await status()).toBe(statusBefore);

      const closed = await readRequest(people.surgeon, id);
      expect(closed.body.request).toMatchObject({ closeReason: "case_made", caseId: body.id, closedById: people.anes.userId });
      expect(closed.body.events.map((e: { what: string }) => e.what)).toEqual(["asked", "taken", "closed"]);
      expect((await toldOf(people.surgeon, id)).at(-1)).toBe("Your request for anesthesia (Z.M.) is closed: a case was made.");
      // Sent again, the case is answered unchanged and nothing is written or told twice.
      const again = await postCase(people.anes, body);
      expect(again.status).toBe(200);
      expect(again.body.case).toMatchObject({ kind: "short", shortKind: "nerve_block" });
      expect(await requests.settleRequestsClosedByCase()).toBe(0);
      expect((await readRequest(people.surgeon, id)).body.events).toHaveLength(3);
      expect((await toldOf(people.surgeon, id)).filter((m) => m.includes("a case was made"))).toHaveLength(1);

      // The cases the routes send carry their kind.
      const list = await call(people.surgeon, casesRoute.GET as Handler, "GET", `/api/anesthesia/cases?patientId=${patientId}`);
      expect(list.body.cases.map((c: { kind: string }) => c.kind).sort()).toEqual(["operation", "short"]);
    });

    test("a request for the operation is closed by the operation, and the sweep writes the line a list-made case left out", async () => {
      const patientId = await patient(A);
      const id = (await ask(people.surgeon, patientId, { reason: "operation", urgency: "later" })).body.request.id;
      // A case made by another route (the case list plans it): only the database closes the request.
      await q(
        `insert into surgical_cases (id, patient_id, mission_id, operation, status, created_at, created_by_id, created_by_name, device_id)
         values (gen_random_uuid(), $1, $2, 'Made-up planned operation', 'planned', now(), $3, 'Made-up planner', 'web')`,
        [patientId, A.id, people.planner.userId],
      );
      expect((await one(`select close_reason from anesthesia_requests where id = $1`, [id])).close_reason).toBe("case_made");
      expect((await readRequest(people.surgeon, id)).body.events.map((e: { what: string }) => e.what)).toEqual(["asked"]);
      expect(await requests.runAnesthesiaRequestSweep()).toBe(1);
      expect((await readRequest(people.surgeon, id)).body.events.map((e: { what: string }) => e.what)).toEqual(["asked", "closed"]);
      expect(await requests.runAnesthesiaRequestSweep()).toBe(0);
    });

    test("a short case needs no template, staffing or monitors, and is always started now", async () => {
      const patientId = await patient(A);
      expect((await postCase(people.surgeon, shortBody(patientId, { status: "planned" }))).status).toBe(400);
      expect((await postCase(people.surgeon, shortBody(patientId, { shortKind: undefined }))).status).toBe(400);
      expect((await postCase(people.surgeon, shortBody(patientId, { kind: "operation" }))).status).toBe(400);
      // A triage account cannot write to the record, as for any case.
      expect((await postCase(people.triage, shortBody(patientId))).body.code).toBe("not_allowed");
      const made = await postCase(people.surgeon, shortBody(patientId, { shortKind: "line", operation: "Made-up line" }));
      expect(made.body.case).toMatchObject({ kind: "short", shortKind: "line", operation: "Made-up line", templateKey: "" });
      // A dose on a short case goes through the same route and rules as any dose.
      const dose = await postEntry(people.surgeon, "doses", { ...entryBase(made.body.case.id, 0), drug: "Made-up drug", dose: 2, unit: "mg", route: "IV" });
      expect(dose.status).toBe(201);
    });
  });

  // ── What an answer says the caller may do ────────────────────────────────────────────────

  describe("a request's answer says what the caller may do", () => {
    const MOVES = ["take", "give_back", "give_to", "close", "withdraw"] as const;
    type State = "open" | "taken" | "closed";
    const made: string[] = [];
    /** A new patient with a request in this state: asked by the surgeon, taken by anes, or withdrawn. */
    async function requestIn(state: State): Promise<{ id: string; patientId: string }> {
      const patientId = await patient(A);
      const asked = await ask(people.surgeon, patientId, { urgency: "later" });
      expect(asked.status).toBe(201);
      const id = asked.body.request.id as string;
      made.push(id);
      if (state === "taken") expect((await move(people.anes, id, "take")).status).toBe(200);
      if (state === "closed") expect((await move(people.surgeon, id, "withdraw")).status).toBe(200);
      return { id, patientId };
    }

    test("the list of moves and PATCH never disagree: for each person, each state and each move", async () => {
      const callers = ["surgeon", "anes", "anes2", "lead", "adminDoc", "admin", "label", "planner", "triage"];
      const disagreements: string[] = [];
      let checked = 0;
      for (const state of ["open", "taken", "closed"] as const) {
        for (const name of callers) {
          const who = people[name];
          let r = await requestIn(state);
          for (const action of MOVES) {
            const read = await readRequest(who, r.id);
            expect(read.status).toBe(200);
            const listed = (read.body.about.moves as string[]).includes(action);
            // The queue's answer and the patient's answer say the same as the request's own.
            const inQueue = (await queue(who, `missionId=${A.id}`)).body.about[r.id].moves as string[];
            expect(inQueue).toEqual(read.body.about.moves);
            const done = await move(who, r.id, action, action === "give_to" ? people.anes2.userId : undefined);
            const carriedOut = done.status === 200;
            // The one move PATCH answers without doing anything: the holder tapping "take" again.
            const repeat = action === "take" && state === "taken" && name === "anes";
            if (repeat) {
              expect({ listed, status: done.status, heldById: done.body.request.heldById }).toEqual({ listed: false, status: 200, heldById: people.anes.userId });
            } else if (listed !== carriedOut) {
              disagreements.push(`${state} ${name} ${action}: listed ${listed}, PATCH ${done.status}`);
            }
            if (!carriedOut) expect([403, 409]).toContain(done.status);
            checked += 1;
            // A move that was carried out changed the request: the next move starts from the state again.
            if (carriedOut && !repeat) r = await requestIn(state);
          }
        }
      }
      expect(disagreements).toEqual([]);
      expect(checked).toBe(3 * callers.length * MOVES.length);
      // The requests this left open are closed, so later tests read a queue they know.
      await q(`update anesthesia_requests set closed_at = now(), close_reason = 'withdrawn' where id = any($1::uuid[]) and closed_at is null`, [made]);
      // A time limit of its own: 135 moves, each with its reads, take longer than the default five
      // seconds on a slow machine, and a test that is cut short has checked nothing.
    }, 60_000);

    test("who is offered what: the asker, the holder, the lead, admins, and nobody else", async () => {
      const open = await requestIn("open");
      const movesOf = async (name: string, id: string) => (await readRequest(people[name], id)).body.about.moves;
      expect(await movesOf("surgeon", open.id)).toEqual(["withdraw"]);
      expect(await movesOf("anes", open.id)).toEqual(["take"]);
      expect(await movesOf("lead", open.id)).toEqual(["take", "give_to", "close", "withdraw"]);
      expect(await movesOf("adminDoc", open.id)).toEqual(["take", "give_to", "close", "withdraw"]);
      // An admin whose account is not a clinician's hands a request on and never takes it.
      expect(await movesOf("admin", open.id)).toEqual(["give_to", "close", "withdraw"]);
      for (const name of ["label", "planner", "triage"]) expect(`${name}: ${await movesOf(name, open.id)}`).toBe(`${name}: `);

      const taken = await requestIn("taken");
      expect(await movesOf("anes", taken.id)).toEqual(["give_back", "close"]);
      expect(await movesOf("anes2", taken.id)).toEqual([]);
      expect(await movesOf("surgeon", taken.id)).toEqual(["withdraw"]);

      // Someone who may not see the request is told nothing about it, moves included.
      for (const name of ["outsider", "exLead", "leadOfC"]) expect(`${name}: ${(await readRequest(people[name], open.id)).status}`).toBe(`${name}: 404`);
      await move(people.surgeon, open.id, "withdraw");
      await move(people.surgeon, taken.id, "withdraw");
    });

    test("a queue line names the patient by initials and record number, and reading it opens no chart", async () => {
      const { id, patientId } = await requestIn("open");
      const stored = await one<{ mrn: unknown }>(`select mrn from patients where id = $1`, [patientId]);
      const before = await q(`select id from chart_access_log where patient_id = $1`, [patientId]);
      const answer = await queue(people.anes, `missionId=${A.id}`);
      expect(answer.status).toBe(200);
      const about = answer.body.about[id];
      expect(Object.keys(about).sort()).toEqual(
        ["askedByLeads", "canOpenChart", "casePlannedOn", "heldByLeads", "localStaff", "moves", "patientInitials", "recordNumber"].sort(),
      );
      expect(about).toMatchObject({ patientInitials: "Z.M.", canOpenChart: false, casePlannedOn: null, localStaff: false, askedByLeads: [], heldByLeads: [] });
      expect(about.recordNumber).toBe(stored.mrn == null ? null : String(stored.mrn));
      // Nothing of the patient beyond that: no name, and no part of the chart.
      const sent = JSON.stringify(answer.body);
      expect(sent).not.toContain("Zed");
      expect(sent).not.toContain("Madeup");
      expect(Object.keys(answer.body).sort()).toEqual(["about", "requests"]);
      // Reading the queue is no chart open: nothing was written to the record of chart access.
      expect(await chartOf(people.anes, patientId)).toBe("denied");
      expect((await q(`select id from chart_access_log where patient_id = $1 and user_id = $2`, [patientId, people.anes.userId])).length).toBe(0);
      expect((await q(`select id from chart_access_log where patient_id = $1`, [patientId])).length).toBe(before.length);
      // The asker, who could open the chart before, is offered the way to it; so is the taker, once they took it.
      expect((await queue(people.surgeon, `missionId=${A.id}`)).body.about[id].canOpenChart).toBe(true);
      expect((await move(people.anes, id, "take")).body.about.canOpenChart).toBe(true);
      expect((await queue(people.anes2, `missionId=${A.id}`)).body.about[id].canOpenChart).toBe(false);
      await move(people.surgeon, id, "withdraw");
    });

    test("leads carry their marker's name for a label; a planner's marker is no label", async () => {
      const patientId = await patient(A);
      await marker(people.surgeon, A, "surgical_lead");
      try {
        const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
        expect((await move(people.lead, id, "take")).status).toBe(200);
        const about = (await queue(people.triage, `missionId=${A.id}`)).body.about[id];
        expect(about).toMatchObject({ askedByLeads: ["surgical_lead"], heldByLeads: ["anesthesia_lead"] });
        expect((await move(people.lead, id, "give_back")).status).toBe(200);
        expect((await move(people.adminDoc, id, "give_to", people.anes.userId)).status).toBe(200);
        expect((await readRequest(people.planner, id)).body.about.heldByLeads).toEqual([]);
        await move(people.surgeon, id, "withdraw");
      } finally {
        await unmark(people.surgeon, A, "surgical_lead");
      }
    });

    test("who a request can be given to: asked for by someone who may give it, and every name is one PATCH takes", async () => {
      const { id } = await requestIn("taken");
      const people1 = (as: UserSession | null) => call(as, requestRoute.GET as Handler, "GET", `/api/anesthesia/requests/${id}?people=1`, undefined, { id });
      // Not asked for: no list. Asked for by someone who may not give: no list either.
      expect((await readRequest(people.lead, id)).body.giveTo).toBeUndefined();
      for (const name of ["surgeon", "anes", "anes2", "label", "triage"]) expect(`${name}: ${(await people1(people[name])).body.giveTo}`).toBe(`${name}: undefined`);
      const offered = (await people1(people.lead)).body.giveTo as { userId: string; name: string; leads: string[] }[];
      // Clinicians who could take it: the lead, the other anesthesia member, the clinician admin. Not the holder,
      // not the admin who is no clinician, not a member without the specialty, not someone of another mission.
      // (A seeded database has accounts of its own: an admin there who is a clinician is offered too.)
      expect(offered.map((c) => c.name).filter((name) => name.startsWith("Made-up "))).toEqual(["Made-up adminDoc", "Made-up anes2", "Made-up lead"]);
      expect(offered.find((c) => c.name === "Made-up lead")!.leads).toEqual(["anesthesia_lead"]);
      for (const candidate of offered) {
        const { id: other } = await requestIn("open");
        expect(`${candidate.name}: ${(await move(people.lead, other, "give_to", candidate.userId)).status}`).toBe(`${candidate.name}: 200`);
        await move(people.surgeon, other, "withdraw");
      }
      // And a name that is not offered is refused when sent anyway.
      expect((await move(people.lead, id, "give_to", people.surgeon.userId)).status).toBe(400);
      await move(people.surgeon, id, "withdraw");
    });

    test("a patient's answer says whether one may ask: not while a request is open", async () => {
      const patientId = await patient(A);
      const none = await queue(people.surgeon, `patientId=${patientId}`);
      expect(none.body).toMatchObject({ requests: [], about: {}, mayAsk: true, localStaff: false });
      const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
      const open = await queue(people.surgeon, `patientId=${patientId}`);
      expect(open.body.mayAsk).toBe(false);
      expect(open.body.about[id]).toMatchObject({ moves: ["withdraw"], canOpenChart: true });
      expect((await ask(people.adminDoc, patientId)).status).toBe(409);
      await move(people.surgeon, id, "withdraw");
      expect((await queue(people.surgeon, `patientId=${patientId}`)).body.mayAsk).toBe(true);
      // Someone who cannot open the chart is told nothing, as before.
      expect((await queue(people.anes, `patientId=${patientId}`)).status).toBe(404);
    });

    test("a list with local staff says so, before asking and on the request", async () => {
      await q(`insert into mission_case_settings (mission_id, scope_key, anesthesia_source) values ($1::uuid, $1::text, 'local_staff')`, [A.id]);
      try {
        const patientId = await patient(A);
        expect((await queue(people.surgeon, `patientId=${patientId}`)).body.localStaff).toBe(true);
        const asked = await ask(people.surgeon, patientId);
        expect(asked.body).toMatchObject({ told: 0, about: { localStaff: true } });
        await move(people.surgeon, asked.body.request.id, "withdraw");
      } finally {
        await q(`delete from mission_case_settings where scope_key = $1`, [A.id]);
      }
    });

    test("a planned operation for the patient is named by its day, and only while the request is open", async () => {
      const patientId = await patient(A);
      const id = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
      await q(
        `insert into surgical_cases (id, patient_id, mission_id, operation, status, planned_on, created_at, created_by_id, created_by_name, device_id)
         values (gen_random_uuid(), $1, $2, 'Made-up planned operation', 'planned', '2031-03-04', now(), $3, 'Made-up planner', 'web')`,
        [patientId, A.id, people.planner.userId],
      );
      // An operation closes only a request that asked for the operation: this one stays open and names the day.
      const about = (await queue(people.anes, `missionId=${A.id}`)).body.about[id];
      expect(about.casePlannedOn).toBe("2031-03-04");
      expect((await readRequest(people.surgeon, id)).body.request.closedAt).toBeNull();
      await move(people.surgeon, id, "withdraw");
      // Closed: nothing more is said of the plan.
      expect((await queue(people.anes, `missionId=${A.id}`)).body.about[id]).toMatchObject({ casePlannedOn: null, moves: [], canOpenChart: false });
    });

    test("with the Beta feature off nothing is answered: no queue, no moves", async () => {
      const { id, patientId } = await requestIn("open");
      await setFeature(false);
      try {
        expect((await queue(people.lead, `missionId=${A.id}`)).status).toBe(403);
        expect((await queue(people.surgeon, `patientId=${patientId}`)).status).toBe(403);
        expect((await readRequest(people.lead, id)).status).toBe(403);
      } finally {
        await setFeature(true);
      }
      await move(people.surgeon, id, "withdraw");
    });
  });

  // ── Entries: drips and handoffs ──────────────────────────────────────────────────────────

  describe("drips and handoffs", () => {
    let patientId = "";
    let caseId = "";

    beforeAll(async () => {
      patientId = await patient(A);
      const made = await postCase(people.surgeon, operationBody(patientId));
      expect(made.status).toBe(201);
      caseId = made.body.case.id;
    });

    test("a step of a drip is stored once; the same id again changes nothing", async () => {
      const start = { ...entryBase(caseId, 20), infusionId: "", step: "start", drug: "Made-up drip", rate: 20, rateUnit: "ml/h" };
      start.infusionId = start.id;
      const first = await postEntry(people.surgeon, "infusion-steps", start);
      expect(first.status).toBe(201);
      expect(first.body).toMatchObject({ created: true, entry: { id: start.id, infusionId: start.id, step: "start", rate: 20, rateUnit: "ml/h", total: null, status: "final", authorId: people.surgeon.userId } });
      const again = await postEntry(people.surgeon, "infusion-steps", { ...start, rate: 99 });
      expect(again.status).toBe(200);
      expect(again.body).toMatchObject({ created: false, entry: { rate: 20 } });
      expect((await one<{ n: number }>(`select count(*)::int as n from case_infusion_steps where case_id = $1`, [caseId])).n).toBe(1);
    });

    test("a stop that arrives before its start is kept, and so is the start that follows", async () => {
      const startId = randomUUID();
      const stop = { ...entryBase(caseId, 5), infusionId: startId, step: "stop", drug: "Made-up second drip", total: 12, totalUnit: "ml", totalSource: "typed" };
      const stopped = await postEntry(people.surgeon, "infusion-steps", stop);
      expect(stopped.status).toBe(201);
      expect(stopped.body.entry).toMatchObject({ infusionId: startId, step: "stop", total: 12, totalUnit: "ml", totalSource: "typed", rate: null });
      const start = await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 15), id: startId, infusionId: startId, step: "start", drug: "Made-up second drip", rate: 5, rateUnit: "ml/h" });
      expect(start.status).toBe(201);
      const list = await listEntries(people.surgeon, "infusion-steps", caseId);
      expect(list.body.entries.filter((e: { infusionId: string }) => e.infusionId === startId).map((e: { step: string }) => e.step)).toEqual(["start", "stop"]);
    });

    test("the server works out no total and no rate: what was typed is what is stored", async () => {
      const startId = randomUUID();
      await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 12), id: startId, infusionId: startId, step: "start", drug: "Made-up third drip", rate: 0.5, rateUnit: "mcg/kg/min" });
      const stop = await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 2), infusionId: startId, step: "stop", drug: "Made-up third drip" });
      expect(stop.body.entry).toMatchObject({ total: null, totalUnit: null, totalSource: null, rate: null, rateUnit: null });
      expect((await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 2), infusionId: startId, step: "rate", drug: "Made-up third drip" })).status).toBe(400);
      expect((await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 2), infusionId: startId, step: "stop", drug: "Made-up third drip", total: 3 })).status).toBe(400);
    });

    test("a stored step is struck, never changed and never removed", async () => {
      const startId = randomUUID();
      await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 10), id: startId, infusionId: startId, step: "start", drug: "Made-up wrong drip", rate: 1, rateUnit: "ml/h" });
      const edit = await patchEntry(people.surgeon, "infusion-steps", startId, { rate: 2 });
      expect({ status: edit.status, code: edit.body.code }).toEqual({ status: 409, code: "append_only" });
      const struck = await patchEntry(people.surgeon, "infusion-steps", startId, { status: "entered_in_error", struckAt: at(0) });
      expect(struck.status).toBe(200);
      expect(struck.body.entry).toMatchObject({ status: "entered_in_error", rate: 1, struckById: people.surgeon.userId });
      expect((await one<{ n: number }>(`select count(*)::int as n from case_infusion_steps where id = $1`, [startId])).n).toBe(1);
      expect(Object.keys(entryRoute)).not.toContain("DELETE");
      expect(Object.keys(entriesRoute)).not.toContain("DELETE");
      expect(Object.keys(entriesRoute)).not.toContain("PUT");
    });

    test("a handoff names a place on the mission's list, and may name who took over", async () => {
      const ward = await postEntry(people.surgeon, "handoffs", { ...entryBase(caseId, 3), wentTo: "ward", receiverName: "Nurse Made-up", receiverRole: "Ward nurse" });
      expect(ward.status).toBe(201);
      expect(ward.body.entry).toMatchObject({ wentTo: "ward", wentToLabel: "Ward", receiverName: "Nurse Made-up", receiverRole: "Ward nurse", receiverUserId: null });

      // A place that is on no list is refused; once the lead adds it to the mission's list it is taken.
      const tent = { ...entryBase(caseId, 0), wentTo: "tent_two", wentToLabel: "Tent 2" };
      const refused = await postEntry(people.surgeon, "handoffs", tent);
      expect(refused.status).toBe(400);
      expect(refused.body.details).toEqual(["wentTo is not a place on this mission's list."]);
      const listed = await putSettings(people.lead, A.id, { destinations: [{ key: "ward", label: "Ward" }, { key: "tent_two", label: "Tent 2" }] });
      expect(listed.status).toBe(200);
      const taken = await postEntry(people.surgeon, "handoffs", { ...tent, enteredAt: new Date().toISOString(), happenedAt: new Date().toISOString() });
      expect(taken.status).toBe(201);
      // An account as receiver: its role is a label on the entry and gives that account nothing.
      const receiver = await postEntry(people.surgeon, "handoffs", { ...entryBase(caseId, 0), wentTo: "ward", receiverUserId: people.label.userId, receiverName: "Made-up label", receiverRole: MISSION_ROLE_LABELS.anesthesia_lead.label });
      expect(receiver.status).toBe(201);
      expect(await chartOf(people.label, patientId)).toBe("denied");
      expect((await putSettings(people.label, A.id, { dripFigure: true })).status).toBe(403);
      await putSettings(people.lead, A.id, { destinations: [] });
    });

    test("the whole record carries the drips, the handoffs and the kind", async () => {
      const record = await call(people.surgeon, caseRoute.GET as Handler, "GET", `/api/anesthesia/cases/${caseId}`, undefined, { caseId });
      expect(record.status).toBe(200);
      expect(record.body.case).toMatchObject({ id: caseId, kind: "operation", shortKind: null });
      expect(record.body.infusionSteps.length).toBeGreaterThanOrEqual(6);
      expect(record.body.handoffs).toHaveLength(3);
      expect(Array.isArray(record.body.doses)).toBe(true);
    });

    test("after signing, a handoff or a step is an addendum", async () => {
      for (const body of [{ status: "recovery" }, { status: "signed", signedAt: new Date().toISOString() }]) {
        const moved = await call(people.surgeon, caseRoute.PATCH as Handler, "PATCH", `/api/anesthesia/cases/${caseId}`, body, { caseId });
        expect(moved.status).toBe(200);
        expect(moved.body.case.kind).toBe("operation");
      }
      const late = { ...entryBase(caseId, 0), enteredAt: new Date(Date.now() + 1000).toISOString(), wentTo: "home" };
      const refused = await postEntry(people.surgeon, "handoffs", late);
      expect({ status: refused.status, code: refused.body.code }).toEqual({ status: 409, code: "case_signed" });
      const addendum = await postEntry(people.surgeon, "handoffs", { ...late, addendum: true });
      expect(addendum.status).toBe(201);
      expect(addendum.body.entry).toMatchObject({ wentTo: "home", addendum: true });
    });

    test("the first contract's entry routes answer as before", async () => {
      const other = await postCase(people.surgeon, operationBody(await patient(A)));
      const dose = await postEntry(people.surgeon, "doses", { ...entryBase(other.body.case.id, 0), drug: "Made-up drug", dose: 2, unit: "mg", route: "IV" });
      expect(dose.status).toBe(201);
      expect((await listEntries(people.surgeon, "doses", other.body.case.id)).body.entries).toHaveLength(1);
      expect((await postEntry(people.surgeon, "requests", {})).status).toBe(404);
      expect((await postEntry(people.surgeon, "drips", {})).status).toBe(404);
    });
  });

  // ── Outsiders ────────────────────────────────────────────────────────────────────────────

  describe("someone who may not see a thing gets the answer of a thing that does not exist", () => {
    let patientId = "";
    let caseId = "";
    let requestId = "";
    let stepId = "";
    let handoffId = "";

    beforeAll(async () => {
      patientId = await patient(A);
      caseId = (await postCase(people.surgeon, operationBody(patientId))).body.case.id;
      requestId = (await ask(people.surgeon, patientId, { reason: "assessment", urgency: "later" })).body.request.id;
      stepId = randomUUID();
      await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 5), id: stepId, infusionId: stepId, step: "start", drug: "Made-up drip", rate: 1, rateUnit: "ml/h" });
      handoffId = (await postEntry(people.surgeon, "handoffs", { ...entryBase(caseId, 1), wentTo: "ward" })).body.entry.id;
    });

    // Each row: the outsider asks for the real thing, then for an id that is nobody's.
    const rows: Array<[string, (who: UserSession, ids: { mission: string; patient: string; kase: string; request: string; step: string; handoff: string }) => Promise<Answer>]> = [
      ["GET /mission-settings", (who, id) => getSettings(who, id.mission)],
      ["PUT /mission-settings", (who, id) => putSettings(who, id.mission, { dripFigure: true })],
      ["GET /requests?missionId=", (who, id) => queue(who, `missionId=${id.mission}`)],
      ["GET /requests?patientId=", (who, id) => queue(who, `patientId=${id.patient}`)],
      ["POST /requests", (who, id) => ask(who, id.patient)],
      ["GET /requests/{id}", (who, id) => readRequest(who, id.request)],
      ["PATCH /requests/{id} take", (who, id) => move(who, id.request, "take")],
      ["PATCH /requests/{id} give_to", (who, id) => move(who, id.request, "give_to", people.anes.userId)],
      ["PATCH /requests/{id} withdraw", (who, id) => move(who, id.request, "withdraw")],
      ["PATCH /requests/{id} close", (who, id) => move(who, id.request, "close")],
      ["GET /infusion-steps?caseId=", (who, id) => listEntries(who, "infusion-steps", id.kase)],
      ["POST /infusion-steps", (who, id) => postEntry(who, "infusion-steps", { ...entryBase(id.kase, 0), infusionId: id.step, step: "stop", drug: "Made-up drip" })],
      ["PATCH /infusion-steps/{id}", (who, id) => patchEntry(who, "infusion-steps", id.step, { status: "entered_in_error", struckAt: at(0) })],
      ["GET /handoffs?caseId=", (who, id) => listEntries(who, "handoffs", id.kase)],
      ["POST /handoffs", (who, id) => postEntry(who, "handoffs", { ...entryBase(id.kase, 0), wentTo: "home" })],
      ["PATCH /handoffs/{id}", (who, id) => patchEntry(who, "handoffs", id.handoff, { status: "entered_in_error", struckAt: at(0) })],
      ["POST /cases (short)", (who, id) => postCase(who, shortBody(id.patient))],
      ["GET /cases/{caseId}", (who, id) => call(who, caseRoute.GET as Handler, "GET", `/api/anesthesia/cases/${id.kase}`, undefined, { caseId: id.kase })],
      ["POST upload-photo (paper page)", (who, id) => upload(who, id.patient, { source: "anesthesia_paper", caseId: id.kase })],
    ];

    for (const [name, ask] of rows) {
      test(name, async () => {
        const real = { mission: A.id, patient: patientId, kase: caseId, request: requestId, step: stepId, handoff: handoffId };
        const none = { mission: unknown(), patient: unknown(), kase: unknown(), request: unknown(), step: unknown(), handoff: unknown() };
        for (const who of [people.outsider, people.exLead]) {
          const forReal = await ask(who, real);
          const forNone = await ask(who, none);
          expect({ who: who.lastName, ...forReal }).toEqual({ who: who.lastName, ...forNone });
          expect(forReal.status).toBe(404);
        }
      });
    }

    test("nothing was written by any of it", async () => {
      expect((await one(`select held_by_id, closed_at from anesthesia_requests where id = $1`, [requestId]))).toEqual({ held_by_id: null, closed_at: null });
      expect((await one<{ n: number }>(`select count(*)::int as n from case_infusion_steps where case_id = $1 and status = 'final'`, [caseId])).n).toBe(1);
      expect((await one<{ n: number }>(`select count(*)::int as n from case_handoffs where case_id = $1 and status = 'final'`, [caseId])).n).toBe(1);
      expect((await one<{ n: number }>(`select count(*)::int as n from surgical_cases where patient_id = $1`, [patientId])).n).toBe(1);
      expect((await one<{ n: number }>(`select count(*)::int as n from patient_media where patient_id = $1`, [patientId])).n).toBe(0);
    });
  });

  // ── The paper page ───────────────────────────────────────────────────────────────────────

  describe("a paper page on the upload route", () => {
    let patientId = "";
    let caseId = "";
    let otherCaseId = "";
    const realUpload = () => storage.storageService.upload;
    let keptUpload: ReturnType<typeof realUpload>;
    let uploads = 0;

    beforeAll(async () => {
      patientId = await patient(A);
      caseId = (await postCase(people.surgeon, operationBody(patientId))).body.case.id;
      otherCaseId = (await postCase(people.surgeon, operationBody(await patient(A)))).body.case.id;
      // No file store in this test: the storage service's upload is stood in for, and counted.
      keptUpload = storage.storageService.upload;
      storage.storageService.upload = (async (options: { fileName: string; contentType: string }) => {
        uploads += 1;
        return { filePath: `test/patient-media/${patientId}/${uploads}-${options.fileName}`, signedUrl: "http://localhost/made-up", fileName: options.fileName, fileSize: 1, contentType: options.contentType };
      }) as unknown as typeof keptUpload;
    });

    afterAll(() => {
      storage.storageService.upload = keptUpload;
    });

    const media = (id: string) => one(`select source, case_id from patient_media where id = $1`, [id]);

    test("an upload without the two fields is what it was before", async () => {
      const plain = await upload(people.surgeon, patientId);
      expect(plain.status).toBe(200);
      expect(await media(plain.body.mediaId)).toEqual({ source: "upload", case_id: null });
      // Any other source word is not taken as a source, as before.
      const other = await upload(people.triage, patientId, { source: "import" });
      expect(await media(other.body.mediaId)).toEqual({ source: "upload", case_id: null });
    });

    test("a paper page is stored with its source and its case, by someone who may write to that record", async () => {
      const page = await upload(people.surgeon, patientId, { source: "anesthesia_paper", caseId });
      expect(page.status).toBe(200);
      expect(await media(page.body.mediaId)).toEqual({ source: "anesthesia_paper", case_id: caseId });
    });

    test("half of the pair, a case of another patient, an unknown case and an account that cannot write to the record are refused, and nothing is stored", async () => {
      const before = uploads;
      const rows = async () => (await one<{ n: number }>(`select count(*)::int as n from patient_media where patient_id = $1`, [patientId])).n;
      const stored = await rows();
      expect((await upload(people.surgeon, patientId, { source: "anesthesia_paper" })).status).toBe(400);
      expect((await upload(people.surgeon, patientId, { caseId })).status).toBe(400);
      const wrongPatient = await upload(people.surgeon, patientId, { source: "anesthesia_paper", caseId: otherCaseId });
      const noCase = await upload(people.surgeon, patientId, { source: "anesthesia_paper", caseId: unknown() });
      expect(wrongPatient).toEqual(noCase);
      expect(wrongPatient.status).toBe(404);
      expect((await upload(people.surgeon, patientId, { source: "anesthesia_paper", caseId: "not-an-id" })).status).toBe(404);
      // A triage account opens the chart and uploads chart photos, and cannot write to the record.
      const triage = await upload(people.triage, patientId, { source: "anesthesia_paper", caseId });
      expect({ status: triage.status, code: triage.body.code }).toEqual({ status: 403, code: "not_allowed" });
      expect((await upload(null, patientId, { source: "anesthesia_paper", caseId })).status).toBe(401);
      expect(uploads).toBe(before);
      expect(await rows()).toBe(stored);
    });

    test("a signed case takes a page too", async () => {
      for (const body of [{ status: "recovery" }, { status: "signed", signedAt: new Date().toISOString() }]) {
        await call(people.surgeon, caseRoute.PATCH as Handler, "PATCH", `/api/anesthesia/cases/${caseId}`, body, { caseId });
      }
      const page = await upload(people.surgeon, patientId, { source: "anesthesia_paper", caseId });
      expect(page.status).toBe(200);
    });

    test("with the Beta feature off a paper page is refused and a chart photo is not", async () => {
      await setFeature(false);
      try {
        const page = await upload(people.surgeon, patientId, { source: "anesthesia_paper", caseId });
        expect({ status: page.status, code: page.body.code }).toEqual({ status: 403, code: "feature_off" });
        expect((await upload(people.surgeon, patientId)).status).toBe(200);
      } finally {
        await setFeature(true);
      }
    });
  });

  // ── The Beta feature ─────────────────────────────────────────────────────────────────────

  // ── The settings page (Phase 6): who gets a page, and its team ───────────────────────────

  describe("the Anesthesia settings page", () => {
    const team = (as: UserSession | null, missionId: string) =>
      call(as, teamRoute.GET as unknown as Handler, "GET", `/api/anesthesia-settings/team?missionId=${missionId}`);

    test("a page for the mission's current members and admins; nobody else gets one", async () => {
      for (const name of ["lead", "anes", "surgeon", "planner", "triage", "label", "admin", "adminDoc"]) {
        const opened = await pageOpen.openSettingsPage(A.id, people[name]);
        expect({ name, mission: opened?.mission }).toEqual({ name, mission: { id: A.id, name: A.name, completed: false } });
      }
      // A lead of another mission, an ex-member with a leftover marker, an outsider: no page.
      for (const name of ["outsider", "exLead", "leadOfC"]) {
        expect({ name, opened: await pageOpen.openSettingsPage(A.id, people[name]) }).toEqual({ name, opened: null });
      }
      expect(await pageOpen.openSettingsPage(unknown(), people.admin)).toBeNull();
      expect(await pageOpen.openSettingsPage("not-an-id", people.admin)).toBeNull();
    });

    test("a completed mission says so, and its lead reads without changing", async () => {
      const opened = await pageOpen.openSettingsPage(C.id, people.leadOfC);
      expect(opened?.mission).toEqual({ id: C.id, name: C.name, completed: true });
      const read = await getSettings(people.leadOfC, C.id);
      expect(read.status).toBe(200);
      expect(read.body.canEdit).toBe(false);
    });

    test("the page asks the server who may change: the lead and admins, and nobody else on the mission", async () => {
      const canEdit: Record<string, boolean> = {};
      for (const name of ["lead", "admin", "adminDoc", "anes", "surgeon", "planner", "triage", "label"]) {
        canEdit[name] = (await getSettings(people[name], A.id)).body.canEdit;
      }
      expect(canEdit).toEqual({ lead: true, admin: true, adminDoc: true, anes: false, surgeon: false, planner: false, triage: false, label: false });
    });

    test("an organization that keeps no missions has a page of its own, with no team", async () => {
      const opened = await pageOpen.openSettingsPage("org", people.surgeon);
      expect(opened?.mission.id).toBeNull();
      const answer = await call(people.surgeon, teamRoute.GET as unknown as Handler, "GET", "/api/anesthesia-settings/team");
      expect(answer.status).toBe(200);
      expect(answer.body.team).toEqual([]);
    });

    // What a level reads when an account states one is held beside its reader
    // (lib/anesthesia-settings/team.db.test.ts): no file of this folder names a kind.
    test("the team: the anesthesia lead first, then another lead, then Anesthesia, then the rest; local staff at the end", async () => {
      const staff = await one<{ id: string }>(
        `insert into mission_local_staff (mission_id, scope_key, name, role) values ($1::uuid, $1::text, 'Made-up local nurse', 'Recovery nurse') returning id`,
        [A.id],
      );
      try {
        const answer = await team(people.surgeon, A.id);
        expect(answer.status).toBe(200);
        const names = answer.body.team.map((m: { name: string }) => m.name);
        // The anesthesia lead, then the one who holds the surgical lead's label, then the two who hold
        // Anesthesia, then everyone else by name (a planner is no lead). The ex-member is not there.
        expect(names).toEqual(["Made-up lead", "Made-up label", "Made-up anes", "Made-up anes2", "Made-up planner", "Made-up surgeon", "Made-up triage"]);
        const byName = Object.fromEntries(answer.body.team.map((m: { name: string }) => [m.name, m]));
        expect(byName["Made-up lead"].markers).toEqual(["anesthesia_lead"]);
        expect(byName["Made-up label"].markers).toEqual(["surgical_lead"]);
        expect(byName["Made-up planner"].markers).toEqual(["planner"]);
        expect(byName["Made-up anes"]).toMatchObject({ specialties: [ANESTHESIA], level: "Not stated", markers: [] });
        expect(byName["Made-up surgeon"]).toMatchObject({ specialties: [SPINE], level: "Not stated" });
        expect(answer.body.localStaff).toEqual([{ name: "Made-up local nurse", role: "Recovery nurse" }]);
        // Words only: no key of a kind, no stage, no account word, no e-mail.
        expect(Object.keys(byName["Made-up anes"]).sort()).toEqual(["id", "image", "level", "markers", "name", "specialties"]);
        expect(JSON.stringify(answer.body)).not.toMatch(/example\.test|account/i);
      } finally {
        await q(`delete from mission_local_staff where id = $1`, [staff.id]);
      }
    });

    test("the team of a mission is read by its members and admins; anyone else gets the answer of a mission that is not there", async () => {
      expect((await team(null, A.id)).status).toBe(401);
      for (const name of ["lead", "anes", "triage", "label", "admin"]) expect({ name, status: (await team(people[name], A.id)).status }).toEqual({ name, status: 200 });
      const missing = await team(people.admin, unknown());
      expect(missing.status).toBe(404);
      for (const name of ["outsider", "exLead", "leadOfC"]) {
        const answer = await team(people[name], A.id);
        expect({ name, status: answer.status, body: answer.body }).toEqual({ name, status: 404, body: missing.body });
      }
      expect((await call(people.admin, teamRoute.GET as unknown as Handler, "GET", "/api/anesthesia-settings/team?missionId=not-an-id")).status).toBe(404);
    });
  });

  describe("with the Beta feature off", () => {
    let patientId = "";
    let caseId = "";
    let requestId = "";

    beforeAll(async () => {
      patientId = await patient(A);
      caseId = (await postCase(people.surgeon, operationBody(patientId))).body.case.id;
      requestId = (await ask(people.surgeon, patientId, { urgency: "later" })).body.request.id;
      await setSwitch(true);
      await setFeature(false);
    });

    afterAll(async () => {
      await setFeature(true);
      await setSwitch(false);
    });

    test("every new route and every new right is refused, as the record's write routes are", async () => {
      const answers: Record<string, Answer> = {
        "PUT /mission-settings (lead)": await putSettings(people.lead, A.id, { dripFigure: false }),
        "PUT /mission-settings (admin)": await putSettings(people.admin, A.id, { dripFigure: false }),
        "GET /requests?missionId=": await queue(people.anes, `missionId=${A.id}`),
        "GET /requests?patientId=": await queue(people.surgeon, `patientId=${patientId}`),
        "POST /requests": await ask(people.surgeon, await patient(A)),
        "GET /requests/{id}": await readRequest(people.surgeon, requestId),
        "PATCH /requests/{id}": await move(people.anes, requestId, "take"),
        "POST /infusion-steps": await postEntry(people.surgeon, "infusion-steps", { ...entryBase(caseId, 0), infusionId: randomUUID(), step: "stop", drug: "Made-up" }),
        "PATCH /infusion-steps/{id}": await patchEntry(people.surgeon, "infusion-steps", randomUUID(), { status: "entered_in_error", struckAt: at(0) }),
        "POST /handoffs": await postEntry(people.surgeon, "handoffs", { ...entryBase(caseId, 0), wentTo: "ward" }),
        "POST /cases (short)": await postCase(people.surgeon, shortBody(patientId)),
        "POST /drug-list (lead, switch on)": await saveDrug(people.lead, drugBody(newKey("drug"))),
        "POST /templates (lead, switch on)": await saveTemplate(people.lead, templateBody(newKey("tpl"))),
      };
      for (const [name, answer] of Object.entries(answers)) {
        expect({ name, status: answer.status, code: answer.body?.code }).toEqual({ name, status: 403, code: "feature_off" });
      }
      expect((await one(`select held_by_id from anesthesia_requests where id = $1`, [requestId])).held_by_id).toBeNull();
    });

    test("there is no settings page and no team to read, for the lead and for an admin", async () => {
      for (const name of ["lead", "admin", "anes"]) {
        expect({ name, opened: await pageOpen.openSettingsPage(A.id, people[name]) }).toEqual({ name, opened: null });
        const answer = await call(people[name], teamRoute.GET as unknown as Handler, "GET", `/api/anesthesia-settings/team?missionId=${A.id}`);
        expect({ name, status: answer.status, code: answer.body.code }).toEqual({ name, status: 403, code: "feature_off" });
      }
    });

    test("the settings read answers the defaults, whatever is stored, and nobody may change them", async () => {
      const stored = await one(`select recovery_round_minutes from mission_anesthesia_settings where scope_key = $1`, [A.id]);
      expect(stored.recovery_round_minutes).toBe(20);
      const read = await getSettings(people.lead, A.id);
      expect(read).toEqual({ status: 200, body: { settings: missionAnesthesiaDefaults(), row: null, canEdit: false } });
      // Someone who may not see the mission still gets the answer of a mission that does not exist.
      expect((await getSettings(people.outsider, A.id)).status).toBe(404);
    });

    test("no notice: a marked lead is not told, and nothing is passed up", async () => {
      expect(await leadNotice.tellLeadMarked({ missionId: A.id, userId: people.lead.userId, role: "anesthesia_lead", on: true }, people.admin)).toBe(0);
      expect(await requests.runAnesthesiaRequestSweep(new Date(Date.now() + 24 * 60 * 60_000))).toBe(0);
    });
  });

  // ── The mount points in My cases' files ──────────────────────────────────────────────────

  describe("My cases' files that call into this phase (each call is a commit of its own)", () => {
    test.skipIf(!MOUNTED.shortCaseGap)("the case list gives a short case no surgeon gap", async () => {
      const patientId = await patient(A);
      const short = await postCase(people.surgeon, shortBody(patientId));
      const operation = await postCase(people.surgeon, operationBody(await patient(A), { missionId: A.id }));
      const list = await myCases.listCases({ missionId: A.id, mine: false, from: short.body.case.createdAt.slice(0, 10) }, people.admin);
      const item = list.cases.find((c) => c.id === short.body.case.id)!;
      expect(item.gaps).toEqual(["anesthesia"]);
      // An operation with nobody on it still wants its surgeon.
      const other = (await myCases.listCases({ missionId: A.id, mine: true }, people.surgeon)).cases.find((c) => c.id === operation.body.case.id);
      if (other) expect(other.gaps).toContain("surgeon");
    });

    test.skipIf(!MOUNTED.listItemKind)("a list item carries the kind of its case", async () => {
      const patientId = await patient(A);
      const short = await postCase(people.surgeon, shortBody(patientId, { shortKind: "line" }));
      const list = await myCases.listCases({ missionId: A.id, mine: false, from: short.body.case.createdAt.slice(0, 10) }, people.admin);
      const item = list.cases.find((c) => c.id === short.body.case.id)! as unknown as { kind: string; shortKind: string | null };
      expect({ kind: item.kind, shortKind: item.shortKind }).toEqual({ kind: "short", shortKind: "line" });
      const kinds = new Set((list.cases as unknown as { kind: string }[]).map((c) => c.kind));
      expect([...kinds].every((k) => k === "short" || k === "operation")).toBe(true);
    });

    test.skipIf(!MOUNTED.listItemKind)("a short case's row reads its kind where an operation's reads the operation, is on today's list, and never wants a surgeon", async () => {
      const patientId = await patient(A);
      const short = await postCase(people.surgeon, shortBody(patientId, { shortKind: "airway_help" }));
      expect(short.status).toBe(201);
      const from = short.body.case.createdAt.slice(0, 10);
      const list = await myCases.listCases({ missionId: A.id, mine: false, from }, people.admin);
      const item = list.cases.find((c) => c.id === short.body.case.id)!;
      // The list's rows draw `operation`: for a short case the phone names none, and the route stores the kind's label.
      expect(item.operation).toBe(SHORT_CASE_KIND_LABELS.airway_help);
      // Made running, with the day it was made as its day: it is on that day's list without anyone planning it.
      expect(item.plannedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(item.status).not.toBe("planned");
      expect(item.gaps).not.toContain("surgeon");
      // What a person typed as the operation is kept, and the kind still travels beside it.
      const named = await postCase(people.surgeon, shortBody(await patient(A), { shortKind: "line", operation: "Made-up line in the ward" }));
      const again = await myCases.listCases({ missionId: A.id, mine: false, from }, people.admin);
      const typed = again.cases.find((c) => c.id === named.body.case.id)! as unknown as { operation: string; kind: string; shortKind: string | null };
      expect({ operation: typed.operation, kind: typed.kind, shortKind: typed.shortKind }).toEqual({ operation: "Made-up line in the ward", kind: "short", shortKind: "line" });
    });

    test.skipIf(!MOUNTED.copySettings)("Copy settings from takes the Anesthesia settings with the rest", async () => {
      await putSettings(people.lead, A.id, { recoveryRoundMinutes: 35 });
      const copied = await myCasesSettings.copyApply({ fromMissionId: A.id, toMissionId: B.id, includeLocalStaff: false }, people.admin);
      expect(copied.copied.settings).toBe(true);
      expect((await getSettings(people.admin, B.id)).body.settings.recoveryRoundMinutes).toBe(35);
      await q(`delete from mission_anesthesia_settings where scope_key = $1`, [B.id]);
      await q(`delete from mission_case_settings where scope_key = $1`, [B.id]);
      await putSettings(people.lead, A.id, { recoveryRoundMinutes: 20 });
    });

    test.skipIf(!MOUNTED.sweep)("My cases' sweep passes an untaken request up", async () => {
      await q(`update anesthesia_requests set told_again_at = now() where told_again_at is null and closed_at is null`);
      const id = (await ask(people.surgeon, await patient(A))).body.request.id;
      await myCasesSweep.runMyCasesSweep(new Date(Date.now() + (REQUEST_TOLD_AGAIN_MINUTES + 1) * 60_000));
      expect((await one(`select told_again_at from anesthesia_requests where id = $1`, [id])).told_again_at).not.toBeNull();
      expect(await toldOf(people.planner, id)).toHaveLength(1);
      await move(people.surgeon, id, "withdraw");
    });
  });

  // ── The lead's notice ────────────────────────────────────────────────────────────────────

  describe("marking a lead", () => {
    const mark = (who: UserSession, on: boolean, role = "anesthesia_lead") =>
      call(people.admin, rolesRoute.POST as unknown as Handler, "POST", "/api/my-cases/roles", { missionId: A.id, userId: who.userId, role, on });
    const markerId = async (who: UserSession) => (await one(`select id from mission_roles where scope_key = $1 and user_id = $2 and role = 'anesthesia_lead'`, [A.id, who.userId])).id;

    test("the function tells the person once per marking, and says nothing of a kind of account", async () => {
      expect((await mark(people.anes2, true)).status).toBe(200);
      const marked = { missionId: A.id, userId: people.anes2.userId, role: "anesthesia_lead", on: true };
      const first = await leadNotice.tellLeadMarked(marked, people.admin);
      // With the route's one added call in the tree (a commit of its own), the route told them.
      const told = await toldOf(people.anes2, await markerId(people.anes2));
      const address = (process.env.PUBLIC_URL || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
      expect(told).toEqual([
        `Made-up admin marked you as head of anesthesia for ${A.name}. Its Anesthesia settings are yours to set, on the web${
          address ? `: ${address}/anesthesia-settings/${A.id}` : " (Theatre list, Anesthesia settings)."
        }`,
      ]);
      // The notice opens the mission's page.
      expect((await one(`select redirect_to from notifications where source_id = $1`, [await markerId(people.anes2)])).redirect_to).toBe(`/anesthesia-settings/${A.id}`);
      expect(first).toBe(MOUNTED.leadNotice ? 0 : 1);
      expect(await leadNotice.tellLeadMarked(marked, people.admin)).toBe(0);
      expect((await mark(people.anes2, true)).status).toBe(200);
      expect(await toldOf(people.anes2, await markerId(people.anes2))).toHaveLength(1);
      expect(told[0]).not.toMatch(/user type|account type/i);

      // Taken away: nothing is sent. Marked again: a new marking, one more notice.
      expect((await mark(people.anes2, false)).status).toBe(200);
      expect(await leadNotice.tellLeadMarked({ ...marked, on: false }, people.admin)).toBe(0);
      expect(await leadNotice.tellLeadMarked(marked, people.admin)).toBe(0);
      expect((await mark(people.anes2, true)).status).toBe(200);
      await leadNotice.tellLeadMarked(marked, people.admin);
      expect(await toldOf(people.anes2, await markerId(people.anes2))).toHaveLength(1);
      await mark(people.anes2, false);
    });

    test("a planner's marking sends nothing, and an admin who marks themselves is not told", async () => {
      expect(await leadNotice.tellLeadMarked({ missionId: A.id, userId: people.planner.userId, role: "planner", on: true }, people.admin)).toBe(0);
      await join(people.adminDoc, A);
      await marker(people.adminDoc, A, "anesthesia_lead");
      expect(await leadNotice.tellLeadMarked({ missionId: A.id, userId: people.adminDoc.userId, role: "anesthesia_lead", on: true }, people.adminDoc)).toBe(0);
      await unmark(people.adminDoc, A, "anesthesia_lead");
      await leave(people.adminDoc, A);
    });
  });

  // ── A demo ───────────────────────────────────────────────────────────────────────────────

  describe("on a demo, a notice stays in the visitor's own space", () => {
    const space = randomUUID();
    let visitor: UserSession;
    let visitorAnes: UserSession;
    let visitorAdmin: UserSession;
    let patientId = "";

    beforeAll(async () => {
      visitor = await person("visitor", { specialties: [SPINE], space });
      visitorAnes = await person("visitorAnes", { specialties: [ANESTHESIA], space });
      visitorAdmin = await person("visitorAdmin", { type: TRIAGE, admin: true, space });
      for (const who of [visitor, visitorAnes]) await join(who, A);
      await marker(visitorAnes, A, "anesthesia_lead", space);
      patientId = await patient(A, [SPINE], space);
      process.env.DEMO_MODE = "true";
      demoConfig.setDemoMarkerLookupForTests(async () => true);
    });

    afterAll(async () => {
      process.env.DEMO_MODE = "";
      demoConfig.setDemoMarkerLookupForTests(null);
      await q(`delete from mission_roles where demo_space = $1`, [space]);
      await q(`delete from mission_anesthesia_settings where demo_space = $1`, [space]);
    });

    test("a visitor's request tells the visitor's own accounts and no seeded one", async () => {
      const seededBefore = await one<{ n: number }>(
        `select count(*)::int as n from user_notifications un join users u on u.id = un.user_id where u.demo_space is null and un.created_at >= $1`,
        [started],
      );
      const asked = await ask(visitor, patientId);
      expect(asked.status).toBe(201);
      // The mission's seeded anesthesia staff and its seeded lead are not candidates: one person told.
      expect(asked.body.told).toBe(1);
      const id = asked.body.request.id;
      expect(await toldOf(visitorAnes, id)).toHaveLength(1);
      for (const who of [people.anes, people.anes2, people.lead, people.admin, people.planner]) expect(await toldOf(who, id)).toEqual([]);

      // Taken, passed up and closed: still nobody outside the space.
      expect(await requests.sweepUntakenRequests(new Date(Date.now() + 60 * 60_000))).toBeGreaterThan(0);
      expect((await move(visitorAnes, id, "take")).status).toBe(200);
      expect((await move(visitorAnes, id, "close")).status).toBe(200);
      const seededAfter = await one<{ n: number }>(
        `select count(*)::int as n from user_notifications un join users u on u.id = un.user_id where u.demo_space is null and un.created_at >= $1`,
        [started],
      );
      expect(seededAfter.n).toBe(seededBefore.n);
      expect((await one(`select demo_space from anesthesia_requests where id = $1`, [id])).demo_space).toBe(space);
      // A seeded account cannot see the visitor's request, and the visitor not a seeded one's.
      expect((await readRequest(people.anes, id)).status).toBe(404);
      expect((await readRequest(people.admin, id)).status).toBe(404);
    });

    test("nobody to tell: only the visitor's own admins hear of it", async () => {
      await leave(visitorAnes, A);
      try {
        const other = await patient(A, [SPINE], space);
        const asked = await ask(visitor, other);
        expect(asked.body.told).toBe(0);
        expect(await toldOf(visitorAdmin, asked.body.request.id)).toHaveLength(1);
        expect(await toldOf(people.admin, asked.body.request.id)).toEqual([]);
        expect(await toldOf(people.adminDoc, asked.body.request.id)).toEqual([]);
      } finally {
        await join(visitorAnes, A);
      }
    });

    test("a notice about no patient is kept to the caller's space as well", async () => {
      expect(await notices.inSpace([people.anes.userId, visitorAnes.userId, visitor.userId], space)).toEqual([visitorAnes.userId, visitor.userId]);
      expect(await notices.inSpace([people.anes.userId, visitorAnes.userId], null)).toEqual([people.anes.userId]);
      const sent = await notices.sendRound2Notice({
        kind: "lead_marked",
        to: [people.lead.userId, visitorAnes.userId],
        actorId: visitorAdmin.userId,
        message: "Made-up notice about no patient",
        missionId: A.id,
        space,
        sourceId: space,
      });
      expect(sent).toBe(1);
      expect(await toldOf(visitorAnes, space)).toEqual(["Made-up notice about no patient"]);
      expect(await toldOf(people.lead, space)).toEqual([]);
      // A lead's change of a list tells nobody on a demo (the lists cannot be saved there).
      expect(await notices.tellAdminsOfListChange("drug_list", { id: visitorAnes.userId, name: "Made-up visitorAnes" })).toBe(0);
    });

    test("a visitor's settings are their own: the seeded mission's row is not read or changed", async () => {
      const mine = await putSettings(visitorAnes, A.id, { recoveryRoundMinutes: 45 });
      expect(mine.status).toBe(200);
      expect((await getSettings(people.anes, A.id)).body.settings.recoveryRoundMinutes).toBe(20);
      expect((await getSettings(visitor, A.id)).body.settings.recoveryRoundMinutes).toBe(45);
      expect((await q(`select demo_space from mission_anesthesia_settings where scope_key = $1 order by demo_space nulls first`, [A.id])).map((r) => r.demo_space)).toEqual([null, space]);
    });

    test("uploads stay blocked on a demo, a paper page included", async () => {
      const made = await postCase(visitor, operationBody(patientId));
      expect(made.status).toBe(201);
      const page = await upload(visitor, patientId, { source: "anesthesia_paper", caseId: made.body.case.id });
      expect(page.status).toBe(403);
      expect((await one<{ n: number }>(`select count(*)::int as n from patient_media where patient_id = $1`, [patientId])).n).toBe(0);
    });
  });
});
