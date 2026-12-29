// Who may write a person's or a patient's specialties, route by route
// (docs/features/specialties-and-demo-entry, phase G5, the writers). A row of
// user_specialties or patient_specialties is chart access, so the right to write a list is
// the right to give access. lib/specialties/assign.ts does not decide that right: each route
// does, where it did before the writes moved. This file holds, for every route that writes a
// list, that a caller without the right gets the same status and the same body as before,
// and that nothing was written.
//
// The file was written, and passed, before any writer moved: its expectations are the
// answers of the release before. Every refused request also names a specialty the catalogue
// lacks, so the test fails if a route starts looking at names before it looks at rights.
//
// Runs only when SPECIALTY_RIGHTS_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It makes its own
// people and patients (made-up, e-mail addresses at example.test), replaces modules for its
// whole process and ends the app's connection pool: a throwaway copy only, and one of its own.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

const url = process.env.SPECIALTY_RIGHTS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("who may write specialties, on a scratch database", () => {
  let pool: Pool;
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const NOT_A_SPECIALTY = "Made-up rights specialty";
  const SPINE = "Spine";
  const HAND = "Hand & Upper Extremity";
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  let serial = 0;
  const person = async (list: string[] | null, options: { type?: string; admin?: boolean } = {}) => {
    serial += 1;
    const [row] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, doctor_specialty)
       values ($1, 'Made-up', $2, $3, true, $4) returning id`,
      [`rights-${serial}-${Date.now()}@example.test`, `Rights ${serial}`, options.type ?? CLINICIAN, list],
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
      [`Rights patient ${serial}`, list],
    );
    return row.id;
  };
  /** Everything a refused request must leave alone: both lists and both tables of rows. */
  const everythingHeld = async () =>
    JSON.stringify(
      await q(
        `select (select coalesce(json_agg(json_build_array(id, doctor_specialty) order by id), '[]') from users) as people,
                (select coalesce(json_agg(json_build_array(id, specialties) order by id), '[]') from patients) as patients,
                (select coalesce(json_agg(json_build_array(user_id, specialty_id, position) order by user_id, specialty_id), '[]') from user_specialties) as person_rows,
                (select coalesce(json_agg(json_build_array(patient_id, specialty_id, position) order by patient_id, specialty_id), '[]') from patient_specialties) as patient_rows,
                (select count(*) from specialties) as catalogue,
                (select count(*) from user_profile_update_requests) as requests`,
      ),
    );

  let tokenFor: (id: string) => Promise<string>;
  let call: (
    handler: (request: never, context: never) => Promise<Response>,
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
    params?: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>;
  /** The request is refused with exactly this, and nothing anyone holds has changed. */
  const refused = async (
    answer: Promise<{ status: number; body: Record<string, unknown> }>,
    before: string,
    status: number,
    body: Record<string, unknown>,
  ) => {
    const got = await answer;
    expect(`${got.status} ${JSON.stringify(got.body)}`).toBe(`${status} ${JSON.stringify(body)}`);
    expect(await everythingHeld()).toBe(before);
  };

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up-secret-for-the-specialty-rights-test-0123456789";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-specialty-rights-test";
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

  describe("a person's specialties", () => {
    test("POST /api/admin/POST/create-user: admins only", async () => {
      const { POST } = await import("@/app/api/admin/POST/create-user/route");
      const clinician = await tokenFor(await person([SPINE]));
      const triage = await tokenFor(await person(null, { type: TRIAGE }));
      const body = {
        accountType: CLINICIAN,
        email: `rights-new-${Date.now()}@example.test`,
        firstName: "Made-up",
        lastName: "Rights new",
        gender: "Female",
        doctorSpecialty: [SPINE, NOT_A_SPECIALTY],
      };
      const before = await everythingHeld();
      // The admin rule (lib/org/http.ts): signed out 401, signed in but not an admin 403.
      const signedOut = "Your session has ended. Sign in again.";
      const adminsOnly = "Only an admin can do this.";
      for (const [token, status, text] of [
        [null, 401, signedOut],
        [clinician, 403, adminsOnly],
        [triage, 403, adminsOnly],
      ] as const) {
        await refused(call(POST, "POST", "/api/admin/POST/create-user", token, body), before, status, {
          error: text,
          message: text,
        });
      }
    });

    test("POST /api/admin-signup/confirm-account: only with the account's own unused invitation", async () => {
      const { POST } = await import("@/app/api/admin-signup/confirm-account/route");
      const invited = await person([SPINE]);
      await q(
        `update users set is_admin_created = true, account_confirmed = false,
                confirmation_token = $2, confirmation_token_expiry = now() + interval '1 hour' where id = $1`,
        [invited, `rights-invitation-${Date.now()}`],
      );
      const before = await everythingHeld();
      const body = (token: string) => ({
        token,
        password: "made-up-password-1",
        userData: { doctorSpecialty: [HAND, NOT_A_SPECIALTY] },
      });
      await refused(call(POST, "POST", "/api/admin-signup/confirm-account", null, body("not-the-invitation")), before, 400, {
        error: "Invalid or expired token",
      });
      // An invitation that has run out.
      await q("update users set confirmation_token_expiry = now() - interval '1 minute' where id = $1", [invited]);
      const [{ confirmation_token: token }] = await q<{ confirmation_token: string }>(
        "select confirmation_token from users where id = $1",
        [invited],
      );
      await refused(call(POST, "POST", "/api/admin-signup/confirm-account", null, body(token)), await everythingHeld(), 400, {
        error: "Invalid or expired token",
      });
    });

    test("PATCH /api/user/[id]: an admin anyone's; a person only takes names off their own", async () => {
      const { PATCH } = await import("@/app/api/user/[id]/route");
      const own = await person([SPINE]);
      const other = await person([SPINE, HAND]);
      const triage = await person(null, { type: TRIAGE });
      const before = await everythingHeld();
      await refused(call(PATCH, "PATCH", `/api/user/${other}`, null, { doctorSpecialty: [NOT_A_SPECIALTY] }), before, 401, {
        error: "Unauthorized",
      });
      for (const who of [own, triage]) {
        await refused(
          call(PATCH, "PATCH", `/api/user/${other}`, await tokenFor(who), { doctorSpecialty: [SPINE, NOT_A_SPECIALTY] }),
          before,
          403,
          { error: "Unauthorized access to modify another user's profile" },
        );
        await refused(call(PATCH, "PATCH", `/api/user/${other}`, await tokenFor(who), { removeSpecialty: HAND }), before, 403, {
          error: "Unauthorized access to modify another user's profile",
        });
      }
      // Their own: adding, also a name the catalogue lacks, and swapping need an admin.
      const needsAdmin = {
        error: "Account type and specialties are changed by an admin. Send a change request instead.",
        code: "ADMIN_APPROVAL_REQUIRED",
        fields: ["doctorSpecialty"],
      };
      for (const list of [[SPINE, HAND], [SPINE, NOT_A_SPECIALTY], [HAND], [NOT_A_SPECIALTY]]) {
        await refused(call(PATCH, "PATCH", `/api/user/${own}`, await tokenFor(own), { doctorSpecialty: list }), before, 403, needsAdmin);
      }
      await refused(
        call(PATCH, "PATCH", `/api/user/${triage}`, await tokenFor(triage), { doctorSpecialty: [NOT_A_SPECIALTY] }),
        before,
        403,
        needsAdmin,
      );
    });

    test("POST /api/profile-update-requests: a signed-in person, for themselves", async () => {
      const { POST } = await import("@/app/api/profile-update-requests/route");
      const before = await everythingHeld();
      await refused(
        call(POST, "POST", "/api/profile-update-requests", null, { fieldName: "doctorSpecialty", requestedValue: [NOT_A_SPECIALTY] }),
        before,
        401,
        { error: "Unauthorized" },
      );
    });

    test("PATCH /api/admin/profile-update-requests/[requestId]: admins only", async () => {
      const { PATCH } = await import("@/app/api/admin/profile-update-requests/[requestId]/route");
      const asker = await person([SPINE]);
      const [request] = await q<{ id: string }>(
        `insert into user_profile_update_requests (user_id, field_name, current_value, requested_value, status, user_email, user_name)
         values ($1, 'doctorSpecialty', $2, $3, 'pending', 'asker@example.test', 'Made-up Asker') returning id`,
        [asker, JSON.stringify([SPINE]), JSON.stringify([SPINE, HAND])],
      );
      const triage = await tokenFor(await person(null, { type: TRIAGE }));
      const before = await everythingHeld();
      const [status] = await q("select status from user_profile_update_requests where id = $1", [request.id]);
      for (const [token, code, error] of [
        [null, 401, "Your session has ended. Sign in again."],
        [await tokenFor(asker), 403, "Only an admin can do this."],
        [triage, 403, "Only an admin can do this."],
      ] as const) {
        await refused(
          call(PATCH, "PATCH", `/api/admin/profile-update-requests/${request.id}`, token, { action: "approve" }, { requestId: request.id }),
          before,
          code,
          { error, message: error },
        );
      }
      expect(await q("select status from user_profile_update_requests where id = $1", [request.id])).toEqual([status]);
    });
  });

  describe("a patient's specialties", () => {
    const DENIED = { error: "Only triage, coordinators and admins can change a patient's specialty." };

    test("POST /api/patient and POST /api/patient/drafts/publish: a signed-in account; a draft only by its owner", async () => {
      const { POST } = await import("@/app/api/patient/route");
      const { POST: publish } = await import("@/app/api/patient/drafts/publish/route");
      const owner = await person([SPINE]);
      const [draft] = await q<{ id: string }>(
        "insert into patient_drafts (first_name, last_name, specialties, created_by_id) values ('Made-up', 'Rights draft', $1, $2) returning id",
        [[SPINE], owner],
      );
      const before = await everythingHeld();
      await refused(
        call(POST, "POST", "/api/patient", null, { firstName: "Made-up", lastName: "Rights", specialties: [NOT_A_SPECIALTY] }),
        before,
        401,
        { error: "Unauthorized" },
      );
      await refused(call(publish, "POST", "/api/patient/drafts/publish", null, { draftId: draft.id, specialties: [NOT_A_SPECIALTY] }), before, 401, {
        error: "Unauthorized",
      });
      for (const who of [await person([SPINE]), await person(null, { type: TRIAGE }), await person(null, { type: TRIAGE, admin: true })]) {
        await refused(
          call(publish, "POST", "/api/patient/drafts/publish", await tokenFor(who), { draftId: draft.id, specialties: [NOT_A_SPECIALTY] }),
          await everythingHeld(),
          404,
          { error: "Draft not found or not owned by you" },
        );
      }
      expect(await q("select count(*)::int as n from patient_drafts where id = $1", [draft.id])).toEqual([{ n: 1 }]);
    });

    test("PATCH /api/patient/[id] and its triage form: triage, coordinators and admins; a clinician may not", async () => {
      const { PATCH } = await import("@/app/api/patient/[id]/route");
      const { PATCH: triageForm } = await import("@/app/api/patient/[id]/triage/route");
      const id = await patient([SPINE]);
      // One clinician who may open the chart (the same specialty), one who may not.
      const inside = await tokenFor(await person([SPINE]));
      const outside = await tokenFor(await person([HAND]));
      const before = await everythingHeld();
      for (const body of [{ specialties: [SPINE, NOT_A_SPECIALTY] }, { specialties: [HAND] }, { specialties: [] }, { specialties: [NOT_A_SPECIALTY], priority: "Urgent" }]) {
        await refused(call(PATCH, "PATCH", `/api/patient/${id}`, null, body, { id }), before, 401, { error: "Unauthorized" });
        for (const token of [inside, outside]) {
          await refused(call(PATCH, "PATCH", `/api/patient/${id}`, token, body, { id }), before, 403, DENIED);
        }
      }
      for (const body of [{ specialties: [SPINE, NOT_A_SPECIALTY] }, { specialty: HAND }, { specialty: NOT_A_SPECIALTY }]) {
        await refused(call(triageForm, "PATCH", `/api/patient/${id}/triage`, null, body), before, 401, { error: "Unauthorized" });
        for (const token of [inside, outside]) {
          await refused(call(triageForm, "PATCH", `/api/patient/${id}/triage`, token, body), before, 403, DENIED);
        }
      }
      // A chart field with it, by the clinician who may not open the chart: the chart rule answers first.
      await refused(
        call(PATCH, "PATCH", `/api/patient/${id}`, outside, { specialties: [NOT_A_SPECIALTY], diagnosis: "Made-up" }, { id }),
        before,
        404,
        { error: "Patient Not Found" },
      );
    });

    test("the same list sent back by a clinician is no change, and is let through as before", async () => {
      const { PATCH } = await import("@/app/api/patient/[id]/route");
      const id = await patient([SPINE, HAND]);
      const inside = await tokenFor(await person([SPINE]));
      const before = await everythingHeld();
      const same = await call(PATCH, "PATCH", `/api/patient/${id}`, inside, { specialties: [HAND, SPINE], priority: "Urgent" }, { id });
      expect(same.status).toBe(200);
      expect(await q("select priority from patients where id = $1", [id])).toEqual([{ priority: "Urgent" }]);
      // Who holds what is as it was (the order of a list is not who holds what).
      const held = async () => JSON.stringify(await q("select patient_id, specialty_id from patient_specialties order by 1, 2"));
      expect(JSON.parse(before)[0].person_rows).toEqual(JSON.parse(await everythingHeld())[0].person_rows);
      expect((await held()).length).toBeGreaterThan(2);
      expect((await q<{ n: number }>("select count(*)::int as n from patient_specialties where patient_id = $1", [id]))[0].n).toBe(2);
    });
  });
});
