// The mission filter of the admin's medication orders against a real Postgres
// (docs/features/anesthesia/drugs-on-a-mission, D4; phase DR6).
//
// The route is the real one, GET /api/admin/GET/med-orders, run with a session handed to it.
// What is held here:
//   - who is answered is as it was: signed out 401, not an admin 403, with the filter and without;
//   - without ?missionId= the answer is the list as it always was;
//   - with it, only the orders whose patient is on that mission, and the counts follow;
//   - an id of a mission that does not exist, of another demo space's patients, or a text that
//     is no id shows no order, and no filter ever shows an order the caller did not already get.
//
// Every row is made up here: two missions, patients without a history, requests for medicines
// that are not medicines ("Testmed Alpha").
//
// Runs only when ORDERS_OF_MISSION_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   ORDERS_OF_MISSION_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/anesthesia/ordersOfMission.db.test.ts
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { UserSession } from "@/lib/dal";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.ORDERS_OF_MISSION_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const AUTHOR = "Quill Testauthor";

describe.skipIf(!url)("the mission filter of the medication orders on a scratch database", () => {
  let pool: Pool;
  let current: UserSession | null = null;
  const dal = dalStandIn(() => current);
  let admin: UserSession;
  let doctor: UserSession; // a Doctor account without admin rights
  let triage: UserSession; // a triage account without admin rights
  let adminInSpace: UserSession; // the admin, as if signed in to a demo visitor's space
  let adminElsewhere: UserSession; // the admin, as if signed in to another visitor's space
  const space = randomUUID();
  let mission: string;
  let other: string;
  const patients: string[] = [];
  /** The orders made here, by a word for each. */
  const order: Record<string, string> = {};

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
  const makeMission = async (name: string) => (await one<{ id: string }>("insert into missions (name, country) values ($1, 'Testland') returning id", [name])).id;
  const makePatient = async (first: string, missionId: string | null, inSpace: string | null = null) => {
    const p = await one<{ id: string }>(
      "insert into patients (first_name, last_name, gender, mission_id, demo_space) values ($1, 'Nobody', 'Female', $2, $3) returning id",
      [first, missionId, inSpace],
    );
    patients.push(p.id);
    return p.id;
  };
  const request = async (word: string, patientId: string, at: string) => {
    const o = await one<{ id: string }>(
      `insert into med_orders (doctor_specialty, prescribing_dr, dr_email, dr_id, order_date, patient_name, patient_phone, patient_city, patient_country, patient_id, medications)
       values ('Test specialty', $1, 'nobody@example.test', $2, $3::timestamptz, 'Zed Nobody', '000', 'Testville', 'Testland', $4, $5::json) returning id`,
      [AUTHOR, admin.userId, at, patientId, JSON.stringify([{ _id: "1", diagnosis: "Made-up", medication: "Testmed Alpha", dosage: "9 units", frequency: "Never", quantity: "77" }])],
    );
    order[word] = o.id;
  };

  interface Answer {
    status: number;
    body: { orders?: Array<{ id: string }>; totalOrders?: number; totalPages?: number; currentPage?: number; error?: string } | null;
  }
  /** The route's answer for one caller. */
  async function ask(who: UserSession | null, query: string): Promise<Answer> {
    current = who;
    const { NextRequest } = await import("next/server");
    const route = await import("@/app/api/admin/GET/med-orders/route");
    const res = await route.GET(new NextRequest(`http://localhost:3456/api/admin/GET/med-orders${query}`));
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  /** The ids of every order a caller gets for a query, newest first as the route sends them. */
  const idsOf = async (who: UserSession, query: string): Promise<string[]> => {
    const r = await ask(who, `?limit=1000${query}`);
    expect(r.status).toBe(200);
    expect(r.body?.totalOrders).toBe(r.body?.orders?.length);
    return (r.body?.orders ?? []).map((o) => o.id);
  };
  const words = (ids: string[]) => ids.map((id) => Object.keys(order).find((w) => order[w] === id) ?? "seeded").sort();

  beforeAll(async () => {
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    pool = new Pool({ connectionString: url, max: 3 });
    mock.module("@/lib/dal", () => dal.module);

    admin = await sessionOf("amira@demo.firstline.local");
    doctor = await sessionOf("james@demo.firstline.local");
    triage = await sessionOf("karim@demo.firstline.local");
    expect([admin.isAdmin, doctor.isAdmin, triage.isAdmin]).toEqual([true, false, false]);
    adminInSpace = { ...admin, demoSpace: space };
    adminElsewhere = { ...admin, demoSpace: randomUUID() };

    mission = await makeMission("Made-up Orders Test Mission");
    other = await makeMission("Made-up Other Orders Mission");
    await request("zed", await makePatient("Zed", mission), "2026-01-01T08:00:00Z");
    await request("yan", await makePatient("Yan", mission), "2026-01-02T08:00:00Z");
    await request("xiu", await makePatient("Xiu", other), "2026-01-03T08:00:00Z");
    // A patient on no mission, and a demo visitor's own patient on the first mission.
    await request("vic", await makePatient("Vic", null), "2026-01-04T08:00:00Z");
    await request("wes", await makePatient("Wes", mission, space), "2026-01-05T08:00:00Z");
    // The order takes its space from its patient (the database's own rule).
    expect((await one<{ demo_space: string | null }>("select demo_space from med_orders where id = $1", [order.wes])).demo_space).toBe(space);
  });

  afterAll(async () => {
    await pool.query("delete from patients where id = any($1::uuid[])", [patients]);
    await pool.query("delete from missions where id = any($1::uuid[])", [[mission, other].filter(Boolean)]);
    dal.handOver();
    await pool.end();
  });

  test("who is answered is as it was: signed out 401, not an admin 403, whatever the filter", async () => {
    for (const query of ["", `?missionId=${mission}`, `?missionId=${randomUUID()}`, "?missionId=not-a-uuid"]) {
      expect({ query, status: (await ask(null, query)).status }).toEqual({ query, status: 401 });
      for (const who of [doctor, triage]) {
        const r = await ask(who, query);
        expect({ who: who.email, query, status: r.status, orders: r.body?.orders }).toEqual({ who: who.email, query, status: 403, orders: undefined });
      }
    }
  });

  test("without the filter the answer is the list as it always was: every order of the caller's space", async () => {
    const all = await idsOf(admin, "");
    const stored = await q<{ id: string }>("select id from med_orders where demo_space is null order by order_date desc");
    expect(all).toEqual(stored.map((o) => o.id));
    expect(words(all).filter((w) => w !== "seeded")).toEqual(["vic", "xiu", "yan", "zed"]);
    // An empty ?missionId= names no mission: the same list.
    expect(await idsOf(admin, "&missionId=")).toEqual(all);
  });

  test("with the filter: only the orders whose patient is on that mission", async () => {
    expect(words(await idsOf(admin, `&missionId=${mission}`))).toEqual(["yan", "zed"]);
    expect(words(await idsOf(admin, `&missionId=${other}`))).toEqual(["xiu"]);
    // The id in capitals is the same mission.
    expect(words(await idsOf(admin, `&missionId=${mission.toUpperCase()}`))).toEqual(["yan", "zed"]);
  });

  test("the counts and the pages follow the filter", async () => {
    const first = await ask(admin, `?page=1&limit=1&missionId=${mission}`);
    expect(first.status).toBe(200);
    expect({ total: first.body?.totalOrders, pages: first.body?.totalPages, page: first.body?.currentPage }).toEqual({ total: 2, pages: 2, page: 1 });
    // Newest first, as without the filter.
    expect(words((first.body?.orders ?? []).map((o) => o.id))).toEqual(["yan"]);
    const second = await ask(admin, `?page=2&limit=1&missionId=${mission}`);
    expect(words((second.body?.orders ?? []).map((o) => o.id))).toEqual(["zed"]);
  });

  test("a mission that does not exist, and a text that is no id, show no order", async () => {
    for (const query of [`&missionId=${randomUUID()}`, "&missionId=not-a-uuid", "&missionId=org", `&missionId=${mission}%27%20or%20true`]) {
      const r = await ask(admin, `?limit=1000${query}`);
      expect({ query, status: r.status, orders: r.body?.orders, total: r.body?.totalOrders, pages: r.body?.totalPages }).toEqual({ query, status: 200, orders: [], total: 0, pages: 0 });
    }
  });

  test("a demo visitor's space: the filter shows their own space's orders only, and nothing of another", async () => {
    // Without a space (an organization's server): the visitor's order is not in the answer.
    expect(words(await idsOf(admin, `&missionId=${mission}`))).not.toContain("wes");
    // The visitor: their own copy and nothing else.
    expect(words(await idsOf(adminInSpace, ""))).toEqual(["wes"]);
    expect(words(await idsOf(adminInSpace, `&missionId=${mission}`))).toEqual(["wes"]);
    expect(await idsOf(adminInSpace, `&missionId=${other}`)).toEqual([]);
    // An admin of another space gets nothing of this one, with any id.
    for (const m of [mission, other, randomUUID()]) expect(await idsOf(adminElsewhere, `&missionId=${m}`)).toEqual([]);
  });

  test("no filter ever shows an order the caller did not already get", async () => {
    const seededMissions = await q<{ id: string }>("select id from missions");
    for (const who of [admin, adminInSpace, adminElsewhere]) {
      const all = new Set(await idsOf(who, ""));
      for (const m of [...seededMissions.map((s) => s.id), randomUUID(), "not-a-uuid", ""]) {
        const narrowed = await idsOf(who, `&missionId=${m}`);
        expect({ m, more: narrowed.filter((id) => !all.has(id)) }).toEqual({ m, more: [] });
      }
    }
  });

  test("a read: asking stores nothing", async () => {
    const count = async () => (await one<{ n: number }>("select (select count(*) from med_orders) + (select count(*) from chart_access_log) as n")).n;
    const before = await count();
    await idsOf(admin, `&missionId=${mission}`);
    expect(await count()).toBe(before);
  });
});
