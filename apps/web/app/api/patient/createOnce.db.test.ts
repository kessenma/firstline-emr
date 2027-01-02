// A patient create that reaches the server a second time, against a real Postgres and the real
// route (POST /api/patient with a Bearer session, as the phone's upload sends it).
//
// The phone makes a patient offline with its own id and uploads the create later. When the
// answer is lost it sends the same create again, possibly much later. What must hold:
//   - an id the server does not know: created as before (row, creator on the care team, list
//     rows, one notice to triage);
//   - the id of a patient this account created: answered 201 with the patient as it is now,
//     and nothing is written but one open in the record of chart access (a repeat is not an
//     edit: what was changed since stays);
//   - the id of a patient someone else created, or a creator who can't open the chart: the
//     answers of lib/patient/createExisting.ts, nothing written;
//   - the same create several times at once: one patient, every request answered 201.
//
// Runs only when CREATE_ONCE_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It makes its own
// people and patients (made-up, e-mail addresses at example.test), replaces modules for its
// whole process and ends the app's connection pool: a throwaway copy only, and one of its own.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

const url = process.env.CREATE_ONCE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("a patient create sent again, on a scratch database", () => {
  let pool: Pool;
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const SPINE = "Spine";
  const HAND = "Hand & Upper Extremity";
  // The answers for anyone but the creator (lib/patient/createExisting.ts).
  const EXISTS = { error: "A patient with this id already exists. Send changes to the patient's own address.", code: "patient_exists" };
  const NOT_FOUND = { error: "Patient Not Found" };
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  let serial = 0;
  const person = async (list: string[] | null, options: { type?: string; admin?: boolean } = {}) => {
    serial += 1;
    const [row] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, doctor_specialty)
       values ($1, 'Made-up', $2, $3, true, $4) returning id`,
      [`create-once-${serial}-${Date.now()}@example.test`, `Once ${serial}`, options.type ?? CLINICIAN, list],
    );
    if (options.admin) {
      await q(
        "insert into admins (user_id, first_name, last_name, email) select id, first_name, last_name, email from users where id = $1",
        [row.id],
      );
    }
    return row.id;
  };

  /** Everything a repeated or refused create must leave alone, for one patient. */
  const held = async (id: string) =>
    JSON.stringify(
      await q(
        `select (select to_jsonb(p) from patients p where p.id = $1) as patient,
                (select coalesce(json_agg(to_jsonb(t) order by t.created_at, t.id), '[]') from patient_care_team t where t.patient_id = $1) as team,
                (select coalesce(json_agg(to_jsonb(i) order by i.created_at, i.id), '[]') from patient_list_items i where i.patient_id = $1) as items,
                (select coalesce(json_agg(json_build_array(s.specialty_id, s.position) order by s.position, s.specialty_id), '[]') from patient_specialties s where s.patient_id = $1) as specialties,
                (select coalesce(json_agg(json_build_array(a.user_id, a.reason) order by a.user_id, a.reason), '[]') from patient_access a where a.patient_id = $1) as access,
                (select count(*)::int from notifications n where n.patient_id = $1) as notices,
                (select count(*)::int from notification_recipients r join notifications n on n.id = r.notification_id where n.patient_id = $1) as recipients,
                (select count(*)::int from chart_access_log l where l.patient_id = $1) as log_rows`,
        [id],
      ),
    );
  /**
   * The snapshot after the creator's create was answered with the patient as it is now: the
   * same, plus one open of the chart in the record of chart access (counted once within the
   * repeat window, however often the create comes).
   */
  const withOneOpen = (before: string) => {
    expect(before).toContain('"log_rows":0');
    return before.replace('"log_rows":0', '"log_rows":1');
  };
  const opens = async (id: string) =>
    q<{ user_id: string; action: string; source: string }>(
      "select user_id, action::text, source::text from chart_access_log where patient_id = $1 order by occurred_at",
      [id],
    );
  const notices = async (id: string) =>
    (await q<{ n: number }>("select count(*)::int as n from notifications where patient_id = $1", [id]))[0].n;
  /**
   * The notice to triage is sent without waiting for it: wait until the first one has landed
   * with its recipients (two equal counts in a row).
   */
  const settled = async (id: string) => {
    for (let i = 0; i < 60 && (await notices(id)) < 1; i++) await sleep(50);
    const recipients = async () =>
      (await q<{ n: number }>(
        "select count(*)::int as n from notification_recipients r join notifications n on n.id = r.notification_id where n.patient_id = $1",
        [id],
      ))[0].n;
    for (let i = 0, last = -1; i < 30; i++) {
      const now = await recipients();
      if (now === last && (now > 0 || i >= 6)) break;
      last = now;
      await sleep(200);
    }
  };
  /** After a request that must not tell anyone: time for a stray notice to land all the same. */
  const quiet = () => sleep(600);

  let tokenFor: (id: string) => Promise<string>;
  let create: (token: string | null, body: unknown) => Promise<{ status: number; body: Record<string, any> }>;
  /** What the phone's upload sends for a patient made offline. */
  const phoneBody = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    firstName: "Made-up",
    lastName: "Once",
    dob: "1990-02-03",
    language: "English",
    chiefComplaint: "made-up complaint",
    city: "Testtown",
    specialties: [SPINE],
    status: "Pre-Op / Not Cleared",
    priority: "Not Selected",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  });
  const madeBy = async (creator: string, over: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID();
    const first = await create(await tokenFor(creator), phoneBody(id, over));
    expect(first.status).toBe(201);
    await settled(id);
    return id;
  };

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up-secret-for-the-create-once-test-0123456789";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-create-once-test";
    // The session check outside a running Next server: no cookie session, Bearer tokens only.
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 2 });
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const { NextRequest } = await import("next/server");
    const { POST } = await import("@/app/api/patient/route");
    tokenFor = async (id) => {
      const [row] = await q<{ email: string; token_version: number }>("select email, token_version from users where id = $1", [id]);
      return signSessionToken({ id, email: row.email, sessionId: await startedSessionId(id) }, row.token_version ?? 0);
    };
    create = async (token, body) => {
      const response = await POST(
        new NextRequest("http://localhost/api/patient", {
          method: "POST",
          headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      return { status: response.status, body: (await response.json()) as Record<string, any> };
    };
  });

  afterAll(async () => {
    // A notice still being written (it is sent without waiting) needs the pool.
    await quiet();
    for (const name of ENV) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("an id the server does not know: created as before", async () => {
    const creator = await person([SPINE]);
    const id = crypto.randomUUID();
    const first = await create(await tokenFor(creator), phoneBody(id, { listItems: [{ kind: "allergy", text: "made-up allergy" }] }));
    expect(`${first.status} ${first.body.message} ${first.body.patient?.id}`).toBe(`201 Patient created successfully! ${id}`);
    await settled(id);
    const [row] = await q<{ created_by_id: string; first_name: string; status: string }>(
      "select created_by_id, first_name, status from patients where id = $1",
      [id],
    );
    expect(row).toEqual({ created_by_id: creator, first_name: "Made-up", status: "Pre-Op / Not Cleared" });
    expect(await q("select user_id, role::text, removed_at from patient_care_team where patient_id = $1", [id])).toEqual([
      { user_id: creator, role: "consulting", removed_at: null },
    ]);
    expect(await q("select kind::text, text from patient_list_items where patient_id = $1", [id])).toEqual([
      { kind: "allergy", text: "made-up allergy" },
    ]);
    expect(await q("select message from notifications where patient_id = $1", [id])).toEqual([
      { message: "New patient created: Made-up Once" },
    ]);
  });

  test("the creator's create again, unchanged: the same answer, nothing written", async () => {
    const creator = await person([SPINE]);
    const id = await madeBy(creator);
    const before = await held(id);
    await sleep(20);
    const again = await create(await tokenFor(creator), phoneBody(id));
    await quiet();
    expect(`${again.status} ${again.body.message} ${again.body.patient?.id}`).toBe(`201 Patient created successfully! ${id}`);
    expect(Object.keys(again.body).sort()).toEqual(["message", "patient"]);
    expect(await held(id)).toBe(withOneOpen(before));
    expect(await opens(id)).toEqual([{ user_id: creator, action: "open", source: "phone" }]);
  });

  test("the creator's create again after someone edited the patient: the edit stays", async () => {
    const creator = await person([SPINE]);
    const id = await madeBy(creator);
    // What an admin's edit leaves: another name, status and priority, and one more specialty.
    await q(
      `update patients set first_name = 'Edited', last_name = 'Since', status = 'Pre-Op / Cleared', priority = 'Urgent',
              updated_at = now() where id = $1`,
      [id],
    );
    await q(
      `insert into patient_specialties (patient_id, specialty_id, position)
       select $1, id, 1 from specialties where name = $2`,
      [id, HAND],
    );
    const before = await held(id);
    const again = await create(await tokenFor(creator), phoneBody(id, { listItems: [{ kind: "allergy", text: "made-up allergy" }], allergies: "made-up old text" }));
    await quiet();
    expect(again.status).toBe(201);
    expect(`${again.body.patient.firstName} ${again.body.patient.lastName} ${again.body.patient.status} ${again.body.patient.priority}`).toBe(
      "Edited Since Pre-Op / Cleared Urgent",
    );
    expect(again.body.patient.specialties).toEqual([SPINE, HAND]);
    expect(await held(id)).toBe(withOneOpen(before));
  });

  test("a first create with list rows and old history text, sent again: no second set of rows", async () => {
    const creator = await person([SPINE]);
    const body = (id: string) =>
      phoneBody(id, {
        listItems: [{ kind: "allergy", text: "made-up allergy" }, { id: crypto.randomUUID(), kind: "medication", text: "made-up medicine" }],
        pmhx: "made-up illness",
      });
    const id = crypto.randomUUID();
    const sent = body(id);
    expect((await create(await tokenFor(creator), sent)).status).toBe(201);
    await settled(id);
    const before = await held(id);
    expect((await q("select 1 from patient_list_items where patient_id = $1", [id])).length).toBe(3);
    for (let i = 0; i < 2; i++) expect((await create(await tokenFor(creator), sent)).status).toBe(201);
    await quiet();
    expect(await held(id)).toBe(withOneOpen(before));
  });

  test("the id of a patient someone else created: the edit route's 404 or told it exists, nothing written", async () => {
    const creator = await person([SPINE]);
    const id = await madeBy(creator);
    const [seeded] = await q<{ id: string }>("select id from patients where created_by_id is null order by id limit 1");
    // A clinician who may not open the chart, one who may (the same specialty), triage, an admin.
    const callers = [await person([HAND]), await person([SPINE]), await person(null, { type: TRIAGE }), await person(null, { type: TRIAGE, admin: true })];
    const refusals = [`404 ${JSON.stringify(NOT_FOUND)}`, `409 ${JSON.stringify(EXISTS)}`];
    for (const target of [id, seeded.id]) {
      const before = await held(target);
      const answers: string[] = [];
      for (const who of callers) {
        const answer = await create(
          await tokenFor(who),
          phoneBody(target, { firstName: "Other", lastName: "Values", dob: null, specialties: [HAND], telegramChatId: "555000111", listItems: [{ kind: "allergy", text: "made-up allergy" }] }),
        );
        answers.push(`${answer.status} ${JSON.stringify(answer.body)}`);
      }
      // The made patient (Spine): the Hand clinician can't open it, the others can.
      if (target === id) expect(answers).toEqual([refusals[0], refusals[1], refusals[1], refusals[1]]);
      else for (const answer of answers) expect(refusals).toContain(answer);
      await quiet();
      expect(await held(target)).toBe(before);
    }
  });

  test("a creator who may no longer open the chart: the edit route's 404, nothing written", async () => {
    const creator = await person([HAND]);
    const id = await madeBy(creator, { specialties: [SPINE], phone: { countryCode: "+962", number: "790000000" } });
    // The creator has left the care team (the row is closed and the patient's own copy of the team is empty).
    await q("update patient_care_team set removed_at = now() where patient_id = $1 and user_id = $2", [id, creator]);
    await q("update patients set care_team = '[]'::jsonb where id = $1", [id]);
    const before = await held(id);
    const again = await create(await tokenFor(creator), phoneBody(id));
    await quiet();
    expect(`${again.status} ${JSON.stringify(again.body)}`).toBe(`404 ${JSON.stringify(NOT_FOUND)}`);
    expect(await held(id)).toBe(before);
  });

  test("a repeat is answered before its body is looked at", async () => {
    const creator = await person([SPINE]);
    const id = await madeBy(creator);
    const before = await held(id);
    const again = await create(await tokenFor(creator), { id, specialties: ["Made-up specialty nobody has"], listItems: "not a list", requireGender: true });
    expect(again.status).toBe(201);
    expect(await held(id)).toBe(withOneOpen(before));
  });

  test("the same create several times at once: one patient, every request answered 201", async () => {
    const creator = await person([SPINE]);
    const token = await tokenFor(creator);
    for (let round = 0; round < 3; round++) {
      const id = crypto.randomUUID();
      const body = phoneBody(id, { listItems: [{ kind: "allergy", text: "made-up allergy" }] });
      const answers = await Promise.all(Array.from({ length: 5 }, () => create(token, body)));
      expect(answers.map((a) => a.status)).toEqual([201, 201, 201, 201, 201]);
      expect(answers.every((a) => a.body.patient?.id === id)).toBe(true);
      await quiet();
      expect(await notices(id)).toBe(1);
      expect((await q("select 1 from patient_list_items where patient_id = $1", [id])).length).toBe(1);
      expect((await q("select 1 from patient_care_team where patient_id = $1 and user_id = $2 and removed_at is null", [id, creator])).length).toBe(1);
    }
  }, 30_000);

  test("no session: 401 as before, for a known id too", async () => {
    const id = await madeBy(await person([SPINE]));
    const before = await held(id);
    for (const body of [phoneBody(crypto.randomUUID()), phoneBody(id)]) {
      const answer = await create(null, body);
      expect(`${answer.status} ${JSON.stringify(answer.body)}`).toBe(`401 ${JSON.stringify({ error: "Unauthorized" })}`);
    }
    expect(await held(id)).toBe(before);
  });
});
