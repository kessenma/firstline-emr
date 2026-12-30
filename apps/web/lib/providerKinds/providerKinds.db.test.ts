// A person's kind of care provider and stage of training, route by route, against a real
// Postgres (docs/features/clinician-roles; the work order docs/features/specialties-and-demo-entry,
// phase K1).
//
// Who may set them:
//
//   POST  /api/auth/signup                        the person, for the account they make; it
//                                                 waits for an admin, whose approval accepts it
//   POST  /api/admin/POST/create-user             an admin, for the account they make
//   PATCH /api/user/{id}                          an admin, for anyone; nobody else, not even
//                                                 for their own account (403, as for the
//                                                 account type)
//   POST  /api/profile-update-requests            anyone, for their own account: a request
//   PATCH /api/admin/profile-update-requests/{id} an admin approves or declines it
//
// One test per row, then the wrong shapes (each 400 with one sentence and nothing written),
// what an account that holds a kind keeps, and what the builds that exist send. A kind is a
// label: this file never needs it to open anything.
//
// Runs only when PROVIDER_KINDS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It makes its own
// people (made-up, e-mail addresses at example.test) and two made-up kinds, replaces modules
// for its whole process and ends the app's connection pool: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import {
  ADMIN_APPROVAL_REQUIRED,
  CLINICIAN,
  PROVIDER_KIND_MESSAGES as M,
  PROVIDER_KIND_NEEDS_ADMIN,
  PROVIDER_KIND_REFUSED,
  TRIAGE,
} from "@firstline/shared/user";
import { BUILTIN_PROVIDER_KINDS, builtinProviderKindId } from "./builtin";

const url = process.env.PROVIDER_KINDS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

type Answer = { status: number; body: Record<string, unknown> };

describe.skipIf(!url)("kinds of care provider, on a scratch database", () => {
  let pool: Pool;
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET", "NEXTAUTH_URL"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  // Two kinds only this test has: one no longer offered, one for clinician accounts only.
  const RETIRED = "made_up_retired_kind";
  const CLINICIANS_ONLY = "made_up_clinicians_only";

  let serial = 0;
  const stamp = Date.now();
  const mail = (what: string) => `kind-${what}-${(serial += 1)}-${stamp}@example.test`;
  const person = async (options: { type?: string; admin?: boolean; kind?: [string, string]; authorized?: boolean | null } = {}) => {
    const [row] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, doctor_specialty, provider_kind_id, training_stage)
       values ($1, 'Made-up', 'Kind person', $2, $3, '{}', (select id from provider_kinds where key = $4), $5) returning id`,
      [mail("p"), options.type ?? CLINICIAN, options.authorized === undefined ? true : options.authorized, options.kind?.[0] ?? null, options.kind?.[1] ?? null],
    );
    if (options.admin) {
      await q(
        "insert into admins (user_id, first_name, last_name, email) select id, first_name, last_name, email from users where id = $1",
        [row.id],
      );
    }
    return row.id;
  };
  /** What an account holds, as "key stage" ("- -": not stated). */
  const held = async (id: string) => {
    const [row] = await q<{ kind: string | null; other: string | null; stage: string | null }>(
      `select k.key as kind, u.provider_kind_other as other, u.training_stage as stage
         from users u left join provider_kinds k on k.id = u.provider_kind_id where u.id = $1`,
      [id],
    );
    return row ? `${row.kind ?? "-"} ${row.stage ?? "-"}${row.other ? ` (${row.other})` : ""}` : "no such account";
  };
  /** Everything a refused request must leave alone. */
  const everything = async () =>
    JSON.stringify(
      await q(
        `select (select coalesce(json_agg(json_build_array(id, first_name, account_type, provider_kind_id, provider_kind_other, training_stage, updated_at) order by id), '[]') from users) as people,
                (select coalesce(json_agg(json_build_array(id, status, requested_value) order by id), '[]') from user_profile_update_requests) as requests,
                (select count(*) from user_profile_logs) as logs,
                (select coalesce(json_agg(json_build_array(key, name, retired_at) order by key), '[]') from provider_kinds) as kinds`,
      ),
    );
  const logOf = async (userId: string) =>
    q<{ changes: Array<Record<string, unknown>>; is_admin_action: boolean; changed_by: string }>(
      "select changes, is_admin_action, changed_by from user_profile_logs where user_id = $1 order by created_at, id",
      [userId],
    );
  const requestsOf = async (userId: string) =>
    q<{ id: string; field_name: string; status: string; requested_value: unknown; current_value: unknown; closed_match: boolean | null }>(
      `select id, field_name, status, requested_value, current_value, closed_match
         from user_profile_update_requests where user_id = $1 order by created_at, id`,
      [userId],
    );

  let tokenFor: (id: string) => Promise<string>;
  let call: (
    handler: (request: never, context: never) => Promise<Response>,
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
    params?: Record<string, string>,
  ) => Promise<Answer>;
  let signUp: (body: unknown) => Promise<Answer>;
  let createUser: (token: string | null, body: unknown) => Promise<Answer>;
  let getUser: (token: string | null, id: string) => Promise<Answer>;
  let patchUser: (token: string | null, id: string, body: unknown) => Promise<Answer>;
  let ask: (token: string | null, body: unknown) => Promise<Answer>;
  let decide: (token: string | null, requestId: string, body: unknown) => Promise<Answer>;

  const answer = (got: Answer) => `${got.status} ${JSON.stringify(got.body)}`;
  /** Refused with exactly this, and nothing written. */
  const refused = async (got: Promise<Answer>, before: string, status: number, body: Record<string, unknown>) => {
    expect(answer(await got)).toBe(`${status} ${JSON.stringify(body)}`);
    expect(await everything()).toBe(before);
  };
  const newAccount = (over: Record<string, unknown> = {}) => ({
    email: mail("new"),
    password: "made-up-password-1",
    accountType: CLINICIAN,
    firstName: "Made-up",
    lastName: "Kind newcomer",
    gender: "Female",
    doctorSpecialty: ["Spine"],
    ...over,
  });
  const byEmail = async (email: string) => (await q<{ id: string; authorized: boolean | null }>("select id, authorized from users where email = $1", [email]))[0];

  let admin = "";
  let adminToken = "";

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up secret of the kinds test, ".repeat(2);
    process.env.NEXTAUTH_SECRET = "made-up web secret of the kinds test, ".repeat(2);
    process.env.NEXTAUTH_URL = "http://localhost:3547";
    // The session check outside a running Next server: no cookie session, Bearer tokens only.
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 2 });
    await q(
      `insert into provider_kinds (key, name, audience, sort, retired_at) values
         ($1, 'Made-up retired kind', 'both', 900, now()),
         ($2, 'Made-up kind for clinicians', 'clinician', 901, null)`,
      [RETIRED, CLINICIANS_ONLY],
    );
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
      return { status: response.status, body: (await response.json()) as Record<string, unknown> };
    };
    const signUpRoute = await import("@/app/api/auth/signup/route");
    const createRoute = await import("@/app/api/admin/POST/create-user/route");
    const userRoute = await import("@/app/api/user/[id]/route");
    const requestsRoute = await import("@/app/api/profile-update-requests/route");
    const reviewRoute = await import("@/app/api/admin/profile-update-requests/[requestId]/route");
    signUp = (body) => call(signUpRoute.POST as never, "POST", "/api/auth/signup", null, body);
    createUser = (token, body) => call(createRoute.POST as never, "POST", "/api/admin/POST/create-user", token, body);
    getUser = (token, id) => call(userRoute.GET as never, "GET", `/api/user/${id}`, token);
    patchUser = (token, id, body) => call(userRoute.PATCH as never, "PATCH", `/api/user/${id}`, token, body);
    ask = (token, body) => call(requestsRoute.POST as never, "POST", "/api/profile-update-requests", token, body);
    decide = (token, requestId, body) =>
      call(reviewRoute.PATCH as never, "PATCH", `/api/admin/profile-update-requests/${requestId}`, token, body, { requestId });

    admin = await person({ type: TRIAGE, admin: true });
    adminToken = await tokenFor(admin);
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

  describe("the catalogue", () => {
    test("the six built-in kinds, under the ids worked out from their keys", async () => {
      const rows = await q<{ id: string; key: string; name: string; audience: string; field: string | null }>(
        `select k.id, k.key, k.name, k.audience, f.key as field
           from provider_kinds k left join specialty_fields f on f.id = k.field_id
          where k.key not like 'made_up%' order by k.sort`,
      );
      expect(rows).toEqual(
        BUILTIN_PROVIDER_KINDS.map((kind) => ({
          id: builtinProviderKindId(kind.key),
          key: kind.key,
          name: kind.name,
          audience: kind.audience,
          field: kind.field,
        })),
      );
    });

    test("an account that existed before states nothing, and its profile says so", async () => {
      const before = await person();
      expect(await held(before)).toBe("- -");
      const profile = await getUser(await tokenFor(before), before);
      expect(profile.status).toBe(200);
      expect(profile.body).toMatchObject({ id: before, providerKind: null, providerKindOther: null, trainingStage: null });
    });

    test("the database itself refuses a stage or a typed profession without a kind, and an unknown stage", async () => {
      const someone = await person();
      for (const [sql, constraint] of [
        ["update users set training_stage = 'student' where id = $1", "users_training_stage_needs_kind"],
        ["update users set provider_kind_other = 'bone setter' where id = $1", "users_provider_kind_other_needs_kind"],
        [
          "update users set training_stage = 'resident', provider_kind_id = (select id from provider_kinds where key = 'doctor') where id = $1",
          "users_training_stage_known",
        ],
        ["update users set provider_kind_id = gen_random_uuid() where id = $1", "users_provider_kind_id_provider_kinds_id_fk"],
      ] as const) {
        const failure = await pool.query(sql, [someone]).then(
          () => "written",
          (error: { constraint?: string }) => error.constraint,
        );
        expect(`${constraint}: ${failure}`).toBe(`${constraint}: ${constraint}`);
      }
      expect(await held(someone)).toBe("- -");
    });
  });

  describe("who may set a kind and a stage", () => {
    test("POST /api/auth/signup: the person, for the account they make; it waits for an admin", async () => {
      for (const [type, kind, stage] of [
        [CLINICIAN, "doctor", "in_training"],
        // Students can be clinicians (Kyle, Q49).
        [CLINICIAN, "nurse", "student"],
        // Triage accounts state a kind as well (Q45).
        [TRIAGE, "midwife", "qualified"],
      ] as const) {
        const body = newAccount({ accountType: type, providerKind: kind, trainingStage: stage });
        const got = await signUp(body);
        expect(got.status).toBe(201);
        const made = await byEmail(body.email);
        expect(await held(made.id)).toBe(`${kind} ${stage}`);
        // Not approved yet: the admin who approves the account accepts what it states.
        expect(made.authorized).toBeNull();
      }
    });

    test("POST /api/auth/signup without the fields, as every build that exists sends it: made as before, not stated", async () => {
      const body = newAccount();
      const got = await signUp(body);
      expect(got.status).toBe(201);
      const made = await byEmail(body.email);
      expect(await held(made.id)).toBe("- -");
      expect(made.authorized).toBeNull();
    });

    test("POST /api/admin/POST/create-user: an admin, with or without a kind", async () => {
      const withKind = newAccount({ providerKind: "pharmacist", trainingStage: "qualified" });
      expect((await createUser(adminToken, withKind)).status).toBe(201);
      expect(await held((await byEmail(withKind.email)).id)).toBe("pharmacist qualified");
      const without = newAccount();
      expect((await createUser(adminToken, without)).status).toBe(201);
      expect(await held((await byEmail(without.email)).id)).toBe("- -");
    });

    test("POST /api/admin/POST/create-user: anyone else is refused as before, and nobody is made", async () => {
      const clinician = await tokenFor(await person());
      const before = await everything();
      // The admin rule (lib/org/http.ts): signed in but not an admin 403, signed out 401.
      for (const [token, status, text] of [
        [clinician, 403, "Only an admin can do this."],
        [null, 401, "Your session has ended. Sign in again."],
      ] as const) {
        await refused(
          createUser(token, newAccount({ providerKind: "doctor", trainingStage: "qualified" })),
          before,
          status,
          { error: text, message: text },
        );
      }
    });

    test("PATCH /api/user/{id}: an admin sets someone's kind and stage, logged as an admin's change", async () => {
      const someone = await person();
      const got = await patchUser(adminToken, someone, { providerKind: "nurse", trainingStage: "in_training" });
      expect(got.status).toBe(200);
      expect(got.body).toMatchObject({ providerKind: "nurse", providerKindOther: null, trainingStage: "in_training" });
      expect(await held(someone)).toBe("nurse in_training");
      const log = await logOf(someone);
      expect(log.length).toBe(1);
      expect(log[0]).toMatchObject({ is_admin_action: true, changed_by: admin });
      expect(log[0].changes).toEqual([
        { field: "providerKind", oldValue: null, newValue: { kind: "nurse", stage: "in_training" } },
      ]);
      // The profile answers it, to its owner and to an admin.
      for (const token of [adminToken, await tokenFor(someone)]) {
        expect((await getUser(token, someone)).body).toMatchObject({ providerKind: "nurse", trainingStage: "in_training" });
      }
      // The stage alone, later (a resident finishes training): its own log entry.
      expect((await patchUser(adminToken, someone, { trainingStage: "qualified" })).status).toBe(200);
      expect(await held(someone)).toBe("nurse qualified");
      expect((await logOf(someone))[1].changes).toEqual([{ field: "trainingStage", oldValue: "in_training", newValue: "qualified" }]);
      // And back to nothing stated.
      expect((await patchUser(adminToken, someone, { providerKind: null })).status).toBe(200);
      expect(await held(someone)).toBe("- -");
    });

    test("PATCH /api/user/{id}: an admin sets their own, logged as an admin's change", async () => {
      const other = await person({ admin: true });
      const got = await patchUser(await tokenFor(other), other, { providerKind: "doctor", trainingStage: "qualified" });
      expect(got.status).toBe(200);
      expect(await held(other)).toBe("doctor qualified");
      expect((await logOf(other))[0]).toMatchObject({ is_admin_action: true, changed_by: other });
    });

    test("PATCH /api/user/{id}: nobody else sets their own, and nothing in the same save is written", async () => {
      for (const type of [CLINICIAN, TRIAGE]) {
        const someone = await person({ type });
        const token = await tokenFor(someone);
        const before = await everything();
        for (const [body, fields] of [
          [{ providerKind: "doctor", trainingStage: "qualified" }, ["providerKind", "trainingStage"]],
          [{ firstName: "Changed", providerKind: "nurse", trainingStage: "student" }, ["providerKind", "trainingStage"]],
          [{ trainingStage: "student" }, ["trainingStage"]],
          [{ providerKindOther: "bone setter" }, ["providerKind"]],
          // Rights come before the look at what was sent: junk gets the same answer.
          [{ providerKind: "not_a_kind_at_all", trainingStage: 7 }, ["providerKind", "trainingStage"]],
        ] as const) {
          await refused(patchUser(token, someone, body), before, 403, {
            error: PROVIDER_KIND_NEEDS_ADMIN,
            code: ADMIN_APPROVAL_REQUIRED,
            fields,
          });
        }
      }
    });

    test("PATCH /api/user/{id}: nor do they take their own kind away", async () => {
      const someone = await person({ kind: ["nurse", "qualified"] });
      const before = await everything();
      await refused(patchUser(await tokenFor(someone), someone, { providerKind: null }), before, 403, {
        error: PROVIDER_KIND_NEEDS_ADMIN,
        code: ADMIN_APPROVAL_REQUIRED,
        fields: ["providerKind"],
      });
    });

    test("PATCH /api/user/{id}: someone else's account, or no session, is refused as before", async () => {
      const someone = await person();
      const other = await tokenFor(await person());
      const before = await everything();
      const body = { providerKind: "doctor", trainingStage: "qualified" };
      await refused(patchUser(other, someone, body), before, 403, { error: "Unauthorized access to modify another user's profile" });
      await refused(patchUser(null, someone, body), before, 401, { error: "Unauthorized" });
    });

    test("POST /api/profile-update-requests: anyone asks for their own; the account changes only when an admin approves", async () => {
      const someone = await person({ type: TRIAGE });
      const token = await tokenFor(someone);
      const first = await ask(token, { fieldName: "providerKind", requestedValue: { kind: "nurse", stage: "student" } });
      expect(first.status).toBe(201);
      expect(first.body).toMatchObject({ replaced: false });
      expect(await held(someone)).toBe("- -");
      // A second request for the field replaces the open one.
      const second = await ask(token, { fieldName: "providerKind", requestedValue: { kind: "nurse", stage: "in_training" } });
      expect(second.status).toBe(200);
      expect(second.body).toMatchObject({ replaced: true });
      const [open] = await requestsOf(someone);
      expect(open).toMatchObject({
        field_name: "providerKind",
        status: "pending",
        current_value: null,
        requested_value: { kind: "nurse", stage: "in_training" },
      });
      expect((await requestsOf(someone)).length).toBe(1);
      expect(await held(someone)).toBe("- -");

      // Nobody but an admin decides it: the person themself is refused (403), no session is
      // asked to sign in (401), with nothing changed (admin API fixes D6).
      const before = await everything();
      await refused(decide(token, open.id, { action: "approve" }), before, 403, {
        error: "Only an admin can do this.",
        message: "Only an admin can do this.",
      });
      await refused(decide(null, open.id, { action: "approve" }), before, 401, {
        error: "Your session has ended. Sign in again.",
        message: "Your session has ended. Sign in again.",
      });

      const approved = await decide(adminToken, open.id, { action: "approve", reviewNotes: "Welcome" });
      expect(answer(approved)).toBe(`200 ${JSON.stringify({ message: "Request approved", status: "approved" })}`);
      expect(await held(someone)).toBe("nurse in_training");
      expect((await requestsOf(someone))[0].status).toBe("approved");
      const log = await logOf(someone);
      expect(log.length).toBe(1);
      expect(log[0]).toMatchObject({ is_admin_action: true, changed_by: admin });
      expect(log[0].changes).toEqual([
        {
          field: "providerKind",
          oldValue: null,
          newValue: { kind: "nurse", stage: "in_training" },
          requestId: open.id,
          decision: "approved",
          reviewNotes: "Welcome",
        },
      ]);
      // The notices read as words, not as the stored shape.
      const notices = await q<{ message: string; subject: string }>(
        "select message, subject from notifications where message like '%Kind of care provider%' or subject like '%Kind of care provider%' order by created_at",
      );
      expect(notices.map((n) => n.subject)).toContain("Profile Update Request - Kind of care provider");
      expect(notices.some((n) => n.message.endsWith("has requested to update their Kind of care provider to: Nurse, in training"))).toBe(true);
      expect(notices.some((n) => n.message.includes('to update your Kind of care provider to "Nurse, in training" has been approved'))).toBe(true);
      expect(notices.some((n) => /\{|\[object/.test(n.message))).toBe(false);
      // What is held already is nothing to ask for.
      const same = await ask(token, { fieldName: "providerKind", requestedValue: { kind: "nurse", stage: "in_training" } });
      expect(answer(same)).toBe(`400 ${JSON.stringify({ error: "That is already on your profile: nothing to request." })}`);
    });

    test("POST /api/profile-update-requests: the stage alone; a decline leaves the account as it was", async () => {
      const someone = await person({ kind: ["doctor", "in_training"] });
      const token = await tokenFor(someone);
      expect((await ask(token, { fieldName: "trainingStage", requestedValue: "qualified" })).status).toBe(201);
      const [open] = await requestsOf(someone);
      expect(open).toMatchObject({ field_name: "trainingStage", current_value: "in_training", requested_value: "qualified" });
      const declined = await decide(adminToken, open.id, { action: "deny" });
      expect(answer(declined)).toBe(`200 ${JSON.stringify({ message: "Request declined", status: "denied" })}`);
      expect(await held(someone)).toBe("doctor in_training");
      expect((await logOf(someone))[0].changes).toEqual([
        {
          field: "trainingStage",
          oldValue: "in_training",
          newValue: "in_training",
          requestId: open.id,
          decision: "denied",
          requestedValue: "qualified",
        },
      ]);
      // Asked again and approved.
      expect((await ask(token, { fieldName: "trainingStage", requestedValue: "qualified" })).status).toBe(201);
      const again = (await requestsOf(someone))[1];
      expect((await decide(adminToken, again.id, { action: "approve" })).status).toBe(200);
      expect(await held(someone)).toBe("doctor qualified");
    });

    test("POST /api/profile-update-requests: no session is refused as before", async () => {
      const before = await everything();
      await refused(ask(null, { fieldName: "providerKind", requestedValue: { kind: "doctor", stage: "qualified" } }), before, 401, {
        error: "Unauthorized",
      });
    });

    test("an admin's direct change closes the person's open requests for the kind and the stage", async () => {
      const someone = await person({ kind: ["nurse", "in_training"] });
      const token = await tokenFor(someone);
      expect((await ask(token, { fieldName: "providerKind", requestedValue: { kind: "midwife", stage: "qualified" } })).status).toBe(201);
      expect((await ask(token, { fieldName: "trainingStage", requestedValue: "qualified" })).status).toBe(201);
      // A new kind: both close; the kind's request got what it asked, the stage's too.
      expect((await patchUser(adminToken, someone, { providerKind: "midwife", trainingStage: "qualified" })).status).toBe(200);
      expect((await requestsOf(someone)).map((r) => `${r.field_name} ${r.status} ${r.closed_match}`)).toEqual([
        "providerKind closed true",
        "trainingStage closed true",
      ]);
      const [entry] = await logOf(someone);
      expect(entry.changes.map((c) => `${c.field} ${c.decision ?? "changed"}`)).toEqual([
        "providerKind changed",
        "providerKind superseded",
        "trainingStage superseded",
      ]);
      // Another value than asked: closed, and marked as not what was asked.
      expect((await ask(token, { fieldName: "trainingStage", requestedValue: "student" })).status).toBe(201);
      expect((await patchUser(adminToken, someone, { trainingStage: "in_training" })).status).toBe(200);
      expect((await requestsOf(someone)).map((r) => `${r.field_name} ${r.status} ${r.closed_match}`)[2]).toBe("trainingStage closed false");
      expect(await held(someone)).toBe("midwife in_training");
    });
  });

  describe("wrong shapes: 400, one sentence, nothing written", () => {
    // What was sent as a kind and a stage, and the sentence it gets, for a clinician account.
    const SHAPES: Array<[sent: Record<string, unknown>, sentence: string]> = [
      [{ providerKind: "surgeon_general", trainingStage: "qualified" }, M.unknown("surgeon_general")],
      // A key, not a name: keys are lower case.
      [{ providerKind: "Nurse", trainingStage: "qualified" }, M.unknown("Nurse")],
      [{ providerKind: RETIRED, trainingStage: "qualified" }, M.notOffered("Made-up retired kind")],
      // Its field, Anesthesia, is not in use on this server.
      [{ providerKind: "nurse_anesthetist", trainingStage: "qualified" }, M.notOffered("Nurse anesthetist")],
      [{ trainingStage: "student" }, M.stageNeedsKind],
      [{ providerKind: "doctor" }, M.kindNeedsStage],
      [{ providerKind: "doctor", trainingStage: null }, M.kindNeedsStage],
      [{ providerKind: "doctor", trainingStage: "resident" }, M.notAStage],
      [{ providerKind: "doctor", trainingStage: 2 }, M.notAStage],
      [{ providerKind: "doctor", trainingStage: ["student"] }, M.notAStage],
      [{ providerKind: 7, trainingStage: "qualified" }, M.notAKind],
      [{ providerKind: ["doctor"], trainingStage: "qualified" }, M.notAKind],
      [{ providerKind: { key: "doctor" }, trainingStage: "qualified" }, M.notAKind],
      [{ providerKind: "d".repeat(65), trainingStage: "qualified" }, M.notAKind],
      [{ providerKind: "doctor", trainingStage: "qualified", providerKindOther: "bone setter" }, M.otherNeedsOtherKind],
      // The kind "other" is not a row yet, so no account can hold a typed profession.
      [{ providerKind: "other", trainingStage: "qualified", providerKindOther: "bone setter" }, M.unknown("other")],
    ];
    const refusal = (sentence: string, key: "error" | "message") => ({ [key]: sentence, code: PROVIDER_KIND_REFUSED });

    test("sign-up and an admin's create-user make nobody", async () => {
      const before = await everything();
      for (const [sent, sentence] of SHAPES) {
        await refused(signUp(newAccount(sent)), before, 400, refusal(sentence, "message"));
        await refused(createUser(adminToken, newAccount(sent)), before, 400, refusal(sentence, "message"));
      }
    });

    test("an admin's edit of a person writes nothing, not the other fields of the save either", async () => {
      const someone = await person();
      const before = await everything();
      for (const [sent, sentence] of SHAPES) {
        await refused(patchUser(adminToken, someone, { firstName: "Changed", ...sent }), before, 400, refusal(sentence, "error"));
      }
    });

    test("a kind offered to clinician accounts only is not given to a triage account, by any route", async () => {
      const sent = { providerKind: CLINICIANS_ONLY, trainingStage: "qualified" };
      const sentence = M.notForAccount("Made-up kind for clinicians", TRIAGE);
      expect(sentence).toBe('"Made-up kind for clinicians" is not offered to Triage accounts');
      const triage = await person({ type: TRIAGE });
      const before = await everything();
      await refused(signUp(newAccount({ accountType: TRIAGE, ...sent })), before, 400, refusal(sentence, "message"));
      await refused(patchUser(adminToken, triage, sent), before, 400, refusal(sentence, "error"));
      await refused(
        ask(await tokenFor(triage), { fieldName: "providerKind", requestedValue: { kind: CLINICIANS_ONLY, stage: "qualified" } }),
        before,
        400,
        refusal(sentence, "error"),
      );
      // A clinician account gets it; and it goes with the type the same save gives the account.
      const clinician = await person();
      expect((await patchUser(adminToken, clinician, sent)).status).toBe(200);
      expect(await held(clinician)).toBe(`${CLINICIANS_ONLY} qualified`);
      const becoming = await person({ type: TRIAGE });
      expect((await patchUser(adminToken, becoming, { accountType: CLINICIAN, doctorSpecialty: ["Spine"], ...sent })).status).toBe(200);
      expect(await held(becoming)).toBe(`${CLINICIANS_ONLY} qualified`);
    });

    test("a request: the same sentences, and a value that is no request at all", async () => {
      const someone = await person();
      const token = await tokenFor(someone);
      const before = await everything();
      const asKind = (requestedValue: unknown) => ask(token, { fieldName: "providerKind", requestedValue });
      for (const [requestedValue, sentence] of [
        [{ kind: "surgeon_general", stage: "qualified" }, M.unknown("surgeon_general")],
        [{ kind: RETIRED, stage: "qualified" }, M.notOffered("Made-up retired kind")],
        [{ kind: "nurse_anesthetist", stage: "qualified" }, M.notOffered("Nurse anesthetist")],
        [{ kind: "doctor" }, M.kindNeedsStage],
        [{ kind: "doctor", stage: "resident" }, M.notAStage],
        [{ kind: "doctor", stage: "qualified", other: "bone setter" }, M.otherNeedsOtherKind],
        ["doctor", M.notARequest],
        [["doctor", "qualified"], M.notARequest],
        [{ stage: "qualified" }, M.notARequest],
        [{ kind: 7, stage: "qualified" }, M.notARequest],
        [7, M.notARequest],
      ] as const) {
        await refused(asKind(requestedValue), before, 400, refusal(sentence, "error"));
      }
      const asStage = (requestedValue: unknown) => ask(token, { fieldName: "trainingStage", requestedValue });
      // This person states no kind: a stage has nothing to belong to.
      await refused(asStage("student"), before, 400, refusal(M.stageNeedsKind, "error"));
      for (const junk of ["resident", 7, ["student"], { stage: "student" }]) {
        await refused(asStage(junk), before, 400, refusal(M.notAStage, "error"));
      }
      // A field that is not one of the four keeps the sentence it had.
      await refused(ask(token, { fieldName: "providerKindOther", requestedValue: "bone setter" }), before, 400, {
        error: "Invalid field name. Only doctorSpecialty and accountType require admin approval.",
      });
    });
  });

  describe("a kind someone holds", () => {
    test("stays through a save of the whole profile, also when it is no longer offered; an admin can take it away", async () => {
      const someone = await person({ kind: [RETIRED, "student"] });
      const whole = { firstName: "Renamed", providerKind: RETIRED, trainingStage: "student", providerKindOther: null };
      // Their own save that sends back what they hold is no change of a kind: not refused.
      expect((await patchUser(await tokenFor(someone), someone, whole)).status).toBe(200);
      expect((await patchUser(adminToken, someone, whole)).status).toBe(200);
      expect(await held(someone)).toBe(`${RETIRED} student`);
      // Its stage can still change: sent alone, or with the kind as a form sends it.
      expect((await patchUser(adminToken, someone, { trainingStage: "in_training" })).status).toBe(200);
      expect(await held(someone)).toBe(`${RETIRED} in_training`);
      expect((await patchUser(adminToken, someone, { providerKind: RETIRED, trainingStage: "qualified" })).status).toBe(200);
      expect(await held(someone)).toBe(`${RETIRED} qualified`);
      expect((await patchUser(adminToken, someone, { providerKind: null, trainingStage: null })).status).toBe(200);
      expect(await held(someone)).toBe("- -");
      // Once gone it is not given again.
      const before = await everything();
      await refused(patchUser(adminToken, someone, { providerKind: RETIRED, trainingStage: "student" }), before, 400, {
        error: M.notOffered("Made-up retired kind"),
        code: PROVIDER_KIND_REFUSED,
      });
    });

    test("a kind of a field is offered while the organization uses the field; a request for it waits when it does not", async () => {
      const someone = await person();
      const token = await tokenFor(someone);
      const use = (on: boolean) => q("update specialty_fields set in_use = $1 where key = 'anesthesia'", [on]);
      await use(true);
      try {
        expect((await ask(token, { fieldName: "providerKind", requestedValue: { kind: "nurse_anesthetist", stage: "qualified" } })).status).toBe(201);
        const [open] = await requestsOf(someone);
        await use(false);
        // No longer offered when the admin comes to it: not applied, left open to decline.
        const before = await everything();
        await refused(decide(adminToken, open.id, { action: "approve" }), before, 422, {
          error: `This request can't be applied: ${M.notOffered("Nurse anesthetist")}. Decline it instead.`,
          code: PROVIDER_KIND_REFUSED,
        });
        expect((await decide(adminToken, open.id, { action: "deny" })).status).toBe(200);
        expect(await held(someone)).toBe("- -");
        await use(true);
        expect((await patchUser(adminToken, someone, { providerKind: "nurse_anesthetist", trainingStage: "qualified" })).status).toBe(200);
      } finally {
        await use(false);
      }
      // Switched off again: the holder keeps it.
      expect(await held(someone)).toBe("nurse_anesthetist qualified");
      expect((await patchUser(adminToken, someone, { firstName: "Still", providerKind: "nurse_anesthetist", trainingStage: "qualified" })).status).toBe(200);
      expect(await held(someone)).toBe("nurse_anesthetist qualified");
    });

    test("changing the account type keeps the kind", async () => {
      const someone = await person({ kind: ["nurse", "qualified"] });
      expect((await patchUser(adminToken, someone, { accountType: TRIAGE })).status).toBe(200);
      expect(await held(someone)).toBe("nurse qualified");
    });
  });

  describe("the builds that exist", () => {
    test("a profile save as the web and the phone send it changes no kind and is not refused", async () => {
      const someone = await person({ kind: ["doctor", "in_training"] });
      const got = await patchUser(await tokenFor(someone), someone, {
        firstName: "Made-up",
        lastName: "Saved again",
        gender: "Female",
        countries: ["Jordan"],
        languages: ["English"],
        accountType: CLINICIAN,
        doctorSpecialty: [],
      });
      expect(got.status).toBe(200);
      expect(got.body).toMatchObject({ lastName: "Saved again", providerKind: "doctor", trainingStage: "in_training" });
      expect(await held(someone)).toBe("doctor in_training");
      const log = await logOf(someone);
      expect(log.flatMap((entry) => entry.changes.map((c) => c.field))).toEqual(["lastName", "gender", "countries", "languages"]);
    });

    test("a medication order and a prescription are written as before, with no kind on them", async () => {
      const medRoute = await import("@/app/api/patient/[id]/medications/med-order/route");
      const rxRoute = await import("@/app/api/patient/[id]/medications/rx-order/route");
      // A clinician with admin rights holds every chart, and states a kind: it is not copied yet.
      const prescriber = await person({ admin: true, kind: ["doctor", "qualified"] });
      const token = await tokenFor(prescriber);
      const [patient] = await q<{ id: string }>("select id from patients where demo_space is null order by id limit 1");
      const med = await call(medRoute.POST as never, "POST", `/api/patient/${patient.id}/medications/med-order`, token, {
        doctorSpecialty: "Spine",
        patientName: "Made-up patient",
        patientPhone: "+10000000000",
        patientCity: "Amman",
        patientCountry: "Jordan",
        medications: [{ diagnosis: "Made-up", medication: "Paracetamol", dosage: "500 mg", frequency: "daily", quantity: "10" }],
      }, { id: patient.id });
      expect(`${med.status}`).toMatch(/^20[01]$/);
      const rx = await call(rxRoute.POST as never, "POST", `/api/patient/${patient.id}/medications/rx-order`, token, {
        doctorSpecialty: "Spine",
        city: "Amman",
        // A day ahead: a date already over is refused (PR-Q3).
        validTill: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
        prescriptions: [{ diagnosis: "Made-up", medication: "Paracetamol", dosage: "500 mg", frequency: "daily" }],
      }, { id: patient.id });
      expect(`${rx.status}`).toMatch(/^20[01]$/);
      const written = await q<{ t: string; n: number; with_kind: number }>(
        `select 'med' as t, count(*)::int as n, count(prescriber_kind)::int as with_kind from med_orders where dr_id::text = $1
         union all select 'rx', count(*)::int, count(prescriber_kind)::int from rx_orders where dr_id::text = $1 order by 1`,
        [prescriber],
      );
      expect(written).toEqual([
        { t: "med", n: 1, with_kind: 0 },
        { t: "rx", n: 1, with_kind: 0 },
      ]);
      // No order anywhere carries one: nothing writes the column yet.
      expect((await q("select 1 from rx_orders where prescriber_kind is not null union all select 1 from med_orders where prescriber_kind is not null")).length).toBe(0);
    });
  });
});
