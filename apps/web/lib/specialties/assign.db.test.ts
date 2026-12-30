// lib/specialties/assign.ts against a real Postgres, and every route that writes a list
// through it, with the real handlers (docs/features/specialties-and-demo-entry, phase G5).
//
//   * the module: catalogue names only; matched like the database's copy and stored in the
//     catalogue's spelling; which names may be given new; a name already held may stay and
//     any name can be taken off; two per person; a bounded lookup; a write takes only a
//     checked list, writes nothing when nothing changes, and leaves nothing when its
//     transaction is rolled back; the rows and the chart rule are right when it returns;
//   * each route: what a name outside the catalogue gets, and that a valid list is stored
//     as the catalogue spells it; nobody is locked out by a name they held;
//   * the phone's upload path: the names released builds send still pass.
//
// Who may call each route is held by writers.rights.db.test.ts.
//
// Runs only when SPECIALTY_ASSIGN_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It makes its own
// people and patients (made-up, e-mail addresses at example.test), changes catalogue rows,
// replaces modules for its whole process and ends the app's connection pool: a throwaway
// copy only, and one of its own.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { DoctorSpecialties } from "@firstline/shared/constants";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

const url = process.env.SPECIALTY_ASSIGN_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("writing specialties, on a scratch database", () => {
  let pool: Pool;
  type Db = (typeof import("@/db"))["db"];
  let db: Db;
  let assign: typeof import("./assign");
  let orm: typeof import("drizzle-orm");
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  const SPINE = "Spine";
  const HAND = "Hand & Upper Extremity";
  const FOOT = "Foot & Ankle";
  const TRAUMA = "Orthopedic Trauma";
  /** Retired by this test: a specialty of a field in use that is no longer offered. */
  const RETIRED = "Orthopedic Oncology";
  /** Of a field that is not in use on a new server. */
  const NOT_IN_USE = "Anesthesia";
  /** A name from before the rule: written through the column, so the copy kept it. */
  const MADE_UP = "Made-up writer specialty";
  const LONG_MADE_UP = `Made-up ${"long ".repeat(70)}name`;
  const NEVER_SEEN = "Never seen specialty";
  const notOnTheList = (...names: string[]) =>
    `${names.map((n) => `"${n}"`).join(", ")} ${names.length === 1 ? "is" : "are"} not on this organization's list of specialties`;
  const CAP = "The list of specialties is not one this server takes";

  let serial = 0;
  /** A made-up person, written through the column: the way a list from before the rule got there. */
  const person = async (list: string[] | null, options: { type?: string; admin?: boolean } = {}) => {
    serial += 1;
    const [row] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, doctor_specialty)
       values ($1, 'Made-up', $2, $3, true, $4) returning id`,
      [`writer-${serial}-${Date.now()}@example.test`, `Writer ${serial}`, options.type ?? CLINICIAN, list],
    );
    if (options.admin) {
      await q(
        "insert into admins (user_id, first_name, last_name, email) select id, first_name, last_name, email from users where id = $1",
        [row.id],
      );
    }
    return row.id;
  };
  const patient = async (list: string[] | null) => {
    serial += 1;
    const [row] = await q<{ id: string }>(
      "insert into patients (first_name, last_name, specialties) values ('Made-up', $1, $2) returning id",
      [`Writer patient ${serial}`, list],
    );
    return row.id;
  };
  /** What is stored for a person or patient: the list, and the names of the rows in order. */
  const heldBy = async (kind: "person" | "patient", id: string) => {
    const [row] =
      kind === "person"
        ? await q<{ list: string[] | null; rows: string[] }>(
            `select u.doctor_specialty as list, array(select s.name from user_specialties h join specialties s on s.id = h.specialty_id
               where h.user_id = u.id order by h.position, s.name) as rows from users u where u.id = $1`,
            [id],
          )
        : await q<{ list: string[] | null; rows: string[] }>(
            `select p.specialties as list, array(select s.name from patient_specialties h join specialties s on s.id = h.specialty_id
               where h.patient_id = p.id order by h.position, s.name) as rows from patients p where p.id = $1`,
            [id],
          );
    return row;
  };
  const stored = async (kind: "person" | "patient", id: string) => (await heldBy(kind, id)).list;
  const catalogueSize = async () => (await q<{ n: number }>("select count(*)::int as n from specialties"))[0].n;
  const outOfStep = async () => (await q<{ n: number }>("select count(*)::int as n from specialties_in_step()"))[0].n;
  const chartsOf = async (userId: string, patientId: string) =>
    (await q<{ reason: string }>("select reason from patient_access where user_id = $1 and patient_id = $2", [userId, patientId])).map(
      (r) => r.reason,
    );

  let tokenFor: (id: string) => Promise<string>;
  let call: (
    handler: (request: never, context: never) => Promise<Response>,
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
    params?: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, any> }>;
  const answer = (got: { status: number; body: Record<string, unknown> }) => `${got.status} ${JSON.stringify(got.body)}`;

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up-secret-for-the-specialty-writers-test-0123456789";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-specialty-writers-test";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 2 });
    ({ db } = await import("@/db"));
    assign = await import("./assign");
    orm = await import("drizzle-orm");
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const { NextRequest } = await import("next/server");
    tokenFor = async (id) => {
      const [row] = await q<{ email: string; token_version: number }>("select email, token_version from users where id = $1", [id]);
      return signSessionToken({ id, email: row.email, sessionId: await startedSessionId(id) }, row.token_version ?? 0);
    };
    call = async (handler, method, path, token, body, params) => {
      const response = await handler(
        new NextRequest(`http://localhost${path}`, {
          method,
          headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }) as never,
        { params: Promise.resolve(params ?? {}) } as never,
      );
      return { status: response.status, body: (await response.json()) as Record<string, any> };
    };
    // The catalogue this file needs: one retired specialty, and two made-up names someone holds.
    await q("update specialties set retired_at = now() where name = $1", [RETIRED]);
    await person([MADE_UP]);
    await patient([LONG_MADE_UP]);
    expect(await q("select f.in_use from specialties s join specialty_fields f on f.id = s.field_id where s.name = $1", [NOT_IN_USE])).toEqual([
      { in_use: false },
    ]);
  });

  afterAll(async () => {
    for (const name of ENV) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  describe("the check", () => {
    test("catalogue names only: one sentence, nothing written, no specialty made", async () => {
      const before = await catalogueSize();
      const id = await person([SPINE]);
      const pid = await patient([SPINE]);
      for (const [kind, target] of [["person", id], ["patient", pid]] as const) {
        const given = kind === "person" ? await assign.assignPersonSpecialties(db, target, [SPINE, NEVER_SEEN]) : await assign.assignPatientSpecialties(db, target, [NEVER_SEEN, SPINE, "Another one"]);
        expect(given).toEqual({
          ok: false,
          message: kind === "person" ? notOnTheList(NEVER_SEEN) : notOnTheList(NEVER_SEEN, "Another one"),
          code: "SPECIALTY_NOT_ON_THE_LIST",
        });
        expect(await heldBy(kind, target)).toEqual({ list: [SPINE], rows: [SPINE] });
      }
      expect(await catalogueSize()).toBe(before);
    });

    test("matched as the copy matches, stored as the catalogue spells it: each name once, in order, no blank", async () => {
      const id = await person([SPINE]);
      const pid = await patient(null);
      expect(await assign.assignPersonSpecialties(db, id, [`\t${HAND.toUpperCase()} \n`, "", HAND, " spine"])).toEqual({ ok: true, value: [HAND, SPINE] });
      expect(await heldBy("person", id)).toEqual({ list: [HAND, SPINE], rows: [HAND, SPINE] });
      expect(await assign.assignPatientSpecialties(db, pid, ["foot & ankle", SPINE, "  ", "SPINE", TRAUMA, HAND])).toEqual({
        ok: true,
        value: [FOOT, SPINE, TRAUMA, HAND],
      });
      expect(await heldBy("patient", pid)).toEqual({ list: [FOOT, SPINE, TRAUMA, HAND], rows: [FOOT, SPINE, TRAUMA, HAND] });
      expect(await outOfStep()).toBe(0);
    });

    test("a name not held yet must be offered: not retired, of a field in use, not a made-up one", async () => {
      const id = await person([SPINE]);
      const pid = await patient([SPINE]);
      for (const name of [RETIRED, NOT_IN_USE, "Mental health", MADE_UP, MADE_UP.toUpperCase()]) {
        const refusal = { ok: false, message: notOnTheList(name.trim()), code: "SPECIALTY_NOT_ON_THE_LIST" };
        expect(await assign.checkPersonSpecialties(db, id, [SPINE, name])).toEqual(refusal as never);
        expect(await assign.checkPersonSpecialties(db, null, [name])).toEqual(refusal as never);
        expect(await assign.checkPatientSpecialties(db, pid, [name])).toEqual(refusal as never);
        expect(await assign.checkPatientSpecialties(db, null, [name])).toEqual(refusal as never);
      }
      // One that does not go on patients: a person may be given it, a patient may not.
      await q("update specialties set on_patients = false where name = $1", [TRAUMA]);
      try {
        expect((await assign.checkPersonSpecialties(db, id, [TRAUMA])).ok).toBe(true);
        expect(await assign.checkPatientSpecialties(db, pid, [TRAUMA])).toEqual({
          ok: false,
          message: notOnTheList(TRAUMA),
          code: "SPECIALTY_NOT_ON_THE_LIST",
        });
      } finally {
        await q("update specialties set on_patients = true where name = $1", [TRAUMA]);
      }
      // The eight compiled into the released apps are all offered, to people and to patients.
      const offered = DoctorSpecialties.filter((name) => name !== RETIRED);
      expect(offered.length).toBe(7);
      for (const name of offered) {
        expect((await assign.checkPersonSpecialties(db, null, [name])).ok).toBe(true);
        expect(await assign.checkPatientSpecialties(db, null, [name])).toEqual({ ok: true, value: [name] });
      }
    });

    test("a name already held may stay, whatever it is, and any name can be taken off", async () => {
      const id = await person([MADE_UP, RETIRED]);
      const pid = await patient([LONG_MADE_UP, RETIRED, NOT_IN_USE, MADE_UP]);
      // The whole list sent back (a form saving another field), also in another spelling.
      expect(await assign.checkPersonSpecialties(db, id, [MADE_UP, RETIRED])).toEqual({ ok: true, value: [MADE_UP, RETIRED] });
      expect(await assign.checkPersonSpecialties(db, id, [` ${MADE_UP.toLowerCase()}`, RETIRED])).toEqual({ ok: true, value: [MADE_UP, RETIRED] });
      expect(await assign.checkPatientSpecialties(db, pid, [LONG_MADE_UP, RETIRED, NOT_IN_USE, MADE_UP])).toEqual({
        ok: true,
        value: [LONG_MADE_UP, RETIRED, NOT_IN_USE, MADE_UP],
      });
      // One swapped for an offered one; one taken off; all taken off.
      expect(await assign.assignPersonSpecialties(db, id, [MADE_UP, SPINE])).toEqual({ ok: true, value: [MADE_UP, SPINE] });
      expect(await heldBy("person", id)).toEqual({ list: [MADE_UP, SPINE], rows: [MADE_UP, SPINE] });
      // Once let go, it is a name like any other that is not offered.
      expect((await assign.checkPersonSpecialties(db, id, [MADE_UP, RETIRED])).ok).toBe(false);
      expect(await assign.assignPatientSpecialties(db, pid, [NOT_IN_USE, FOOT, LONG_MADE_UP])).toEqual({ ok: true, value: [NOT_IN_USE, FOOT, LONG_MADE_UP] });
      expect(await assign.assignPatientSpecialties(db, pid, [])).toEqual({ ok: true, value: [] });
      expect(await heldBy("patient", pid)).toEqual({ list: [], rows: [] });
      expect((await assign.checkPatientSpecialties(db, pid, [LONG_MADE_UP])).ok).toBe(false);
    });

    test("a person holds at most two; a longer list passes only when it adds nothing", async () => {
      const refusal = { ok: false, message: "Choose at most 2 specialties", code: "TOO_MANY_SPECIALTIES" };
      const id = await person([SPINE]);
      expect(await assign.checkPersonSpecialties(db, id, [SPINE, HAND, FOOT])).toEqual(refusal as never);
      expect(await assign.checkPersonSpecialties(db, null, [SPINE, HAND, FOOT])).toEqual(refusal as never);
      expect((await assign.checkPersonSpecialties(db, id, [HAND, FOOT])).ok).toBe(true);
      expect((await assign.checkPersonSpecialties(db, id, [SPINE, HAND, "spine "])).ok).toBe(true);
      // Someone who held three before the rule: the same three, or fewer, but not another.
      const three = await person([SPINE, HAND, FOOT]);
      expect(await assign.checkPersonSpecialties(db, three, [FOOT, SPINE, HAND])).toEqual({ ok: true, value: [FOOT, SPINE, HAND] });
      expect((await assign.checkPersonSpecialties(db, three, [SPINE, HAND])).ok).toBe(true);
      expect(await assign.checkPersonSpecialties(db, three, [SPINE, HAND, TRAUMA])).toEqual(refusal as never);
      // A patient has no such limit.
      expect((await assign.checkPatientSpecialties(db, null, [SPINE, HAND, FOOT, TRAUMA])).ok).toBe(true);
    });

    test("what is not a list, and a list too long to ask the catalogue about", async () => {
      const id = await person([SPINE]);
      const pid = await patient([LONG_MADE_UP]);
      const notAList = { ok: false, message: "Specialties must be a list", code: "SPECIALTY_LIST_REFUSED" };
      const cap = { ok: false, message: CAP, code: "SPECIALTY_LIST_REFUSED" };
      for (const sent of [5, null, undefined, { 0: SPINE }, [SPINE, 5], [null]]) {
        expect(await assign.checkPersonSpecialties(db, id, sent)).toEqual(notAList as never);
      }
      // One name as text is a list of one, for a person (older change requests).
      expect(await assign.checkPersonSpecialties(db, id, HAND)).toEqual({ ok: true, value: [HAND] });
      for (const sent of [5, SPINE, `["${SPINE}"]`, undefined, [SPINE, 5]]) {
        expect(await assign.checkPatientSpecialties(db, pid, sent)).toEqual(cap as never);
      }
      expect(await assign.checkPatientSpecialties(db, pid, null)).toEqual({ ok: true, value: null });
      // Ten names not held yet at most, none longer than eighty characters; held ones do not count.
      const eleven = Array.from({ length: 11 }, (_, i) => `Made-up name ${i}`);
      expect(await assign.checkPatientSpecialties(db, pid, eleven)).toEqual(cap as never);
      expect(await assign.checkPersonSpecialties(db, id, eleven)).toEqual(cap as never);
      expect(await assign.checkPatientSpecialties(db, pid, ["x".repeat(81)])).toEqual(cap as never);
      expect(await assign.checkPatientSpecialties(db, null, [LONG_MADE_UP])).toEqual(cap as never);
      expect(await assign.checkPatientSpecialties(db, pid, [LONG_MADE_UP, SPINE])).toEqual({ ok: true, value: [LONG_MADE_UP, SPINE] });
      // The same name many times is one name.
      expect(await assign.checkPatientSpecialties(db, pid, Array.from({ length: 500 }, () => SPINE))).toEqual({ ok: true, value: [SPINE] });
    });
  });

  describe("the write", () => {
    test("takes only a list that came out of a check", async () => {
      const id = await person([SPINE]);
      const pid = await patient([SPINE]);
      await expect(assign.writePersonSpecialties(db, id, [NEVER_SEEN])).rejects.toThrow("did not come out of a check");
      await expect(assign.writePatientSpecialties(db, pid, [HAND])).rejects.toThrow("did not come out of a check");
      const ok = await assign.checkPatientSpecialties(db, pid, [HAND]);
      // A copy of a checked list is not the checked list.
      await expect(assign.writePatientSpecialties(db, pid, [...(ok as { value: string[] }).value])).rejects.toThrow();
      expect(await stored("person", id)).toEqual([SPINE]);
      expect(await stored("patient", pid)).toEqual([SPINE]);
      await assign.writePatientSpecialties(db, pid, (ok as { value: string[] }).value);
      expect(await heldBy("patient", pid)).toEqual({ list: [HAND], rows: [HAND] });
      // No list at all needs no check.
      await assign.writePatientSpecialties(db, pid, null);
      expect(await heldBy("patient", pid)).toEqual({ list: null, rows: [] });
    });

    test("the same list writes nothing; another spelling in the column is put right without touching a row", async () => {
      const id = await person([SPINE, HAND]);
      const pid = await patient([" spine ", HAND]);
      const version = async () =>
        JSON.stringify(
          await q(
            `select (select xmin::text from users where id = $1) as person, (select xmin::text from patients where id = $2) as patient,
                    (select json_agg(xmin::text order by id) from user_specialties where user_id = $1) as person_rows,
                    (select json_agg(json_build_array(id, xmin::text) order by id) from patient_specialties where patient_id = $2) as patient_rows`,
            [id, pid],
          ),
        );
      const before = await version();
      expect((await assign.assignPersonSpecialties(db, id, [SPINE, HAND])).ok).toBe(true);
      expect(JSON.parse(await version())[0].person).toBe(JSON.parse(before)[0].person);
      expect((await assign.assignPatientSpecialties(db, pid, [SPINE, HAND])).ok).toBe(true);
      const after = JSON.parse(await version())[0];
      expect(await stored("patient", pid)).toEqual([SPINE, HAND]);
      expect(after.patient).not.toBe(JSON.parse(before)[0].patient);
      expect(after.patient_rows).toEqual(JSON.parse(before)[0].patient_rows);
      expect(after.person_rows).toEqual(JSON.parse(before)[0].person_rows);
    });

    test("the rows and the chart rule are right when it returns; a rolled-back transaction leaves nothing", async () => {
      const clinician = await person([SPINE]);
      const other = await person([HAND]);
      const pid = await patient([]);
      expect(await chartsOf(clinician, pid)).toEqual([]);
      await assign.assignPatientSpecialties(db, pid, [SPINE]);
      expect(await chartsOf(clinician, pid)).toEqual(["specialty"]);
      expect(await chartsOf(other, pid)).toEqual([]);
      // The person's side: given the patient's specialty, the chart is theirs; taken off, it is not.
      await assign.assignPersonSpecialties(db, other, [HAND, SPINE]);
      expect(await chartsOf(other, pid)).toEqual(["specialty"]);
      await assign.assignPersonSpecialties(db, other, [HAND]);
      expect(await chartsOf(other, pid)).toEqual([]);
      expect(await q("select scope from sync_scope where user_id = any($1::uuid[]) order by 1", [[clinician, other]])).toEqual([
        { scope: "chart" },
        { scope: "chart" },
      ]);

      const everything = async () =>
        JSON.stringify(
          await q(
            `select (select json_agg(json_build_array(id, doctor_specialty) order by id) from users) as a,
                    (select json_agg(json_build_array(id, specialties) order by id) from patients) as b,
                    (select json_agg(json_build_array(user_id, specialty_id) order by 1, 2) from user_specialties) as c,
                    (select json_agg(json_build_array(patient_id, specialty_id) order by 1, 2) from patient_specialties) as d,
                    (select json_agg(json_build_array(user_id, patient_id, reason) order by 1, 2, 3) from patient_access) as e`,
          ),
        );
      const before = await everything();
      await expect(
        db.transaction(async (tx) => {
          await assign.assignPatientSpecialties(tx, pid, [HAND, FOOT]);
          await assign.assignPersonSpecialties(tx, clinician, [FOOT]);
          // Inside the transaction the rows are already the new ones.
          expect((await tx.execute(orm.sql`select reason from patient_access where user_id = ${clinician}::uuid and patient_id = ${pid}::uuid`)).rows).toEqual([
            { reason: "specialty" },
          ]);
          throw new Error("rolled back on purpose");
        }),
      ).rejects.toThrow("rolled back on purpose");
      expect(await everything()).toBe(before);
      expect(await outOfStep()).toBe(0);
    });
  });

  describe("the routes", () => {
    const REFUSED = { code: "SPECIALTY_NOT_ON_THE_LIST" };

    test("a new account: sign-up and an admin's create-user refuse the name and make nobody", async () => {
      const { POST: signUp } = await import("@/app/api/auth/signup/route");
      const { POST: createUser } = await import("@/app/api/admin/POST/create-user/route");
      const admin = await tokenFor(await person(null, { type: TRIAGE, admin: true }));
      const people = async () => (await q<{ n: number }>("select count(*)::int as n from users"))[0].n;
      const before = await people();
      const size = await catalogueSize();
      const account = (email: string, doctorSpecialty: unknown) => ({
        email,
        password: "made-up-password-1",
        accountType: CLINICIAN,
        firstName: "Made-up",
        lastName: "Writer new",
        gender: "Female",
        doctorSpecialty,
      });
      const stamp = Date.now();
      for (const name of [NEVER_SEEN, NOT_IN_USE, RETIRED, MADE_UP]) {
        expect(answer(await call(signUp, "POST", "/api/auth/signup", null, account(`w-su-${stamp}@example.test`, [SPINE, name])))).toBe(
          `400 ${JSON.stringify({ message: notOnTheList(name), ...REFUSED })}`,
        );
        expect(answer(await call(createUser, "POST", "/api/admin/POST/create-user", admin, account(`w-cu-${stamp}@example.test`, [name])))).toBe(
          `400 ${JSON.stringify({ message: notOnTheList(name), ...REFUSED })}`,
        );
      }
      // Three names: refused where ten were taken before.
      expect(answer(await call(signUp, "POST", "/api/auth/signup", null, account(`w-su-${stamp}@example.test`, [SPINE, HAND, FOOT])))).toBe(
        `400 ${JSON.stringify({ message: "Choose at most 2 specialties", code: "TOO_MANY_SPECIALTIES" })}`,
      );
      // The ceiling comes first, as before.
      expect(answer(await call(signUp, "POST", "/api/auth/signup", null, account(`w-su-${stamp}@example.test`, Array.from({ length: 11 }, () => SPINE))))).toBe(
        `400 ${JSON.stringify({ message: CAP })}`,
      );
      expect(await people()).toBe(before);
      expect(await catalogueSize()).toBe(size);

      // Offered names, in another spelling: made, and stored as the catalogue spells them.
      const made = await call(signUp, "POST", "/api/auth/signup", null, account(`w-su-${stamp}@example.test`, [" spine", HAND.toUpperCase()]));
      expect(made.status).toBe(201);
      expect(await heldBy("person", made.body.userId)).toEqual({ list: [SPINE, HAND], rows: [SPINE, HAND] });
      const invited = await call(createUser, "POST", "/api/admin/POST/create-user", admin, account(`w-cu-${stamp}@example.test`, [FOOT]));
      expect(invited.status).toBe(201);
      expect(await heldBy("person", invited.body.userId)).toEqual({ list: [FOOT], rows: [FOOT] });
      // Without a list: no list, as before.
      const none = await call(signUp, "POST", "/api/auth/signup", null, { ...account(`w-su2-${stamp}@example.test`, []), accountType: TRIAGE });
      expect(none.status).toBe(201);
      expect(await heldBy("person", none.body.userId)).toEqual({ list: null, rows: [] });
    });

    test("an invited account's confirmation", async () => {
      const { POST } = await import("@/app/api/admin-signup/confirm-account/route");
      const invited = await person([SPINE]);
      const token = `writer-invitation-${Date.now()}`;
      await q(
        `update users set is_admin_created = true, account_confirmed = false,
                confirmation_token = $2, confirmation_token_expiry = now() + interval '1 hour' where id = $1`,
        [invited, token],
      );
      const send = (doctorSpecialty: unknown) =>
        call(POST, "POST", "/api/admin-signup/confirm-account", null, { token, password: "made-up-password-1", userData: { doctorSpecialty } });
      expect(answer(await send([SPINE, NEVER_SEEN]))).toBe(`400 ${JSON.stringify({ error: notOnTheList(NEVER_SEEN), ...REFUSED })}`);
      expect(await q("select account_confirmed, password is null as no_password from users where id = $1", [invited])).toEqual([
        { account_confirmed: false, no_password: true },
      ]);
      expect((await send([SPINE, "hand & upper extremity"])).status).toBe(200);
      expect(await heldBy("person", invited)).toEqual({ list: [SPINE, HAND], rows: [SPINE, HAND] });
      expect(await q("select account_confirmed from users where id = $1", [invited])).toEqual([{ account_confirmed: true }]);
    });

    test("an admin's change, a change request and its approval; nobody is locked out by a name they held", async () => {
      const { PATCH } = await import("@/app/api/user/[id]/route");
      const { POST: ask } = await import("@/app/api/profile-update-requests/route");
      const { PATCH: review } = await import("@/app/api/admin/profile-update-requests/[requestId]/route");
      const admin = await tokenFor(await person(null, { type: TRIAGE, admin: true }));
      const id = await person([SPINE]);
      const own = await tokenFor(id);
      for (const name of [NEVER_SEEN, NOT_IN_USE, RETIRED]) {
        expect(answer(await call(PATCH, "PATCH", `/api/user/${id}`, admin, { doctorSpecialty: [SPINE, name] }))).toBe(
          `400 ${JSON.stringify({ error: notOnTheList(name) })}`,
        );
        expect(answer(await call(ask, "POST", "/api/profile-update-requests", own, { fieldName: "doctorSpecialty", requestedValue: [name] }))).toBe(
          `400 ${JSON.stringify({ error: notOnTheList(name) })}`,
        );
      }
      expect(answer(await call(PATCH, "PATCH", `/api/user/${id}`, admin, { doctorSpecialty: [SPINE, HAND, FOOT] }))).toBe(
        `400 ${JSON.stringify({ error: "Choose at most 2 specialties" })}`,
      );
      expect(answer(await call(PATCH, "PATCH", `/api/user/${id}`, admin, { doctorSpecialty: 5 }))).toBe(
        `400 ${JSON.stringify({ error: "Specialties must be a list" })}`,
      );
      expect(await heldBy("person", id)).toEqual({ list: [SPINE], rows: [SPINE] });

      // A request from before the rule that asks for a name the catalogue lacks: not applied.
      const [old] = await q<{ id: string }>(
        `insert into user_profile_update_requests (user_id, field_name, current_value, requested_value, status, user_email, user_name)
         values ($1, 'doctorSpecialty', $2, $3, 'pending', 'writer@example.test', 'Made-up Writer') returning id`,
        [id, JSON.stringify([SPINE]), JSON.stringify([SPINE, NEVER_SEEN])],
      );
      expect(answer(await call(review, "PATCH", `/api/admin/profile-update-requests/${old.id}`, admin, { action: "approve" }, { requestId: old.id }))).toBe(
        `422 ${JSON.stringify({ error: `This request can't be applied: ${notOnTheList(NEVER_SEEN)}. Decline it instead.` })}`,
      );
      expect(await q("select status from user_profile_update_requests where id = $1", [old.id])).toEqual([{ status: "pending" }]);
      expect((await call(review, "PATCH", `/api/admin/profile-update-requests/${old.id}`, admin, { action: "deny" }, { requestId: old.id })).status).toBe(200);

      // Asked in another spelling, stored and approved as the catalogue spells it.
      const asked = await call(ask, "POST", "/api/profile-update-requests", own, { fieldName: "doctorSpecialty", requestedValue: ["SPINE", " foot & ankle "] });
      expect(asked.status).toBe(201);
      expect(asked.body.request.requestedValue).toEqual([SPINE, FOOT]);
      const requestId = asked.body.request.id as string;
      expect((await call(review, "PATCH", `/api/admin/profile-update-requests/${requestId}`, admin, { action: "approve" }, { requestId })).status).toBe(200);
      expect(await heldBy("person", id)).toEqual({ list: [SPINE, FOOT], rows: [SPINE, FOOT] });

      // Someone who holds a made-up and a retired name: saved with another field changed
      // (the form sends the whole list back), then one name taken off by an admin, the
      // other by the person.
      const holder = await person([MADE_UP, RETIRED]);
      const saved = await call(PATCH, "PATCH", `/api/user/${holder}`, admin, { firstName: "Renamed", doctorSpecialty: [MADE_UP, RETIRED] });
      expect(`${saved.status} ${saved.body.firstName} ${JSON.stringify(saved.body.doctorSpecialty)}`).toBe(`200 Renamed ${JSON.stringify([MADE_UP, RETIRED])}`);
      expect((await call(PATCH, "PATCH", `/api/user/${holder}`, admin, { doctorSpecialty: [RETIRED, SPINE] })).status).toBe(200);
      expect(await heldBy("person", holder)).toEqual({ list: [RETIRED, SPINE], rows: [RETIRED, SPINE] });
      expect((await call(PATCH, "PATCH", `/api/user/${holder}`, await tokenFor(holder), { removeSpecialty: RETIRED })).status).toBe(200);
      expect(await heldBy("person", holder)).toEqual({ list: [SPINE], rows: [SPINE] });
    });

    test("a patient: the form, the list, triage and a published draft; nobody is locked out", async () => {
      const { POST } = await import("@/app/api/patient/route");
      const { PATCH } = await import("@/app/api/patient/[id]/route");
      const { PATCH: triageForm } = await import("@/app/api/patient/[id]/triage/route");
      const { POST: publish } = await import("@/app/api/patient/drafts/publish/route");
      const triageId = await person(null, { type: TRIAGE });
      const triage = await tokenFor(triageId);
      const id = await patient([SPINE]);
      const patients = async () => (await q<{ n: number }>("select count(*)::int as n from patients"))[0].n;
      const before = await patients();
      const size = await catalogueSize();
      for (const name of [NEVER_SEEN, NOT_IN_USE, RETIRED, MADE_UP]) {
        const sentence = notOnTheList(name);
        expect(answer(await call(POST, "POST", "/api/patient", triage, { firstName: "Made-up", lastName: "Writer", specialties: [SPINE, name] }))).toBe(
          `400 ${JSON.stringify({ message: sentence, ...REFUSED })}`,
        );
        expect(answer(await call(POST, "POST", "/api/patient", triage, { firstName: "Made-up", lastName: "Writer", specialty: name }))).toBe(
          `400 ${JSON.stringify({ message: sentence, ...REFUSED })}`,
        );
        expect(answer(await call(PATCH, "PATCH", `/api/patient/${id}`, triage, { specialties: [name], priority: "Urgent" }, { id }))).toBe(
          `400 ${JSON.stringify({ error: sentence, ...REFUSED })}`,
        );
        expect(answer(await call(triageForm, "PATCH", `/api/patient/${id}/triage`, triage, { specialty: name, hospital: "Made-up" }))).toBe(
          `400 ${JSON.stringify({ message: sentence, ...REFUSED })}`,
        );
      }
      // Not a list: answered, where the server failed before.
      for (const sent of ["Spine", 5, `["Spine"]`]) {
        expect(answer(await call(PATCH, "PATCH", `/api/patient/${id}`, triage, { specialties: sent }, { id }))).toBe(
          `400 ${JSON.stringify({ error: CAP, code: "SPECIALTY_LIST_REFUSED" })}`,
        );
      }
      // Nothing of a refused request was written: not the list, not the other fields.
      expect(await q("select specialties, priority, hospital from patients where id = $1", [id])).toEqual([
        { specialties: [SPINE], priority: "Not Selected", hospital: null },
      ]);
      expect(await patients()).toBe(before);
      expect(await catalogueSize()).toBe(size);

      // A draft holds unchecked names until it is published.
      const [draft] = await q<{ id: string }>(
        "insert into patient_drafts (first_name, last_name, gender, specialties, created_by_id) values ('Made-up', 'Writer draft', 'Female', $1, $2) returning id",
        [[SPINE, NEVER_SEEN], triageId],
      );
      expect(answer(await call(publish, "POST", "/api/patient/drafts/publish", triage, { draftId: draft.id }))).toBe(
        `400 ${JSON.stringify({ error: notOnTheList(NEVER_SEEN), ...REFUSED })}`,
      );
      expect(await q("select count(*)::int as n from patient_drafts where id = $1", [draft.id])).toEqual([{ n: 1 }]);
      const published = await call(publish, "POST", "/api/patient/drafts/publish", triage, { draftId: draft.id, specialties: [" SPINE ", FOOT] });
      expect(published.status).toBe(201);
      expect(published.body.data.specialties).toEqual([SPINE, FOOT]);
      expect(await heldBy("patient", draft.id)).toEqual({ list: [SPINE, FOOT], rows: [SPINE, FOOT] });

      // A patient who holds a made-up, a retired and a not-in-use name: saved with another
      // field changed, then names taken off, through every route that edits a patient.
      const holder = await patient([LONG_MADE_UP, RETIRED, NOT_IN_USE]);
      const kept = await call(PATCH, "PATCH", `/api/patient/${holder}`, triage, { specialties: [LONG_MADE_UP, RETIRED, NOT_IN_USE], priority: "Urgent" }, { id: holder });
      expect(`${kept.status} ${kept.body.patient?.priority}`).toBe("200 Urgent");
      expect(kept.body.patient.specialties).toEqual([LONG_MADE_UP, RETIRED, NOT_IN_USE]);
      const added = await call(triageForm, "PATCH", `/api/patient/${holder}/triage`, triage, { specialties: [RETIRED, NOT_IN_USE, "spine"] });
      expect(added.status).toBe(200);
      expect(added.body.patient.specialties).toEqual([RETIRED, NOT_IN_USE, SPINE]);
      // The same patient sent again as a whole (a phone's retry of its create): the create
      // writes nothing, and the phone then sends the same fields to the edit route.
      const whole = { id: holder, firstName: "Made-up", lastName: "Writer kept", specialties: [NOT_IN_USE, SPINE] };
      const again = await call(POST, "POST", "/api/patient", triage, whole);
      expect(again.status).toBe(409);
      expect(await heldBy("patient", holder)).toEqual({ list: [RETIRED, NOT_IN_USE, SPINE], rows: [RETIRED, NOT_IN_USE, SPINE] });
      expect((await call(PATCH, "PATCH", `/api/patient/${holder}`, triage, whole, { id: holder })).status).toBe(200);
      expect(await heldBy("patient", holder)).toEqual({ list: [NOT_IN_USE, SPINE], rows: [NOT_IN_USE, SPINE] });
      expect((await call(PATCH, "PATCH", `/api/patient/${holder}`, triage, { specialties: [] }, { id: holder })).status).toBe(200);
      expect(await heldBy("patient", holder)).toEqual({ list: [], rows: [] });
      expect((await call(PATCH, "PATCH", `/api/patient/${holder}`, triage, { specialties: null }, { id: holder })).status).toBe(200);
      expect(await heldBy("patient", holder)).toEqual({ list: null, rows: [] });
      expect(await outOfStep()).toBe(0);
    });

    test("a route whose transaction fails after the list was written leaves the list as it was", async () => {
      const { PATCH } = await import("@/app/api/patient/[id]/route");
      const { PATCH: triageForm } = await import("@/app/api/patient/[id]/triage/route");
      const { PATCH: editPerson } = await import("@/app/api/user/[id]/route");
      const triage = await tokenFor(await person(null, { type: TRIAGE }));
      const admin = await tokenFor(await person(null, { type: TRIAGE, admin: true }));
      const clinician = await person([HAND]);
      const pid = await patient([SPINE]);
      // The list is written first, then the row's other fields: a value the database refuses
      // for one of them fails the request, and the list with it. (Not a status outside the
      // list: the route refuses that itself, with a 400, before it writes anything.)
      const failed = await call(PATCH, "PATCH", `/api/patient/${pid}`, triage, { specialties: [HAND], hospital: "x".repeat(5000) }, { id: pid });
      expect(failed.status).toBe(500);
      const failedTriage = await call(triageForm, "PATCH", `/api/patient/${pid}/triage`, triage, { specialty: HAND, hospital: "x".repeat(5000) });
      expect(failedTriage.status).toBe(500);
      expect(await heldBy("patient", pid)).toEqual({ list: [SPINE], rows: [SPINE] });
      expect(await chartsOf(clinician, pid)).toEqual([]);
      const failedPerson = await call(editPerson, "PATCH", `/api/user/${clinician}`, admin, { doctorSpecialty: [SPINE], firstName: "x".repeat(5000) });
      expect(failedPerson.status).toBe(500);
      expect(await heldBy("person", clinician)).toEqual({ list: [HAND], rows: [HAND] });
      expect(await chartsOf(clinician, pid)).toEqual([]);
      expect(await outOfStep()).toBe(0);
    });

    test("the phone's upload path: what released builds send still passes, and a refusal is a sentence", async () => {
      const { POST } = await import("@/app/api/patient/route");
      const { PATCH } = await import("@/app/api/patient/[id]/route");
      const triage = await tokenFor(await person(null, { type: TRIAGE }));
      const clinician = await person([SPINE]);
      await q("update specialties set retired_at = null where name = $1", [RETIRED]);
      try {
        // A patient made on a phone, with the phone's own id; then one change per compiled name.
        const id = crypto.randomUUID();
        const made = await call(POST, "POST", "/api/patient", triage, { id, firstName: "Made-up", lastName: "Writer phone", specialties: [DoctorSpecialties[0]] });
        expect(`${made.status} ${made.body.patient?.id}`).toBe(`201 ${id}`);
        for (const name of DoctorSpecialties) {
          const sent = await call(PATCH, "PATCH", `/api/patient/${id}`, triage, { specialties: [name] }, { id });
          expect(`${name}: ${sent.status} ${JSON.stringify(sent.body.patient?.specialties)}`).toBe(`${name}: 200 ${JSON.stringify([name])}`);
        }
        expect((await call(PATCH, "PATCH", `/api/patient/${id}`, triage, { specialties: [...DoctorSpecialties] }, { id })).status).toBe(200);
        expect(await stored("patient", id)).toEqual([...DoctorSpecialties]);
        // Builds from before the upload fix sent a new patient's list as JSON text.
        const old = await call(POST, "POST", "/api/patient", triage, { firstName: "Made-up", lastName: "Writer old phone", specialties: JSON.stringify([SPINE, HAND]) });
        expect(`${old.status} ${JSON.stringify(old.body.patient?.specialties)}`).toBe(`201 ${JSON.stringify([SPINE, HAND])}`);
        // A clinician's phone sends the list back unchanged with another column: let through.
        const same = await call(PATCH, "PATCH", `/api/patient/${id}`, await tokenFor(clinician), { specialties: [...DoctorSpecialties], priority: "Urgent" }, { id });
        expect(same.status).toBe(200);
        // A refusal carries the sentence where the phone looks for it (`error`, else `message`),
        // short enough for its sync sheet to show whole.
        const refused = await call(PATCH, "PATCH", `/api/patient/${id}`, triage, { specialties: [NEVER_SEEN] }, { id });
        expect(refused.status).toBe(400);
        expect(refused.body.error).toBe(notOnTheList(NEVER_SEEN));
        expect((refused.body.error as string).length).toBeLessThan(160);
      } finally {
        await q("update specialties set retired_at = now() where name = $1", [RETIRED]);
      }
    });
  });
});
