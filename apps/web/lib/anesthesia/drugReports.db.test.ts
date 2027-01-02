// The page for local staff against a real Postgres (docs/features/anesthesia/drugs-on-a-mission,
// phase DR5): who the signed-in route answers, caller by caller, beside what the sheet itself
// gives them; what the check answers before it passes; that its counters are its own; what the
// page is given; what a send may hold and what a refused one leaves behind (nothing); that
// nothing reaches the sheet until a person who keeps it takes it, and that a taken number takes
// the place of the sheet's and is never added to it; and the limits.
//
// The routes are the real ones, run with a session handed to them (the signed-in one) or with
// none (the two outside sign-in). Every person, mission and row is made up here. The drugs are
// not drugs ("Testdrug One"), every number is plainly a test value, and every code, link and
// secret is made while the test runs: none is written in this file.
//
// Runs only when DRUG_REPORT_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   DRUG_REPORT_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/drugReports.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { SHEET_KEEP_REFUSED_MESSAGE, shortBy, type DrugSheetResponse, type DrugSheetRowView } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { DRUG_REPORT_LIMITS, LOCAL_REPORT_PAGE_FIELDS, LOCAL_REPORT_ROW_FIELDS, type DrugReportMadeResponse, type DrugReportTakeResponse, type DrugReportView, type DrugReportsResponse } from "./drugReportSend";

const url = process.env.DRUG_REPORT_TEST_DATABASE_URL;
if (url) {
  process.env.DATABASE_URL = url;
  // The proof is signed with the server's secret: one made here when the run brings none.
  if (!process.env.JWT_SECRET && !process.env.NEXTAUTH_SECRET) process.env.JWT_SECRET = `made-up-${randomUUID()}`;
}

const SHEET = "http://localhost:3456/api/anesthesia/drug-sheet";
const KEEPER = "http://localhost:3456/api/anesthesia/drug-reports";
const OUTSIDE = "http://localhost:3456/api/mission-drug-report";
const PROOF = "mission_drug_report_proof";

describe.skipIf(!url)("reports from the clinic on a scratch database", () => {
  let pool: Pool;
  let appDb: typeof import("@/db").db;
  let membership: typeof import("@/lib/missions/membership");
  let assign: typeof import("@/lib/specialties/assign");
  let sheetRoute: typeof import("@/app/api/anesthesia/drug-sheet/route");
  let settingsRoute: typeof import("@/app/api/anesthesia/mission-settings/route");
  let keeperRoute: typeof import("@/app/api/anesthesia/drug-reports/route");
  let pageRoute: typeof import("@/app/api/mission-drug-report/[id]/route");
  let unlockRoute: typeof import("@/app/api/mission-drug-report/[id]/unlock/route");
  let lib: typeof import("./drugReports");
  let rxGate: typeof import("@/lib/rx-access-gate");
  let rxPolicy: typeof import("@/lib/rx-access-policy");
  let current: UserSession | null = null;
  const stand = dalStandIn(() => current);
  let flagBefore: boolean | null;
  const tag = randomUUID().slice(0, 8);
  const space = randomUUID();
  const A = { id: "", name: `Made-up Report Mission A ${tag}` };
  const B = { id: "", name: `Made-up Report Mission B ${tag}` };
  const C = { id: "", name: `Made-up Report Mission C ${tag}` };
  const D = { id: "", name: `Made-up Report Mission D ${tag}` };
  const people: Record<string, UserSession> = {};
  const rows: Record<string, DrugSheetRowView> = {};
  const ANESTHESIA = "Anesthesia";

  const q = async <T,>(text: string, params: unknown[] = []) => (await pool.query(text, params)).rows as T[];
  const one = async <T,>(text: string, params: unknown[] = []) => (await q<T>(text, params))[0]!;
  const setFeature = (on: boolean) =>
    pool.query("insert into org_feature_flags (key, enabled) values ($1, $2) on conflict (key) do update set enabled = excluded.enabled", [ANESTHESIA_RECORD_FEATURE, on]);
  /** One digest of every row of a table, as text: equal before and after means nothing was written to it. */
  const digest = async (table: string) => (await one<{ d: string }>(`select md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as d from "${table}" t`)).d;
  const digests = async (...tables: string[]) => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await digest(t)])));
  const OWN = ["mission_drug_reports", "mission_drug_report_attempts"];
  const SHEET_TABLES = ["mission_drug_sheet_rows", "mission_drug_sheet_changes"];

  async function person(name: string, options: { type?: string; admin?: boolean; specialties?: string[]; space?: string | null } = {}): Promise<UserSession> {
    const type = options.type ?? CLINICIAN;
    const email = `zz-report-${name}-${tag}@example.test`;
    const row = await one<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, demo_space) values ($1, 'Made-up', $2, $3, true, $4) returning id`,
      [email, name, type, options.space ?? null],
    );
    if (options.specialties?.length) expect((await assign.assignPersonSpecialties(appDb, row.id, options.specialties)).ok).toBe(true);
    if (options.admin) await q(`insert into admins (user_id, first_name, last_name, email, demo_space) values ($1, 'Made-up', $2, $3, $4)`, [row.id, name, email, options.space ?? null]);
    const session: UserSession = { isAuth: true, userId: row.id, email, accountType: type, isAdmin: options.admin === true, doctorSpecialty: options.specialties ?? [], firstName: "Made-up", lastName: name, demoSpace: options.space ?? null };
    people[name] = session;
    return session;
  }
  const mission = async (m: { id: string; name: string }, status: "active" | "completed" = "active") => {
    m.id = (await one<{ id: string }>(`insert into missions (name, country, status) values ($1, 'Made-up land', $2) returning id`, [m.name, status])).id;
  };
  const join = (who: UserSession, m: { id: string }) => membership.addMember(appDb, { userId: who.userId, missionId: m.id, how: "admin" });
  const marker = (who: UserSession, m: { id: string }, role: string, inSpace: string | null = null) =>
    q(`insert into mission_roles (mission_id, scope_key, user_id, role, demo_space) values ($1::uuid, $1::text, $2, $3, $4)`, [m.id, who.userId, role, inSpace]);

  type Answer<T = any> = { status: number; body: T; text: string; cookie: string | null };
  const answerOf = async (res: Response): Promise<Answer> => {
    const text = await res.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    return { status: res.status, body, text, cookie: res.headers.get("set-cookie") };
  };
  const json = (method: string, body: unknown, headers: Record<string, string> = {}) => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });

  // ── The signed-in side ───────────────────────────────────────────────────────────────────
  async function sheet(who: UserSession | null, m: { id: string }): Promise<Answer<DrugSheetResponse>> {
    current = who;
    return answerOf(await sheetRoute.GET(new NextRequest(`${SHEET}?missionId=${m.id}`)));
  }
  async function sheetPut(who: UserSession | null, body: unknown): Promise<Answer> {
    current = who;
    return answerOf(await sheetRoute.PUT(new NextRequest(SHEET, json("PUT", body))));
  }
  async function reports(who: UserSession | null, m: { id: string }, more = ""): Promise<Answer<DrugReportsResponse>> {
    current = who;
    return answerOf(await keeperRoute.GET(new NextRequest(`${KEEPER}?missionId=${m.id}${more}`)));
  }
  async function act(who: UserSession | null, m: { id: string }, body: Record<string, unknown>): Promise<Answer> {
    current = who;
    return answerOf(await keeperRoute.POST(new NextRequest(KEEPER, json("POST", { missionId: m.id, ...body }))));
  }
  interface Link {
    id: string;
    linkId: string;
    code: string;
  }
  async function make(who: UserSession, m: { id: string }, forName = "Made-up Person"): Promise<Link> {
    const r = await act(who, m, { action: "make", forName, forRole: "Made-up role", days: 7 });
    expect({ forName, status: r.status }).toEqual({ forName, status: 200 });
    const made = (r.body as DrugReportMadeResponse).made;
    return { id: made.id, linkId: made.link.split("/").pop()!, code: made.code };
  }
  const reportOf = async (who: UserSession, m: { id: string }, id: string): Promise<DrugReportView> => (await reports(who, m)).body.reports.find((r) => r.id === id)!;
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const onSheet = async (name: string): Promise<DrugSheetRowView> => (await sheet(people.lead, A)).body.rows.find((r) => r.name === name)!;

  // ── The side outside sign-in: no session at all ──────────────────────────────────────────
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  async function unlock(linkId: string, code: unknown, ip?: string): Promise<Answer> {
    current = null;
    return answerOf(await unlockRoute.POST(new NextRequest(`${OUTSIDE}/${linkId}/unlock`, json("POST", { code }, ip ? { "x-forwarded-for": ip } : {})), params(linkId)));
  }
  const proofIn = (cookie: string | null) => cookie?.match(new RegExp(`${PROOF}=([^;]+)`))?.[1] ?? null;
  async function proofFor(link: Link): Promise<string> {
    const r = await unlock(link.linkId, link.code);
    expect(r.status).toBe(200);
    return proofIn(r.cookie)!;
  }
  const withProof = (proof: string | null): Record<string, string> => (proof ? { cookie: `${PROOF}=${proof}` } : {});
  async function page(linkId: string, proof: string | null): Promise<Answer> {
    current = null;
    return answerOf(await pageRoute.GET(new NextRequest(`${OUTSIDE}/${linkId}`, { headers: withProof(proof) }), params(linkId)));
  }
  async function send(linkId: string, proof: string | null, body: unknown, raw?: string): Promise<Answer> {
    current = null;
    return answerOf(await pageRoute.POST(new NextRequest(`${OUTSIDE}/${linkId}`, { method: "POST", body: raw ?? JSON.stringify(body), headers: { "content-type": "application/json", ...withProof(proof) } }), params(linkId)));
  }
  const oneLine = (more: Record<string, unknown> = {}) => ({ name: "Testdrug One", strength: "10 mg/ml", onSite: "yes", ...more });
  const aSend = (more: Record<string, unknown> = {}) => ({ senderName: "Made-up Sender", senderRole: "Made-up role", lines: [oneLine({ amount: 5, unit: "ampoules", note: "test value" })], ...more });
  const aWrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
  /** A link's id that no link has: the same shape, made here. */
  const noSuchLink = () => createHash("sha256").update(randomUUID()).digest("hex");

  beforeAll(async () => {
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    mock.module("@/lib/dal", () => stand.module);
    pool = new Pool({ connectionString: url, max: 3 });
    appDb = (await import("@/db")).db;
    membership = await import("@/lib/missions/membership");
    assign = await import("@/lib/specialties/assign");
    sheetRoute = await import("@/app/api/anesthesia/drug-sheet/route");
    settingsRoute = await import("@/app/api/anesthesia/mission-settings/route");
    keeperRoute = await import("@/app/api/anesthesia/drug-reports/route");
    pageRoute = await import("@/app/api/mission-drug-report/[id]/route");
    unlockRoute = await import("@/app/api/mission-drug-report/[id]/unlock/route");
    lib = await import("./drugReports");
    rxGate = await import("@/lib/rx-access-gate");
    rxPolicy = await import("@/lib/rx-access-policy");

    flagBefore = (await q<{ enabled: boolean }>("select enabled from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]))[0]?.enabled ?? null;
    await setFeature(true);
    await q(`update specialty_fields set in_use = true where id in (select field_id from specialties where name = $1)`, [ANESTHESIA]);

    await mission(A);
    await mission(B);
    await mission(C, "completed");
    await mission(D);

    await person("admin", { type: TRIAGE, admin: true }); // an admin who is on no mission
    await person("lead"); // A's head of anesthesia: the marker, a member
    await person("leadB", { specialties: [ANESTHESIA] }); // head of anesthesia of another mission
    await person("anes", { specialties: [ANESTHESIA] }); // holds Anesthesia, on A: keeps the sheet only when the setting says so
    await person("surgeon"); // a plain member of A
    await person("outsider", { specialties: [ANESTHESIA] }); // on no mission
    await person("visitor", { space }); // a demo visitor's own account, on A, marked in their space

    for (const name of ["lead", "anes", "surgeon", "visitor"]) await join(people[name], A);
    await join(people.leadB, B);
    await join(people.lead, D);
    await marker(people.lead, A, "anesthesia_lead");
    await marker(people.lead, D, "anesthesia_lead");
    await marker(people.leadB, B, "anesthesia_lead");
    await marker(people.visitor, A, "anesthesia_lead", space);

    // A's sheet: one row with a count unit and both numbers, one without a unit, one in boxes.
    const add = async (name: string, strength: string | null, more: Record<string, unknown>) => {
      const r = await sheetPut(people.lead, { missionId: A.id, add: { name, strength }, ...more });
      expect({ name, status: r.status }).toEqual({ name, status: 200 });
      rows[name] = r.body.row;
    };
    await add("Testdrug One", "10 mg/ml", {
      rest: { amountUnit: "ampoules", note: "made-up sheet note", typedAt: at(9) },
      onSite: { onSite: "yes", amount: 111, amountNote: "made-up shelf note", unit: "ampoules", typedAt: at(9) },
      needed: { needed: true, neededAmount: 222, neededNote: null, unit: "ampoules", typedAt: at(9) },
    });
    await add("Testdrug Two", null, {});
    await add("Testdrug Three", null, { rest: { amountUnit: "boxes", note: null, typedAt: at(9) } });
  });

  afterAll(async () => {
    current = null;
    const userIds = Object.values(people).map((p) => p.userId);
    const missionIds = [A.id, B.id, C.id, D.id].filter(Boolean);
    await q(`delete from rx_order_access where code_salt like $1`, [`made-up-${tag}%`]);
    await q(`delete from mission_roles where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from mission_anesthesia_settings where mission_id = any($1::uuid[])`, [missionIds]);
    await q(`delete from team_members where user_id = any($1::uuid[])`, [userIds]);
    // The sheet's rows, the links and their record of use go with their mission (the schema's own cascade).
    await q(`delete from missions where id = any($1::uuid[])`, [missionIds]);
    await q(`delete from admins where user_id = any($1::uuid[])`, [userIds]);
    await q(`delete from users where id = any($1::uuid[])`, [userIds]);
    if (flagBefore === null) await pool.query("delete from org_feature_flags where key = $1", [ANESTHESIA_RECORD_FEATURE]);
    else await setFeature(flagBefore);
    stand.handOver();
    await pool.end();
  });

  // ── Rule 1: the link and the code ──────────────────────────────────────────────────────────

  test("a made link: its id and code are in the answer once, and in no row, log line or record of use", async () => {
    const logged: string[] = [];
    const real = { log: console.log, error: console.error, warn: console.warn, info: console.info };
    for (const level of ["log", "error", "warn", "info"] as const) console[level] = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
    let link: Link;
    try {
      link = await make(people.lead, A, "Made-up First Person");
      await unlock(link.linkId, aWrongCode(link.code), "203.0.113.7");
      const proof = await proofFor(link);
      await send(link.linkId, proof, aSend());
      await send(link.linkId, proof, { senderName: "x".repeat(DRUG_REPORT_LIMITS.personName + 1), lines: [oneLine()] });
      await act(people.lead, A, { action: "end", reportId: link.id });
    } finally {
      Object.assign(console, real);
    }
    expect(link!.linkId).toMatch(/^[0-9a-f]{64}$/);
    expect(link!.code).toMatch(/^[0-9]{6}$/);
    const stored = await one<{ row: string; link_hash: string; code_hash: string; code_salt: string }>(`select t::text as row, link_hash, code_hash, code_salt from mission_drug_reports t where id = $1`, [link!.id]);
    // What is stored: digests. The salted digest is the prescription check's own.
    expect(stored.link_hash).toBe(createHash("sha256").update(link!.linkId).digest("hex"));
    expect(stored.code_hash).toBe(rxPolicy.hashAccessCode(link!.code, stored.code_salt));
    expect(stored.row).not.toContain(link!.linkId);
    expect(stored.row).not.toMatch(new RegExp(`(^|[^0-9])${link!.code}([^0-9]|$)`));
    const uses = await q<{ row: string }>(`select t::text as row from mission_drug_report_attempts t where report_id = $1`, [link!.id]);
    expect(uses.length).toBeGreaterThanOrEqual(3);
    for (const line of [...uses.map((u) => u.row), ...logged]) {
      expect(line).not.toContain(link!.linkId);
      expect(line).not.toContain("203.0.113.7");
    }
    // A later read by a keeper never holds the link or the code again.
    const again = await reports(people.lead, A);
    expect(again.text).not.toContain(link!.linkId);
    expect(again.text).not.toContain(`"${link!.code}"`);
    expect(again.text).not.toMatch(/link_hash|linkHash|codeHash|codeSalt/);
  });

  // ── Rule 8: who the signed-in route answers ────────────────────────────────────────────────

  test("signed out: 401 for both methods, before anything is read", async () => {
    for (const r of [await reports(null, A), await act(null, A, { action: "make", forName: "Made-up Nobody", days: 7 })]) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: "Unauthorized" });
    }
  });

  test("every caller gets from every move what the sheet itself gives them", async () => {
    const link = await make(people.lead, A, "Made-up Callers Person");
    await send(link.linkId, await proofFor(link), aSend());
    const moves: [string, (who: UserSession) => Promise<Answer>][] = [
      ["read", (who) => reports(who, A)],
      ["read earlier sends", (who) => reports(who, A, `&reportId=${link.id}`)],
      ["make", (who) => act(who, A, { action: "make", forName: "Made-up Refused Person", days: 7 })],
      ["take one line", (who) => act(who, A, { action: "take", reportId: link.id, key: `row:${rows["Testdrug One"].id}` })],
      ["take all", (who) => act(who, A, { action: "take", reportId: link.id, all: true })],
      ["set aside", (who) => act(who, A, { action: "set_aside", reportId: link.id })],
      ["end", (who) => act(who, A, { action: "end", reportId: link.id })],
    ];
    // Everyone who does not keep A's sheet: a head of anesthesia of another mission, someone on no
    // mission, a plain member, and a member who holds Anesthesia while the setting is "lead".
    for (const name of ["leadB", "outsider", "surgeon", "anes"]) {
      const who = people[name];
      const own = await sheet(who, A);
      const expected = own.status === 404 ? 404 : 403;
      expect({ name, sheet: own.status, keeps: own.status === 200 && own.body.may.includes("keep") }).toEqual({ name, sheet: name === "surgeon" || name === "anes" ? 200 : 404, keeps: false });
      const before = await digests(...OWN, ...SHEET_TABLES);
      for (const [move, run] of moves) {
        const r = await run(who);
        expect({ name, move, status: r.status }).toEqual({ name, move, status: expected });
        if (expected === 404) expect(r.body).toEqual({ error: "Not Found", code: "not_found" });
        else expect(r.body).toEqual({ error: SHEET_KEEP_REFUSED_MESSAGE, code: "not_allowed" });
        // The refusal is the sheet's own: its save answers this caller the same way.
        const save = await sheetPut(who, { missionId: A.id, add: { name: `Testdrug Refused ${name}` } });
        expect({ name, move, save: save.status }).toEqual({ name, move, save: expected });
      }
      expect(await digests(...OWN, ...SHEET_TABLES)).toEqual(before);
    }
    // The people who keep the sheet read it: the head of anesthesia, and an admin who is on no mission.
    for (const name of ["lead", "admin"]) {
      const r = await reports(people[name], A);
      expect({ name, status: r.status, holds: r.body.reports.some((x) => x.id === link.id) }).toEqual({ name, status: 200, holds: true });
    }
    // The right is the sheet's setting, not a label: with "anesthesia_staff" the member who holds Anesthesia keeps it too.
    current = people.lead;
    const set = await settingsRoute.PUT(new NextRequest("http://localhost:3456/api/anesthesia/mission-settings", json("PUT", { missionId: A.id, sheetKeepers: "anesthesia_staff" })));
    expect(set.status).toBe(200);
    expect((await reports(people.anes, A)).status).toBe(200);
    expect((await reports(people.surgeon, A)).status).toBe(403);
    current = people.lead;
    await settingsRoute.PUT(new NextRequest("http://localhost:3456/api/anesthesia/mission-settings", json("PUT", { missionId: A.id, sheetKeepers: "lead" })));
    expect((await reports(people.anes, A)).status).toBe(403);
    await act(people.lead, A, { action: "end", reportId: link.id });
  });

  test("a link of another demo space, or of another mission, is answered like one that does not exist", async () => {
    const link = await make(people.lead, A, "Made-up Space Person");
    await send(link.linkId, await proofFor(link), aSend());
    // The visitor keeps A's sheet in their own space, and sees none of the links made outside it.
    const theirs = await reports(people.visitor, A);
    expect(theirs.status).toBe(200);
    expect(theirs.body.reports).toEqual([]);
    const before = await digests(...OWN, ...SHEET_TABLES);
    for (const body of [{ action: "take", reportId: link.id, all: true }, { action: "set_aside", reportId: link.id }, { action: "end", reportId: link.id }]) {
      expect({ body, status: (await act(people.visitor, A, body)).status }).toEqual({ body, status: 404 });
    }
    expect((await reports(people.visitor, A, `&reportId=${link.id}`)).status).toBe(404);
    // The same link named on another mission the caller keeps: not there either.
    expect((await act(people.lead, D, { action: "end", reportId: link.id })).status).toBe(404);
    expect((await act(people.lead, D, { action: "take", reportId: link.id, all: true })).status).toBe(404);
    expect(await digests(...OWN, ...SHEET_TABLES)).toEqual(before);
    // And the other way round: a link the visitor made is theirs alone, and carries their space.
    const own = await make(people.visitor, A, "Made-up Visitor Person");
    expect((await one<{ demo_space: string }>("select demo_space from mission_drug_reports where id = $1", [own.id])).demo_space).toBe(space);
    expect((await reports(people.lead, A)).body.reports.some((r) => r.id === own.id)).toBe(false);
    expect((await act(people.lead, A, { action: "end", reportId: own.id })).status).toBe(404);
    await act(people.visitor, A, { action: "end", reportId: own.id });
    await act(people.lead, A, { action: "end", reportId: link.id });
  });

  test("the record switched off: 403 for the signed-in route, and the one answer outside", async () => {
    const link = await make(people.lead, A, "Made-up Switch Person");
    const proof = await proofFor(link);
    const none = await unlock(noSuchLink(), "000000");
    await setFeature(false);
    try {
      for (const r of [await reports(people.lead, A), await act(people.admin, A, { action: "make", forName: "Made-up Person", days: 7 }), await act(people.lead, A, { action: "end", reportId: link.id })]) {
        expect(r.status).toBe(403);
        expect(r.body.code).toBe("feature_off");
      }
      for (const r of [await unlock(link.linkId, link.code), await page(link.linkId, proof), await send(link.linkId, proof, aSend())]) {
        expect({ status: r.status, text: r.text, cookie: r.cookie }).toEqual({ status: none.status, text: none.text, cookie: null });
      }
    } finally {
      await setFeature(true);
    }
    await act(people.lead, A, { action: "end", reportId: link.id });
  });

  // ── Rule 2: one answer before the check passes ─────────────────────────────────────────────

  test("a link that is not there, a wrong code, an ended, a run-out and a locked link, a completed mission: one status and one body", async () => {
    const none = await unlock(noSuchLink(), "000000");
    expect(none.status).toBe(401);
    expect(none.body).toEqual({ error: "rejected" });
    expect(none.cookie).toBeNull();
    const same = (r: Answer, what: string) => expect({ what, status: r.status, text: r.text, cookie: r.cookie }).toEqual({ what, status: none.status, text: none.text, cookie: null });

    const wrong = await make(people.lead, A, "Made-up Wrong Code");
    same(await unlock(wrong.linkId, aWrongCode(wrong.code)), "a wrong code");
    same(await unlock(wrong.linkId, ""), "no code");
    same(await unlock(wrong.linkId, 123456), "a code that is not text");
    same(await unlock(wrong.linkId, `${wrong.code}0`), "a code with a digit too many");
    same(await unlock("not-a-link", wrong.code), "an id that is no link's");
    same(await unlock(wrong.linkId.toUpperCase(), wrong.code), "the id in other letters");

    const ended = await make(people.lead, A, "Made-up Ended");
    expect((await act(people.lead, A, { action: "end", reportId: ended.id })).status).toBe(200);
    same(await unlock(ended.linkId, ended.code), "an ended link, with its right code");

    const old = await make(people.lead, A, "Made-up Run Out");
    await q("update mission_drug_reports set expires_at = now() - interval '1 minute' where id = $1", [old.id]);
    same(await unlock(old.linkId, old.code), "a link past its date, with its right code");

    const locked = await make(people.lead, A, "Made-up Locked");
    await q("update mission_drug_reports set lifetime_failures = $2 where id = $1", [locked.id, rxPolicy.RX_ACCESS_POLICY.LIFETIME_FAILURE_CAP]);
    same(await unlock(locked.linkId, locked.code), "a locked link, with its right code");
    expect((await reportOf(people.lead, A, locked.id)).link).toBe("locked");

    const done = await make(people.lead, D, "Made-up Completed");
    const proof = await proofFor(done);
    await q("update missions set status = 'completed' where id = $1", [D.id]);
    try {
      same(await unlock(done.linkId, done.code), "a link of a completed mission, with its right code");
      same(await page(done.linkId, proof), "a proof after the mission was completed");
    } finally {
      await q("update missions set status = 'active' where id = $1", [D.id]);
    }

    // After the check: no proof, or a proof for nothing, is the same answer on both methods.
    same(await page(wrong.linkId, null), "the list without a proof");
    same(await send(wrong.linkId, null, aSend()), "a send without a proof");
    same(await page(noSuchLink(), proof), "the list of a link that is not there");
    same(await send(wrong.linkId, "not-a-proof", aSend()), "a send with something that is no proof");
    // None of those tries on a link that no longer works was counted or recorded.
    for (const link of [ended, old, locked]) {
      expect((await q("select 1 from mission_drug_report_attempts where report_id = $1", [link.id])).length).toBe(0);
    }
    for (const link of [wrong, old, locked, done]) await act(people.lead, link === done ? D : A, { action: "end", reportId: link.id });
  });

  test("the waits grow, then the cap locks the link: only the wait says more than the one answer", async () => {
    const link = await make(people.lead, A, "Made-up Throttle");
    const wrongCode = aWrongCode(link.code);
    let now = new Date();
    const tryAt = (code: string) => lib.unlockDrugReport({ linkId: link.linkId, code, ip: null, now });
    // The first three wrong codes cost nothing.
    for (let i = 0; i < 3; i++) expect(await tryAt(wrongCode)).toEqual({ ok: false, reason: "rejected" });
    expect((await tryAt(wrongCode)).ok).toBe(false);
    // After the fourth: wait. Even the right code waits, and the wait is told.
    const waits: number[] = [];
    for (let i = 0; i < 4; i++) {
      const told = await tryAt(link.code);
      expect(told.ok).toBe(false);
      if (told.ok || told.reason !== "wait") throw new Error("expected a wait");
      waits.push(told.retryAfterMs!);
      now = new Date(now.getTime() + told.retryAfterMs! + 1);
      expect(await tryAt(wrongCode)).toEqual({ ok: false, reason: "rejected" });
    }
    // Each wait is longer than the one before: 30 seconds, 2 minutes, 10 minutes, an hour.
    expect(waits).toEqual([30_000, 120_000, 600_000, 3_600_000]);
    // Through the route, a wait is 429 with the time; nothing else about the link.
    const told = await unlock(link.linkId, link.code);
    expect(told.status).toBe(429);
    expect(Object.keys(told.body).sort()).toEqual(["error", "retryAfterMs"]);
    expect(told.cookie).toBeNull();
    // On to the cap: every further wrong code after its wait, until the link is locked for good.
    const cap = rxPolicy.RX_ACCESS_POLICY.LIFETIME_FAILURE_CAP;
    for (let failures = 8; failures < cap; failures++) {
      now = new Date(now.getTime() + 3_600_001);
      expect(await tryAt(wrongCode)).toEqual({ ok: false, reason: "rejected" });
    }
    now = new Date(now.getTime() + 3_600_001);
    expect(await tryAt(link.code)).toEqual({ ok: false, reason: "rejected" });
    const row = await one<{ lifetime_failures: number }>("select lifetime_failures from mission_drug_reports where id = $1", [link.id]);
    expect(row.lifetime_failures).toBe(cap);
    const seen = await reportOf(people.lead, A, link.id);
    expect({ link: seen.link, opened: seen.opened }).toEqual({ link: "locked", opened: 0 });
    // A locked link does not count as open, and can be ended.
    expect((await act(people.lead, A, { action: "end", reportId: link.id })).status).toBe(200);
  });

  // ── Rule 3: the counters are this page's own ───────────────────────────────────────────────

  test("a lock here leaves every prescription's counters untouched, and a prescription's failures leave these", async () => {
    const RX = ["rx_order_access", "rx_order_access_attempts", "rx_orders"];
    // A seeded prescription, given a link of its own and a code for this test.
    const order = await one<{ id: string }>("select id from rx_orders order by id limit 1");
    const rxUuid = randomUUID();
    await q("update rx_orders set patient_rx_url = $2 where id = $1", [order.id, `http://localhost:3456/rx-order/patient/${rxUuid}`]);
    const rxCode = rxPolicy.generateAccessCode();
    const salt = `made-up-${tag}-${randomUUID()}`;
    await q("insert into rx_order_access (rx_order_id, code_hash, code_salt, expires_at) values ($1, $2, $3, now() + interval '1 day')", [order.id, rxPolicy.hashAccessCode(rxCode, salt), salt]);

    // This side: wrong codes up to the lock.
    const link = await make(people.lead, A, "Made-up Apart");
    const rxBefore = await digests(...RX);
    let now = new Date();
    for (let i = 0; i < rxPolicy.RX_ACCESS_POLICY.LIFETIME_FAILURE_CAP; i++) {
      expect((await lib.unlockDrugReport({ linkId: link.linkId, code: aWrongCode(link.code), ip: "203.0.113.22", now })).ok).toBe(false);
      now = new Date(now.getTime() + 3_600_001);
    }
    expect((await reportOf(people.lead, A, link.id)).link).toBe("locked");
    expect(await digests(...RX)).toEqual(rxBefore);
    // The prescription still opens with its own code at its own check: nothing of it was locked.
    // (Its counters and its record of use are read, not the page: a pass would set a cookie.)
    const rxRow = await one<{ consecutive_failures: number; lifetime_failures: number; retry_after: Date | null }>("select consecutive_failures, lifetime_failures, retry_after from rx_order_access where rx_order_id = $1", [order.id]);
    expect(rxRow).toEqual({ consecutive_failures: 0, lifetime_failures: 0, retry_after: null });

    // The other side: a prescription's wrong codes, through its own gate.
    const other = await make(people.lead, A, "Made-up Apart Two");
    const ownBefore = await digests(...OWN);
    for (let i = 0; i < 5; i++) {
      const r = await rxGate.attemptAccess({ uuid: rxUuid, gate: "patient", code: aWrongCode(rxCode), ip: "203.0.113.21", userAgent: null });
      expect(r.ok).toBe(false);
    }
    const moved = await one<{ lifetime_failures: number }>("select lifetime_failures from rx_order_access where rx_order_id = $1", [order.id]);
    expect(moved.lifetime_failures).toBeGreaterThanOrEqual(4);
    expect(await digests(...OWN)).toEqual(ownBefore);
    // And this link still opens: the same address failing at a prescription did not count here.
    expect((await unlock(other.linkId, other.code, "203.0.113.21")).status).toBe(200);
    await q("delete from rx_order_access_attempts where rx_order_id = $1", [order.id]);
    await q("delete from rx_order_access where rx_order_id = $1", [order.id]);
    await q("update rx_orders set patient_rx_url = null, patient_link_failed_count = 0, patient_link_last_failed_at = null, patient_link_lock_state = 'ok' where id = $1", [order.id]);
    for (const l of [link, other]) await act(people.lead, A, { action: "end", reportId: l.id });
  });

  // ── Rules 4 and 5: the proof, and what the page is given ───────────────────────────────────

  test("the right code: the page's fields and no other, and a proof for this one link", async () => {
    const link = await make(people.lead, A, "Made-up Page Person");
    const opened = await unlock(link.linkId, link.code);
    expect(opened.status).toBe(200);
    expect(Object.keys(opened.body).sort()).toEqual([...LOCAL_REPORT_PAGE_FIELDS].sort());
    for (const row of opened.body.rows) expect(Object.keys(row).sort()).toEqual([...LOCAL_REPORT_ROW_FIELDS].sort());
    expect(opened.body.missionName).toBe(A.name);
    expect(opened.body.askedByName).toBe("Made-up lead");
    expect(opened.body.rows).toEqual([
      { name: "Testdrug One", strength: "10 mg/ml", unit: "ampoules" },
      { name: "Testdrug Three", strength: null, unit: "boxes" },
      { name: "Testdrug Two", strength: null, unit: null },
    ]);
    // Nothing the sheet holds about a drug, and nobody: no number, no note, no id, no account, no person named on the link.
    for (const never of ["111", "222", "made-up sheet note", "made-up shelf note", rows["Testdrug One"].id, A.id, link.id, people.lead.userId, "example.test", "Made-up Page Person", "Made-up role"]) {
      expect({ never, held: opened.text.includes(never) }).toEqual({ never, held: false });
    }
    expect(opened.text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);

    // The proof: httpOnly, same-site only, half an hour, and sent back to this link's routes alone.
    const cookie = opened.cookie!;
    expect(cookie).toMatch(new RegExp(`^${PROOF}=`));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=strict/i);
    expect(cookie).toMatch(/Max-Age=1800/i);
    expect(cookie).toContain(`Path=/api/mission-drug-report/${link.linkId}`);
    const proof = proofIn(cookie)!;
    const again = await page(link.linkId, proof);
    expect({ status: again.status, text: again.text }).toEqual({ status: 200, text: opened.text });
    // The keeper sees one open and no send.
    expect(await reportOf(people.lead, A, link.id)).toMatchObject({ opened: 1, sent: 0, state: "open", link: "open" });

    // Useless for any other link, and after this link has ended.
    const other = await make(people.lead, A, "Made-up Other Link");
    const none = await unlock(noSuchLink(), "000000");
    for (const r of [await page(other.linkId, proof), await send(other.linkId, proof, aSend())]) expect({ status: r.status, text: r.text }).toEqual({ status: none.status, text: none.text });
    expect((await act(people.lead, A, { action: "end", reportId: link.id })).status).toBe(200);
    for (const r of [await page(link.linkId, proof), await send(link.linkId, proof, aSend())]) expect({ status: r.status, text: r.text }).toEqual({ status: none.status, text: none.text });
    // And it is no session: the signed-in route, handed the proof and nothing else, says 401.
    current = null;
    const signedIn = await answerOf(await keeperRoute.GET(new NextRequest(`${KEEPER}?missionId=${A.id}`, { headers: { cookie: `${PROOF}=${proof}`, authorization: `Bearer ${proof}` } })));
    expect(signedIn.status).toBe(401);
    await act(people.lead, A, { action: "end", reportId: other.id });
  });

  // ── Rules 6 and 7: a send, and the sheet ───────────────────────────────────────────────────

  test("a send is stored on the link's own row and nowhere on the sheet; a second takes its place and the first is kept", async () => {
    const link = await make(people.lead, A, "Made-up Send Person");
    const proof = await proofFor(link);
    const sheetBefore = await digests(...SHEET_TABLES);
    const readBefore = (await sheet(people.lead, A)).text;
    const markup = "<b onclick=x>5</b>";
    const first = await send(link.linkId, proof, aSend({ senderName: markup, lines: [oneLine({ amount: 5, unit: "ampoules", note: markup })], added: [{ name: "Testdrug Extra", note: markup }] }));
    expect({ status: first.status, body: first.body }).toEqual({ status: 200, body: { ok: true } });
    // Not one row of the sheet or of its history was written, and the sheet reads exactly as before:
    // the reported 5 is in no filter and in no "short by" line.
    expect(await digests(...SHEET_TABLES)).toEqual(sheetBefore);
    expect((await sheet(people.lead, A)).text).toBe(readBefore);
    const row = await onSheet("Testdrug One");
    expect({ amount: row.amount, neededAmount: row.neededAmount, source: row.source, short: shortBy(row) }).toEqual({ amount: 111, neededAmount: 222, source: "team", short: 111 });

    // What the keeper is sent: the report beside the sheet, text as it was typed.
    const seen = await reportOf(people.lead, A, link.id);
    expect(seen).toMatchObject({ state: "sent", sent: 1, opened: 1, senderName: markup, senderRole: "Made-up role" });
    expect(seen.lines).toEqual([{ rowId: rows["Testdrug One"].id, name: "Testdrug One", strength: "10 mg/ml", onSite: "yes", amount: 5, unit: "ampoules", note: markup, key: `row:${rows["Testdrug One"].id}`, taken: false, rowUnit: "ampoules" }]);
    expect(seen.added).toEqual([{ name: "Testdrug Extra", note: markup, key: "added:0", taken: false }]);

    // A second send takes the place of the first; the first is in the record of use, as it was sent.
    const second = await send(link.linkId, proof, aSend({ senderName: "Made-up Second Sender", lines: [{ name: "Testdrug Two", strength: null, onSite: "no" }] }));
    expect(second.status).toBe(200);
    const after = await reportOf(people.lead, A, link.id);
    expect(after).toMatchObject({ sent: 2, senderName: "Made-up Second Sender" });
    expect(after.lines.map((l) => l.name)).toEqual(["Testdrug Two"]);
    const earlier = await reports(people.lead, A, `&reportId=${link.id}`);
    expect(earlier.status).toBe(200);
    expect(earlier.body).toMatchObject({ earlier: [{ senderName: markup, lines: [{ name: "Testdrug One", amount: 5, unit: "ampoules", note: markup }], added: [{ name: "Testdrug Extra", note: markup }] }] });
    expect(await digests(...SHEET_TABLES)).toEqual(sheetBefore);
    await act(people.lead, A, { action: "end", reportId: link.id });
  });

  test("a send outside the rule is refused whole and stores nothing at all", async () => {
    const link = await make(people.lead, A, "Made-up Refused Sends");
    const proof = await proofFor(link);
    const before = await digests(...OWN, ...SHEET_TABLES);
    const names = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Testdrug Extra ${i}` }));
    const refused: [string, unknown, string?][] = [
      ["a name over its cap", aSend({ senderName: "x".repeat(DRUG_REPORT_LIMITS.personName + 1) })],
      ["a role over its cap", aSend({ senderRole: "x".repeat(DRUG_REPORT_LIMITS.personRole + 1) })],
      ["a note over its cap", aSend({ lines: [oneLine({ note: "x".repeat(DRUG_REPORT_LIMITS.note + 1) })] })],
      ["an added name over its cap", aSend({ added: [{ name: "x".repeat(DRUG_REPORT_LIMITS.addedName + 1) }] })],
      ["more than twenty added names", aSend({ added: names(DRUG_REPORT_LIMITS.addedNames + 1) })],
      ["an added name with a number", aSend({ added: [{ name: "Testdrug Extra", amount: 5 }] })],
      ["a number that is not whole", aSend({ lines: [oneLine({ amount: 20.5, unit: "ampoules" })] })],
      ["a number of zero", aSend({ lines: [oneLine({ amount: 0, unit: "ampoules" })] })],
      ["a number out of range", aSend({ lines: [oneLine({ amount: 1_000_000, unit: "ampoules" })] })],
      ["a number in words", aSend({ lines: [oneLine({ amount: "twenty", unit: "ampoules" })] })],
      ["a number for a row without a count unit", aSend({ lines: [{ name: "Testdrug Two", strength: null, onSite: "yes", amount: 5, unit: "boxes" }] })],
      ["a number in a unit typed from outside", aSend({ lines: [oneLine({ amount: 5, unit: "boxes" })] })],
      ["a number beside No", aSend({ lines: [oneLine({ onSite: "no", amount: 5, unit: "ampoules" })] })],
      ["a row the sheet does not hold", aSend({ lines: [{ name: "Testdrug Nowhere", strength: null, onSite: "yes" }] })],
      ["a field that is not a report's", aSend({ needed: true })],
      ["a line with a field of the sheet", aSend({ lines: [oneLine({ neededAmount: 5 })] })],
      ["a control character in a note", aSend({ lines: [oneLine({ note: "line\nbreak" })] })],
      ["nothing answered", { senderName: "Made-up Sender", lines: [], added: [] }],
      ["a body that is not JSON", null, "{ not json"],
      // A send that is inside every other rule, and too large only by the blanks around it.
      ["a body over the size cap", null, `${JSON.stringify(aSend())}${" ".repeat(DRUG_REPORT_LIMITS.bodyBytes)}`],
    ];
    for (const [what, body, raw] of refused) {
      const r = await send(link.linkId, proof, body, raw);
      expect({ what, status: r.status, body: r.body }).toEqual({ what, status: 400, body: { error: "refused" } });
    }
    // Not a row, not a counter, not a line of the record of use: every table is as it was.
    expect(await digests(...OWN, ...SHEET_TABLES)).toEqual(before);
    expect(await reportOf(people.lead, A, link.id)).toMatchObject({ state: "open", sent: 0, lines: [], added: [] });
    await act(people.lead, A, { action: "end", reportId: link.id });
  });

  test("a taken number takes the place of the sheet's and is never added to it; a taken line says who reported it", async () => {
    const link = await make(people.lead, A, "Made-up Take Person");
    const proof = await proofFor(link);
    await send(link.linkId, proof, aSend({ lines: [oneLine({ amount: 5, unit: "ampoules", note: "test value" }), { name: "Testdrug Two", strength: null, onSite: "no", note: "test value" }, { name: "Testdrug Three", strength: null, onSite: "yes", amount: 7, unit: "boxes" }], added: [{ name: "Testdrug Extra", note: "test value" }] }));
    const one0 = await onSheet("Testdrug One");
    expect({ amount: one0.amount, short: shortBy(one0) }).toEqual({ amount: 111, short: 111 });
    const historyBefore = (await q("select 1 from mission_drug_sheet_changes where row_id = $1", [one0.id])).length;

    // One line.
    const took = await act(people.lead, A, { action: "take", reportId: link.id, key: `row:${one0.id}` });
    expect(took.status).toBe(200);
    expect((took.body as DrugReportTakeResponse).left).toEqual([]);
    const one1 = await onSheet("Testdrug One");
    // 5 in place of 111: not 116, and the needed part is as it was. "Short by" is the sheet's one subtraction on the new pair.
    expect({ onSite: one1.onSite, amount: one1.amount, amountNote: one1.amountNote, neededAmount: one1.neededAmount, short: shortBy(one1) }).toEqual({ onSite: "yes", amount: 5, amountNote: "test value", neededAmount: 222, short: 217 });
    expect({ source: one1.source, reportedByName: one1.reportedByName, onSiteByName: one1.onSiteByName }).toEqual({ source: "local_report", reportedByName: "Made-up Sender", onSiteByName: "Made-up lead" });
    // Through the sheet's own save: one line of history, by a report, with the number it replaced.
    const history = await q<{ via: string; part: string; before: { amount: number }; after: { amount: number }; kept: boolean }>("select via, part, before, after, kept from mission_drug_sheet_changes where row_id = $1 order by at desc, id desc", [one0.id]);
    expect(history.length).toBe(historyBefore + 1);
    expect(history[0]).toMatchObject({ via: "report", part: "on_site", kept: true, before: { amount: 111 }, after: { amount: 5 } });
    const mid = await reportOf(people.lead, A, link.id);
    expect({ state: mid.state, link: mid.link, taken: mid.lines.map((l) => l.taken) }).toEqual({ state: "sent", link: "open", taken: [true, false, false] });
    // The other rows were not touched by that take.
    expect((await onSheet("Testdrug Three")).amount).toBeNull();

    // The row's unit is changed after the report: the number is not taken until it is typed again in the row's unit.
    expect((await sheetPut(people.lead, { missionId: A.id, rowId: rows["Testdrug Three"].id, rest: { amountUnit: "vials", note: null, typedAt: new Date().toISOString() } })).status).toBe(200);
    const all = await act(people.lead, A, { action: "take", reportId: link.id, all: true });
    expect(all.status).toBe(200);
    expect((all.body as DrugReportTakeResponse).left).toEqual([{ key: `row:${rows["Testdrug Three"].id}`, why: "unit_changed" }]);
    expect((await onSheet("Testdrug Three")).amount).toBeNull();
    expect(await onSheet("Testdrug Two")).toMatchObject({ onSite: "no", amount: null, amountNote: "test value", source: "local_report", reportedByName: "Made-up Sender" });
    expect(await onSheet("Testdrug Extra")).toMatchObject({ onSite: "yes", amount: null, amountNote: "test value", drugKey: null, source: "local_report", reportedByName: "Made-up Sender" });
    expect(await reportOf(people.lead, A, link.id)).toMatchObject({ state: "sent", link: "open" });
    // Typed again, as a number that is none: refused by the sheet's own reader, and nothing is stored.
    expect((await act(people.lead, A, { action: "take", reportId: link.id, key: `row:${rows["Testdrug Three"].id}`, amount: "7.5" })).status).toBe(400);
    const retyped = await act(people.lead, A, { action: "take", reportId: link.id, key: `row:${rows["Testdrug Three"].id}`, amount: "9" });
    expect(retyped.status).toBe(200);
    expect(await onSheet("Testdrug Three")).toMatchObject({ onSite: "yes", amount: 9, amountUnit: "vials", reportedByName: "Made-up Sender" });

    // Every line is taken: the report is taken and its link has ended, for the proof too.
    const done = await reportOf(people.lead, A, link.id);
    expect({ state: done.state, link: done.link, reviewedByName: done.reviewedByName }).toEqual({ state: "taken", link: "ended", reviewedByName: "Made-up lead" });
    const none = await unlock(noSuchLink(), "000000");
    for (const r of [await unlock(link.linkId, link.code), await page(link.linkId, proof), await send(link.linkId, proof, aSend())]) expect({ status: r.status, text: r.text }).toEqual({ status: none.status, text: none.text });
    // A taken line cannot be taken twice, and a keeper's own later value is the team's again.
    expect((await act(people.lead, A, { action: "take", reportId: link.id, all: true })).status).toBe(409);
    const own = await sheetPut(people.lead, { missionId: A.id, rowId: one0.id, onSite: { onSite: "yes", amount: 111, amountNote: "made-up shelf note", unit: "ampoules", typedAt: new Date().toISOString() } });
    expect(own.status).toBe(200);
    expect(await onSheet("Testdrug One")).toMatchObject({ amount: 111, source: "team", reportedByName: null });
  });

  test("set aside writes nothing to the sheet and leaves the link open; ending it closes the link", async () => {
    const link = await make(people.lead, A, "Made-up Aside Person");
    const proof = await proofFor(link);
    expect((await act(people.lead, A, { action: "set_aside", reportId: link.id })).status).toBe(409);
    expect((await act(people.lead, A, { action: "take", reportId: link.id, all: true })).status).toBe(409);
    await send(link.linkId, proof, aSend());
    const sheetBefore = await digests(...SHEET_TABLES);
    expect((await act(people.lead, A, { action: "set_aside", reportId: link.id })).status).toBe(200);
    expect(await reportOf(people.lead, A, link.id)).toMatchObject({ state: "set_aside", link: "open", reviewedByName: "Made-up lead" });
    expect(await digests(...SHEET_TABLES)).toEqual(sheetBefore);
    // The link still works: a new send is a new report, not checked.
    expect((await send(link.linkId, proof, aSend())).status).toBe(200);
    expect(await reportOf(people.lead, A, link.id)).toMatchObject({ state: "sent", reviewedByName: null });
    expect((await act(people.lead, A, { action: "end", reportId: link.id })).status).toBe(200);
    expect(await reportOf(people.lead, A, link.id)).toMatchObject({ state: "ended", link: "ended" });
    expect((await send(link.linkId, proof, aSend())).status).toBe(401);
    expect(await digests(...SHEET_TABLES)).toEqual(sheetBefore);
  });

  // ── Rule 9: the limits ─────────────────────────────────────────────────────────────────────

  test("at most five open links per mission, and none for a completed one", async () => {
    const made: Link[] = [];
    for (let i = 0; i < DRUG_REPORT_LIMITS.openLinks; i++) made.push(await make(people.lead, D, `Made-up Person ${i}`));
    expect(DRUG_REPORT_LIMITS.openLinks).toBe(5);
    const sixth = await act(people.lead, D, { action: "make", forName: "Made-up Sixth Person", days: 7 });
    expect(sixth.status).toBe(409);
    expect((await reports(people.lead, D)).body.canMake).toBe(false);
    // Another mission's links do not count, and an ended one makes room.
    const elsewhere = await make(people.lead, A, "Made-up Elsewhere");
    expect((await act(people.lead, D, { action: "end", reportId: made[0].id })).status).toBe(200);
    const again = await make(people.lead, D, "Made-up Again");
    for (const link of [...made.slice(1), again]) await act(people.lead, D, { action: "end", reportId: link.id });
    await act(people.lead, A, { action: "end", reportId: elsewhere.id });
    // Days are 3, 7 or 14; a name is needed and has a cap.
    for (const body of [{ days: 30 }, { days: "7" }, { forName: "" }, { forName: "x".repeat(DRUG_REPORT_LIMITS.personName + 1) }, { forRole: "x".repeat(DRUG_REPORT_LIMITS.personRole + 1) }]) {
      expect({ body, status: (await act(people.lead, D, { action: "make", forName: "Made-up Person", days: 7, ...body })).status }).toEqual({ body, status: 400 });
    }
    const forAdmin = await act(people.admin, C, { action: "make", forName: "Made-up Person", days: 7 });
    expect(forAdmin.status).toBe(409);
    expect((await q("select 1 from mission_drug_reports where mission_id = $1", [C.id])).length).toBe(0);
  });

  test("at most ten sends per link", async () => {
    const link = await make(people.lead, A, "Made-up Ten Sends");
    const proof = await proofFor(link);
    expect(DRUG_REPORT_LIMITS.sends).toBe(10);
    for (let i = 0; i < DRUG_REPORT_LIMITS.sends; i++) expect({ i, status: (await send(link.linkId, proof, aSend())).status }).toEqual({ i, status: 200 });
    const before = await digests(...OWN);
    const eleventh = await send(link.linkId, proof, aSend());
    expect({ status: eleventh.status, body: eleventh.body }).toEqual({ status: 400, body: { error: "refused" } });
    expect(await digests(...OWN)).toEqual(before);
    expect((await reportOf(people.lead, A, link.id)).sent).toBe(10);
    await act(people.lead, A, { action: "end", reportId: link.id });
  });

  test("the record of use keeps the address only as the repository's keyed digest, and the ceiling per address is the check's own", async () => {
    const ip = "203.0.113.99";
    const link = await make(people.lead, A, "Made-up Address");
    expect((await unlock(link.linkId, aWrongCode(link.code), ip)).status).toBe(401);
    const proofed = await unlock(link.linkId, link.code, `${ip}, 198.51.100.1`);
    expect(proofed.status).toBe(200);
    const uses = await q<{ what: string; ip_hash: string }>("select what, ip_hash from mission_drug_report_attempts where report_id = $1 order by at", [link.id]);
    expect(uses.map((u) => u.what)).toEqual(["failed", "opened"]);
    for (const use of uses) {
      expect(use.ip_hash).toBe(rxPolicy.hashIp(ip)!);
      expect(use.ip_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(use.ip_hash).not.toContain(ip);
      // Keyed: the digest of the bare address is another.
      expect(use.ip_hash).not.toBe(createHash("sha256").update(ip).digest("hex"));
    }
    // The ceiling: twenty tries an hour from one address over every link; then "wait", whatever the link.
    const ceiling = rxPolicy.RX_ACCESS_POLICY.IP_ATTEMPTS_PER_HOUR;
    await q(`insert into mission_drug_report_attempts (report_id, what, ip_hash) select $1, 'failed', $2 from generate_series(1, $3)`, [link.id, rxPolicy.hashIp(ip), ceiling - uses.length]);
    const other = await make(people.lead, A, "Made-up Address Two");
    for (const r of [await unlock(other.linkId, other.code, ip), await unlock(noSuchLink(), "000000", ip)]) {
      expect({ status: r.status, body: r.body, cookie: r.cookie }).toEqual({ status: 429, body: { error: "throttled" }, cookie: null });
    }
    // Another address is not held up.
    expect((await unlock(other.linkId, other.code, "203.0.113.100")).status).toBe(200);
    for (const l of [link, other]) await act(people.lead, A, { action: "end", reportId: l.id });
  });

  test("a mission that is deleted takes its links and their record of use with it", async () => {
    const gone = { id: "", name: `Made-up Report Mission Gone ${tag}` };
    await mission(gone);
    const link = await make(people.admin, gone, "Made-up Gone Person");
    await unlock(link.linkId, aWrongCode(link.code));
    expect((await q("select 1 from mission_drug_report_attempts where report_id = $1", [link.id])).length).toBe(1);
    await q("delete from missions where id = $1", [gone.id]);
    expect((await q("select 1 from mission_drug_reports where id = $1", [link.id])).length).toBe(0);
    expect((await q("select 1 from mission_drug_report_attempts where report_id = $1", [link.id])).length).toBe(0);
  });
});
