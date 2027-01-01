// The specialty reader (lib/specialties/read.ts) against a real Postgres, and the routes and
// session reads that go through it (docs/features/specialties-and-demo-entry, phase G5).
//
//   * the module: names from the rows in the list's order; null and empty; the spelling it
//     decided on; a retired specialty; "holds"; that the rows decide, not the list; a read
//     after a write in the same transaction; whole rows keep their fields and order;
//   * routes that write a list and answer in the same request, with the real handlers
//     (PATCH /api/patient/[id], PATCH /api/patient/[id]/triage, POST /api/patient,
//     PATCH /api/user/[id]) and a real session check (Bearer tokens);
//   * the session: what lib/dal.ts and the web session (lib/webSessions.ts, lib/auth.ts) hold
//     for a person whose specialties are not among the eight compiled into the app.
//
// Runs only when SPECIALTY_READ_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It makes its own
// people and patients (made-up, e-mail addresses at example.test), replaces modules for its
// whole process and ends the app's connection pool: a throwaway copy only, and one of its own.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

const url = process.env.SPECIALTY_READ_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("the specialty reader, on a scratch database", () => {
  let pool: Pool;
  type Db = (typeof import("@/db"))["db"];
  let db: Db;
  let schema: typeof import("@/db/schema");
  let read: typeof import("./read");
  let orm: typeof import("drizzle-orm");
  let realAuth: typeof import("@/lib/auth");
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));

  /** The catalogue's names that are offered (not retired), in its order. */
  let offered: string[] = [];
  /** Those of them compiled into the app: the eight of orthopedics. */
  let eight: string[] = [];
  const MADE_UP = "Made-up reader specialty";
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  let serial = 0;
  /** A made-up person, written through the column as every writer does. */
  const person = async (list: string[] | null, options: { type?: string; admin?: boolean } = {}) => {
    serial += 1;
    const [row] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, doctor_specialty)
       values ($1, 'Made-up', $2, $3, true, $4) returning id`,
      [`reader-${serial}-${Date.now()}@example.test`, `Reader ${serial}`, options.type ?? CLINICIAN, list],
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
      [`Reader patient ${serial}`, list],
    );
    return row.id;
  };
  const namesOfPerson = (id: string) => read.specialtyNamesOfPerson(db, id);
  const namesOfPatient = (id: string) => read.specialtyNamesOfPatient(db, id);

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up-secret-for-the-specialty-reader-test-0123456789";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-specialty-reader-test";
    // The session check outside a running Next server: no cookie session, Bearer tokens only.
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    // The real sign-in callbacks, taken before "@/lib/auth" is replaced below: from Bun 1.5 a
    // module mocked in this file stays mocked for a later `?real` import here too.
    realAuth = (await import(`${new URL("../auth.ts", import.meta.url).pathname}?real`)) as typeof import("@/lib/auth");
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 2 });
    ({ db } = await import("@/db"));
    schema = await import("@/db/schema");
    read = await import("./read");
    orm = await import("drizzle-orm");
    offered = (await q<{ name: string }>("select name from specialties where retired_at is null order by sort, name")).map(
      (r) => r.name,
    );
    eight = (
      await q<{ name: string }>(
        `select s.name from specialties s join specialty_fields f on f.id = s.field_id
          where f.key = 'orthopedics' and s.retired_at is null order by s.sort, s.name`,
      )
    ).map((r) => r.name);
    expect(eight.length).toBe(8);
    expect(offered.length).toBeGreaterThanOrEqual(10);
    expect(offered).toContain("Anesthesia");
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

  describe("names come from the rows, in the list's order", () => {
    test("a list written as the catalogue spells it reads back the same, for people and patients, in any order", async () => {
      // Every rotation of the catalogue, and lists of one, two and three names from the middle.
      const lists = [
        ...offered.map((_, at) => [...offered.slice(at), ...offered.slice(0, at)]),
        ...offered.map((name) => [name]),
        ...offered.map((name, at) => [offered[(at + 3) % offered.length], name]),
        [...offered].reverse(),
      ];
      for (const list of lists) {
        expect(await namesOfPerson(await person(list))).toEqual(list);
        expect(await namesOfPatient(await patient(list))).toEqual(list);
      }
    });

    test("no list reads as null and an empty list as empty, as the columns answered", async () => {
      expect(await namesOfPerson(await person(null))).toBeNull();
      expect(await namesOfPerson(await person([]))).toEqual([]);
      expect(await namesOfPatient(await patient(null))).toBeNull();
      expect(await namesOfPatient(await patient([]))).toEqual([]);
      // Somebody who is not there.
      expect(await namesOfPerson("00000000-0000-4000-8000-000000000000")).toBeNull();
      expect(await namesOfPatient("00000000-0000-4000-8000-000000000000")).toBeNull();
    });

    test("the spelling decided on: the catalogue's name for another case, outer spaces, a name twice and a blank", async () => {
      const [first, second, third] = offered;
      const awkward = [` ${second.toUpperCase()}\t`, "", first, first.toLowerCase(), "  ", third, second];
      expect(await namesOfPerson(await person(awkward))).toEqual([second, first, third]);
      expect(await namesOfPatient(await patient(awkward))).toEqual([second, first, third]);
    });

    test("a made-up name reads as its first holder wrote it, for every later holder too", async () => {
      const firstHolder = await person([`${MADE_UP} A`, offered[0]]);
      const later = await patient([offered[1], `  ${MADE_UP.toUpperCase()} a `]);
      expect(await namesOfPerson(firstHolder)).toEqual([`${MADE_UP} A`, offered[0]]);
      expect(await namesOfPatient(later)).toEqual([offered[1], `${MADE_UP} A`]);
    });

    test("a retired specialty is still read for those who hold it", async () => {
      const name = `${MADE_UP} retired`;
      const holder = await person([offered[2], name]);
      const held = await patient([name]);
      // A made-up name is retired from its first day.
      const [row] = await q<{ retired: boolean }>("select retired_at is not null as retired from specialties where name = $1", [name]);
      expect(row.retired).toBe(true);
      expect(await namesOfPerson(holder)).toEqual([offered[2], name]);
      expect(await namesOfPatient(held)).toEqual([name]);
      // And a specialty of the catalogue that is retired later.
      const other = await person([offered[4]]);
      await q("update specialties set retired_at = now() where name = $1", [offered[4]]);
      try {
        expect(await namesOfPerson(other)).toEqual([offered[4]]);
        const found = await db.select({ id: schema.users.id }).from(schema.users).where(read.personHoldsSpecialty(offered[4]));
        expect(found.map((r) => r.id)).toContain(other);
      } finally {
        await q("update specialties set retired_at = null where name = $1", [offered[4]]);
      }
    });

    test("the rows decide, not the list: a row taken away or added by hand changes the answer", async () => {
      const id = await person([offered[0], offered[1], offered[2]]);
      await q(
        "delete from user_specialties where user_id = $1 and specialty_id = (select id from specialties where name = $2)",
        [id, offered[1]],
      );
      expect(await namesOfPerson(id)).toEqual([offered[0], offered[2]]);
      await q(
        "insert into user_specialties (user_id, specialty_id, position) select $1, id, 7 from specialties where name = $2",
        [id, offered[5]],
      );
      expect(await namesOfPerson(id)).toEqual([offered[0], offered[2], offered[5]]);
      // The list itself was never written.
      const [row] = await q<{ doctor_specialty: string[] }>("select doctor_specialty from users where id = $1", [id]);
      expect(row.doctor_specialty).toEqual([offered[0], offered[1], offered[2]]);
      await q("select specialties_rebuild_holdings()");
      expect(await namesOfPerson(id)).toEqual([offered[0], offered[1], offered[2]]);
    });
  });

  describe("holds this specialty", () => {
    test("the catalogue's name exactly; another case, outer spaces, a blank and an unknown name find nobody", async () => {
      const name = `${MADE_UP} held`;
      const holder = await person([offered[3], name]);
      const other = await person([offered[6]]);
      const held = await patient([name, offered[3]]);
      const people = async (asked: string) =>
        (await db.select({ id: schema.users.id }).from(schema.users).where(read.personHoldsSpecialty(asked))).map((r) => r.id);
      const patientsHolding = async (asked: string) =>
        (await db.select({ id: schema.patients.id }).from(schema.patients).where(read.patientHoldsSpecialty(asked))).map(
          (r) => r.id,
        );
      expect(await people(name)).toEqual([holder]);
      expect(await patientsHolding(name)).toEqual([held]);
      expect(await people(offered[3])).toContain(holder);
      expect(await people(offered[3])).not.toContain(other);
      expect(await patientsHolding(offered[3])).toContain(held);
      for (const asked of [name.toLowerCase(), ` ${name} `, "", "No such specialty", "%", "' or true --"]) {
        expect(`${JSON.stringify(asked)}: ${(await people(asked)).length}`).toBe(`${JSON.stringify(asked)}: 0`);
        expect(`${JSON.stringify(asked)}: ${(await patientsHolding(asked)).length}`).toBe(`${JSON.stringify(asked)}: 0`);
      }
    });

    test("has a list: an empty list counts, no list does not", async () => {
      const withNone = await person([]);
      const withoutList = await person(null);
      const found = (
        await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(orm.and(orm.inArray(schema.users.id, [withNone, withoutList]), read.personHasSpecialtyList()))
      ).map((r) => r.id);
      expect(found).toEqual([withNone]);
    });
  });

  describe("a read after a write", () => {
    test("in the same transaction: the new names, and the old ones again when it is rolled back", async () => {
      const id = await patient([offered[0]]);
      const who = await person([offered[1]]);
      class Undo extends Error {}
      await db
        .transaction(async (tx) => {
          await tx.update(schema.patients).set({ specialties: [offered[2], offered[0]] }).where(orm.eq(schema.patients.id, id));
          await tx.update(schema.users).set({ doctorSpecialty: [] }).where(orm.eq(schema.users.id, who));
          expect(await read.specialtyNamesOfPatient(tx, id)).toEqual([offered[2], offered[0]]);
          expect(await read.specialtyNamesOfPerson(tx, who)).toEqual([]);
          const holding = await tx.select({ id: schema.patients.id }).from(schema.patients).where(read.patientHoldsSpecialty(offered[2]));
          expect(holding.map((r) => r.id)).toContain(id);
          // Another connection still sees what is committed.
          expect(await namesOfPatient(id)).toEqual([offered[0]]);
          throw new Undo();
        })
        .catch((error) => {
          if (!(error instanceof Undo)) throw error;
        });
      expect(await namesOfPatient(id)).toEqual([offered[0]]);
      expect(await namesOfPerson(who)).toEqual([offered[1]]);
    });

    test("a row the writing statement hands back still holds the list as written; read after the statement, the rows", async () => {
      const id = await patient([offered[0]]);
      const [handedBack] = await db
        .update(schema.patients)
        .set({ specialties: [` ${offered[3].toLowerCase()} `, offered[0]] })
        .where(orm.eq(schema.patients.id, id))
        .returning();
      expect(handedBack.specialties).toEqual([` ${offered[3].toLowerCase()} `, offered[0]]);
      const row = await read.patientRowWithSpecialties(db, handedBack);
      expect(row.specialties).toEqual([offered[3], offered[0]]);
      expect(Object.keys(row)).toEqual(Object.keys(handedBack));
      expect({ ...row, specialties: null }).toEqual({ ...handedBack, specialties: null });
    });
  });

  describe("whole rows keep their fields and their order", () => {
    test("select(personRowColumns()) and select(patientRowColumns()) against select()", async () => {
      const who = await person([offered[1], offered[0]]);
      const whom = await patient([offered[2]]);
      const [plainPerson] = await db.select().from(schema.users).where(orm.eq(schema.users.id, who));
      const [readPerson] = await db.select(read.personRowColumns()).from(schema.users).where(orm.eq(schema.users.id, who));
      expect(Object.keys(readPerson)).toEqual(Object.keys(plainPerson));
      expect(JSON.stringify(readPerson)).toBe(JSON.stringify(plainPerson));
      const [plainPatient] = await db.select().from(schema.patients).where(orm.eq(schema.patients.id, whom));
      const [readPatient] = await db.select(read.patientRowColumns()).from(schema.patients).where(orm.eq(schema.patients.id, whom));
      expect(Object.keys(readPatient)).toEqual(Object.keys(plainPatient));
      expect(JSON.stringify(readPatient)).toBe(JSON.stringify(plainPatient));
    });

    test("a relational query with `extras: personSpecialtiesExtra()`: whole rows, a column list, a nested person", async () => {
      const who = await person([` ${offered[1].toUpperCase()}`, offered[0]], { admin: true });
      const plain = await db.query.users.findFirst({ where: orm.eq(schema.users.id, who), with: { admin: true } });
      const whole = await db.query.users.findFirst({
        where: orm.eq(schema.users.id, who),
        with: { admin: true },
        extras: read.personSpecialtiesExtra(),
      });
      expect(Object.keys(whole!)).toEqual(Object.keys(plain!));
      expect(plain!.doctorSpecialty).toEqual([` ${offered[1].toUpperCase()}`, offered[0]]);
      expect(whole!.doctorSpecialty).toEqual([offered[1], offered[0]]);
      expect({ ...whole, doctorSpecialty: null }).toEqual({ ...plain, doctorSpecialty: null });
      const some = await db.query.users.findFirst({
        where: orm.eq(schema.users.id, who),
        columns: { id: true, accountType: true },
        extras: read.personSpecialtiesExtra(),
      });
      expect(some).toEqual({ id: who, accountType: CLINICIAN, doctorSpecialty: [offered[1], offered[0]] } as typeof some);
      // Nested, where the query builder names the table itself: the fields are handed over.
      const [admin] = await db.query.admins.findMany({
        where: orm.eq(schema.admins.userId, who),
        columns: { userId: true },
        with: {
          user: {
            columns: { id: true },
            extras: (fields) => ({ doctorSpecialty: read.personSpecialtyNames(fields).as("specialty_names") }),
          },
        },
      });
      expect(admin.user).toEqual({ id: who, doctorSpecialty: [offered[1], offered[0]] } as typeof admin.user);
    });

    test("under an alias, and many rows in one statement", async () => {
      const { alias } = await import("drizzle-orm/pg-core");
      const ids = [await person([offered[0]]), await person([offered[2], offered[1]]), await person(null)];
      const holder = alias(schema.users, "holder");
      const rows = await db
        .select({ id: holder.id, names: read.personSpecialtyNames("holder") })
        .from(holder)
        .where(orm.inArray(holder.id, ids));
      const byId = new Map(rows.map((r) => [r.id, r.names]));
      expect(ids.map((id) => byId.get(id))).toEqual([[offered[0]], [offered[2], offered[1]], null]);
    });
  });

  test("the module only reads", () => {
    const source = readFileSync(join(import.meta.dir, "read.ts"), "utf8");
    for (const write of [".insert(", ".update(", ".delete(", ".execute(", ".transaction(", "INSERT ", "UPDATE ", "DELETE "]) {
      expect(`${write}: ${source.includes(write)}`).toBe(`${write}: false`);
    }
  });

  describe("routes that write a list and answer in the same request", () => {
    let tokenFor: (id: string) => Promise<string>;
    let call: (
      handler: (request: never, context: never) => Promise<Response>,
      method: string,
      path: string,
      token: string,
      body?: unknown,
      params?: Record<string, string>,
    ) => Promise<{ status: number; body: Record<string, unknown> }>;

    beforeAll(async () => {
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
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
          }) as never,
          { params: Promise.resolve(params ?? {}) } as never,
        );
        return { status: response.status, body: (await response.json()) as Record<string, unknown> };
      };
    });

    test("PATCH /api/patient/[id], its triage form, and POST /api/patient: the answer holds the new names", async () => {
      const triage = await tokenFor(await person(null, { type: TRIAGE }));
      const id = await patient([eight[0]]);
      const patientRoute = await import("@/app/api/patient/[id]/route");
      const triageRoute = await import("@/app/api/patient/[id]/triage/route");
      const listRoute = await import("@/app/api/patient/route");

      // (The names a patient may be given are the ones in use: lib/specialties/assign.ts.)
      // Written in another spelling: the answer is read from the rows, so the catalogue's name.
      const edited = await call(patientRoute.PATCH as never, "PATCH", `/api/patient/${id}`, triage, { specialties: [` ${eight[2].toLowerCase()} `, eight[1]] }, { id });
      expect(edited.status).toBe(200);
      expect((edited.body.patient as { specialties: string[] }).specialties).toEqual([eight[2], eight[1]]);
      const seen = await call(patientRoute.GET as never, "GET", `/api/patient/${id}`, triage, undefined, { id });
      expect((seen.body.patient as { specialties: string[] }).specialties).toEqual([eight[2], eight[1]]);

      const triaged = await call(triageRoute.PATCH as never, "PATCH", `/api/patient/${id}/triage`, triage, { specialty: eight[4] }, { id });
      expect(triaged.status).toBe(200);
      expect((triaged.body.patient as { specialties: string[] }).specialties).toEqual([eight[4]]);
      expect(await namesOfPatient(id)).toEqual([eight[4]]);

      const made = await call(listRoute.POST as never, "POST", "/api/patient", triage, {
        firstName: "Made-up",
        lastName: `Reader created ${Date.now()}`,
        specialties: [eight[5], eight[3].toUpperCase(), eight[5]],
      });
      expect(made.status).toBe(201);
      const created = made.body.patient as { id: string; specialties: string[] };
      expect(created.specialties).toEqual([eight[5], eight[3]]);
      expect(await namesOfPatient(created.id)).toEqual([eight[5], eight[3]]);
    });

    test("PATCH /api/user/[id] by an admin: the answer, the profile and that person's next request hold the new names", async () => {
      const admin = await tokenFor(await person([eight[0]], { admin: true }));
      const id = await person([eight[1]]);
      const userRoute = await import("@/app/api/user/[id]/route");
      const changed = await call(userRoute.PATCH as never, "PATCH", `/api/user/${id}`, admin, { doctorSpecialty: [eight[5], eight[2]] });
      // (The names a person may be given are still the eight: the writers' rule, not this phase's.)
      expect(`${changed.status} ${JSON.stringify(changed.body.error ?? null)}`).toBe("200 null");
      expect(changed.body.doctorSpecialty).toEqual([eight[5], eight[2]]);
      const profile = await call(userRoute.GET as never, "GET", `/api/user/${id}`, admin);
      expect(profile.body.doctorSpecialty).toEqual([eight[5], eight[2]]);
      // What was stored before is what the profile log says changed.
      const [log] = await q<{ changes: Array<{ field: string; oldValue: unknown; newValue: unknown }> }>(
        "select changes from user_profile_logs where user_id = $1 order by created_at desc limit 1",
        [id],
      );
      expect(log.changes.find((c) => c.field === "doctorSpecialty")).toMatchObject({
        oldValue: [eight[1]],
        newValue: [eight[5], eight[2]],
      });
      const { verifySessionFromRequest } = await import("@/lib/dal");
      const { NextRequest } = await import("next/server");
      const session = await verifySessionFromRequest(
        new NextRequest("http://localhost/api/anything", { headers: { authorization: `Bearer ${await tokenFor(id)}` } }),
      );
      expect(session?.doctorSpecialty).toEqual([eight[5], eight[2]]);
    });
  });

  describe("the session of a person whose specialties are not among the eight compiled into the app", () => {
    test("every request's session (lib/dal.ts) holds them, in order; no list is still `undefined`", async () => {
      const { verifySessionFromRequest } = await import("@/lib/dal");
      const { signSessionToken } = await import("@/lib/sessionToken");
      const { startedSessionId } = await import("@/lib/testing/sessionTokens");
      const { NextRequest } = await import("next/server");
      const sessionOf = async (id: string) => {
        const [row] = await q<{ email: string; token_version: number }>("select email, token_version from users where id = $1", [id]);
        return verifySessionFromRequest(
          new NextRequest("http://localhost/api/anything", {
            headers: { authorization: `Bearer ${signSessionToken({ id, email: row.email, sessionId: await startedSessionId(id) }, row.token_version ?? 0)}` },
          }),
        );
      };
      const name = `${MADE_UP} session`;
      // Read from the rows: a list in another spelling comes out as the catalogue's names.
      expect((await sessionOf(await person([" MENTAL HEALTH ", name, offered[0]])))?.doctorSpecialty).toEqual(["Mental health", name, offered[0]]);
      expect((await sessionOf(await person([])))?.doctorSpecialty).toEqual([]);
      const without = await sessionOf(await person(null, { type: TRIAGE }));
      expect(without).not.toBeNull();
      expect(without?.doctorSpecialty).toBeUndefined();
    });

    test("the web session keeps them: at sign-in and on every later read of the cookie", async () => {
      const name = `${MADE_UP} web`;
      const id = await person(["anesthesia ", eight[0], name]);
      const { currentWebSessionRights } = await import("@/lib/webSessions");
      expect((await currentWebSessionRights({ id, wv: 0 }))?.doctorSpecialty).toEqual(["Anesthesia", eight[0], name]);

      // The real sign-in callbacks (other test files replace "@/lib/auth" for the whole run).
      const { authOptions } = realAuth;
      // Every cookie names an open staff session (lib/sessions/).
      const { startedSessionId } = await import("@/lib/testing/sessionTokens");
      // A later read of the cookie: the rights are read again from the database.
      const later = (await authOptions.callbacks!.jwt!({
        token: { id, email: "x@example.test", wv: 0, doctorSpecialty: [], sid: await startedSessionId(id, "web") },
      } as never)) as { doctorSpecialty?: string[] };
      expect(later.doctorSpecialty).toEqual(["Anesthesia", eight[0], name]);
      // What a browser's useSession() then gets.
      const session = (await authOptions.callbacks!.session!({
        session: { user: {}, expires: "" },
        token: later,
      } as never)) as { user: { doctorSpecialty?: string[] } };
      expect(session.user.doctorSpecialty).toEqual(["Anesthesia", eight[0], name]);
      // A person holding only the eight: as before.
      const ofTheEight = await person([eight[1], eight[0]]);
      const same = (await authOptions.callbacks!.jwt!({
        token: { id: ofTheEight, email: "y@example.test", wv: 0, sid: await startedSessionId(ofTheEight, "web") },
      } as never)) as { doctorSpecialty?: string[] };
      expect(same.doctorSpecialty).toEqual([eight[1], eight[0]]);
    });
  });
});
