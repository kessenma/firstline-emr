// Seeded staff stay as seeded on a demo, against a real Postgres and the real routes
// (docs/features/specialties-and-demo-entry, D17): a visitor, with or without admin rights,
// changes their own account's type and specialties and nobody else's; a seeded colleague's
// request can be declined, not approved.
//
// Since visitors work on their own copy of the patients (docs/features/demo-per-visitor.md, step
// B) the seeded staff are still reachable: a visitor with admin rights lists them and can name
// them by id, so the rule is still needed. They are in no space and hold the charts they held.
//
// Routes: PATCH /api/user/[id], PATCH /api/admin/profile-update-requests/[requestId],
// POST /api/profile-update-requests. Real session checks (Bearer tokens).
//
// Runs only when DEMO_SEEDED_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts` (so it carries the
// demo marker). IT RESETS THE WHOLE DATABASE it is pointed at: a throwaway copy only, and one
// of its own (it replaces modules for its whole process and ends the app's connection pool).
// It sets DEMO_MODE and a made-up token secret for this process only.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { ADMIN_APPROVAL_REQUIRED } from "@firstline/shared/user";
import type { DemoChoice } from "./entryChoice";
import { seedId } from "./seed";
import { CLINICIAN, isClinician } from "@firstline/shared/user";

const url = process.env.DEMO_SEEDED_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const DEMO_403 = { demo: true, code: "demo_blocked" };

describe.skipIf(!url)("seeded staff stay as seeded, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("./session");
  const saved = { mode: process.env.DEMO_MODE, jwt: process.env.JWT_SECRET, nextAuth: process.env.NEXTAUTH_SECRET };

  const SEEDED = ["amira", "omar", "sara", "youssef", "lina", "james", "huda", "karim"].map((who) => seedId("users", who));
  const sara = seedId("users", "sara");
  const huda = seedId("users", "huda");
  const sarasRequest = seedId("user_profile_update_requests", "sara:doctorSpecialty");

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  /** What must not change for a seeded account: the row's type, specialties and rights. */
  const seededStaff = () =>
    q(
      `select u.id, u.account_type, u.doctor_specialty, u.email, u.authorized, u.token_version, u.demo_space,
              (select count(*)::int from admins a where a.user_id = u.id) as admin_rows,
              (select coalesce(string_agg(pa.patient_id || ' ' || pa.reason, ',' order by pa.patient_id), '')
                 from patient_access pa where pa.user_id = u.id) as charts_held
         from users u where u.demo_visitor_id is null order by u.id`,
    );
  const account = async (id: string) =>
    (await q<{ account_type: string; doctor_specialty: string[] }>(
      "select account_type, doctor_specialty from users where id = $1",
      [id],
    ))[0];

  const spaceOf = async (id: string) =>
    (await q<{ demo_space: string | null }>("select demo_space from users where id = $1", [id]))[0]?.demo_space ?? null;

  const kind = (role: "triage" | "doctor", adminRights: boolean, specialty: string | null = null): DemoChoice => ({
    resume: false,
    role,
    adminRights,
    accountType: role === "triage" ? "Triage" : CLINICIAN,
    specialty,
  });
  let nextAddress = 0;
  const enter = async (wanted: DemoChoice, key: string | null) => {
    const entry = await session.enterDemo(wanted, `198.51.100.${(nextAddress += 1)}`, key);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };

  let bearer: (userId: string) => Promise<string>;
  let patchUser: (id: string, body: unknown, as: string) => Promise<Response>;
  let review: (requestId: string, body: unknown, as: string) => Promise<Response>;
  let createRequest: (body: unknown, as: string) => Promise<Response>;

  // One visitor with three accounts, and another visitor.
  let admin = ""; // triage with admin rights
  let clinician = ""; // clinician without admin rights
  let clinicianAdmin = ""; // another visitor: clinician with admin rights
  let before: unknown[];

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    process.env.JWT_SECRET = "made-up-secret-for-the-seeded-staff-test-0123";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-seeded-test";
    // The session check outside a running Next server: no cookie session, Bearer tokens only.
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("./session");
    const reset = await import("./reset");
    expect((await q("select count(*)::int as n from demo_state"))[0].n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    await pool.query(
      "update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1",
    );
    expect((await reset.resetDemo()).outcome).toBe("reset");

    const first = await enter(kind("triage", true), null);
    admin = first.user.id;
    clinician = (await enter(kind("doctor", false, "Spine"), first.visitor)).user.id;
    clinicianAdmin = (await enter(kind("doctor", true, "Orthopedic Trauma"), null)).user.id;

    const { NextRequest } = await import("next/server");
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    bearer = async (userId) => {
      const [row] = await q<{ email: string; token_version: number }>(
        "select email, token_version from users where id = $1",
        [userId],
      );
      return signSessionToken({ id: userId, email: row.email, sessionId: await startedSessionId(userId) }, row.token_version);
    };
    const headers = async (as: string) => ({
      "content-type": "application/json",
      authorization: `Bearer ${await bearer(as)}`,
    });
    const userRoute = await import("@/app/api/user/[id]/route");
    const reviewRoute = await import("@/app/api/admin/profile-update-requests/[requestId]/route");
    const requestsRoute = await import("@/app/api/profile-update-requests/route");
    patchUser = async (id, body, as) =>
      userRoute.PATCH(
        new NextRequest(`http://localhost/api/user/${id}`, {
          method: "PATCH",
          headers: await headers(as),
          body: JSON.stringify(body),
        }),
      );
    review = async (requestId, body, as) =>
      reviewRoute.PATCH(
        new NextRequest(`http://localhost/api/admin/profile-update-requests/${requestId}`, {
          method: "PATCH",
          headers: await headers(as),
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ requestId }) },
      );
    createRequest = async (body, as) =>
      requestsRoute.POST(
        new NextRequest("http://localhost/api/profile-update-requests", {
          method: "POST",
          headers: await headers(as),
          body: JSON.stringify(body),
        }),
      );
    before = await seededStaff();
    expect(before.length).toBeGreaterThanOrEqual(SEEDED.length);
    // Seeded staff are the clinic every visitor sees beside their own patients: in no space.
    for (const row of before as Array<{ demo_space: string | null }>) expect(row.demo_space).toBeNull();
  });

  afterAll(async () => {
    for (const [name, value] of [
      ["DEMO_MODE", saved.mode],
      ["JWT_SECRET", saved.jwt],
      ["NEXTAUTH_SECRET", saved.nextAuth],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  describe("PATCH /api/user/[id]", () => {
    test("a visitor with admin rights can't change a seeded colleague's type or specialties", async () => {
      for (const as of [admin, clinicianAdmin]) {
        for (const id of SEEDED) {
          const seeded = await account(id);
          const other = isClinician(seeded.account_type) ? "Triage" : CLINICIAN;
          for (const body of [
            { accountType: other },
            { doctorSpecialty: ["Spine", "Orthopedic Oncology"] },
            { accountType: other, doctorSpecialty: ["Spine"] },
            { firstName: "Changed", accountType: other },
          ]) {
            const res = await patchUser(id, body, as);
            expect(`${id} ${JSON.stringify(body)}: ${res.status}`).toBe(`${id} ${JSON.stringify(body)}: 403`);
            expect(await res.json()).toMatchObject(DEMO_403);
          }
          if (seeded.doctor_specialty.length > 0) {
            const res = await patchUser(id, { removeSpecialty: seeded.doctor_specialty[0] }, as);
            expect(res.status).toBe(403);
            expect(await res.json()).toMatchObject(DEMO_403);
          }
        }
      }
      // Refused whole: the name sent along was not saved either.
      expect((await q("select 1 from users where first_name = 'Changed'")).length).toBe(0);
      expect(await seededStaff()).toEqual(before);
    });

    test("a visitor without admin rights is told what anyone without them is told", async () => {
      const res = await patchUser(sara, { accountType: "Triage" }, clinician);
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBeUndefined();
      const own = await patchUser(clinician, { accountType: "Triage" }, clinician);
      expect(own.status).toBe(403);
      expect((await own.json()).code).toBe(ADMIN_APPROVAL_REQUIRED);
      expect(await seededStaff()).toEqual(before);
    });

    test("a save that repeats a seeded colleague's stored type and specialties is not refused", async () => {
      const seeded = await account(huda);
      const res = await patchUser(
        huda,
        { accountType: seeded.account_type, doctorSpecialty: seeded.doctor_specialty },
        admin,
      );
      expect(res.status).toBe(200);
      expect(await seededStaff()).toEqual(before);
    });

    test("a visitor with admin rights changes their own account, and only that one", async () => {
      const res = await patchUser(clinicianAdmin, { doctorSpecialty: ["Orthopedic Trauma", "Spine"] }, clinicianAdmin);
      expect(res.status).toBe(200);
      expect((await account(clinicianAdmin)).doctor_specialty).toEqual(["Orthopedic Trauma", "Spine"]);
      const spaceBefore = await spaceOf(admin);
      expect(spaceBefore).toBeTruthy();
      const type = await patchUser(admin, { accountType: CLINICIAN, doctorSpecialty: ["Foot & Ankle"] }, admin);
      expect(type.status).toBe(200);
      expect(await account(admin)).toEqual({ account_type: CLINICIAN, doctor_specialty: ["Foot & Ankle"] });
      // The change keeps the account in the visitor's own copy of the patients: the same space,
      // shared with their other account, and no chart held outside it.
      expect(await spaceOf(admin)).toBe(spaceBefore);
      expect(await spaceOf(clinician)).toBe(spaceBefore);
      expect(await spaceOf(clinicianAdmin)).not.toBe(spaceBefore);
      expect(
        await q(
          `select pa.patient_id from patient_access pa join patients p on p.id = pa.patient_id
            where pa.user_id = any($1::uuid[]) and p.demo_space is distinct from $2`,
          [[admin, clinician], spaceBefore],
        ),
      ).toEqual([]);
      // Their own other account, through the same visitor's admin rights.
      const twin = await patchUser(clinician, { doctorSpecialty: ["Spine", "Orthopedic Oncology"] }, admin);
      expect(twin.status).toBe(200);
      // Another visitor's account is answered like a missing one, as before.
      expect((await patchUser(clinicianAdmin, { accountType: "Triage" }, admin)).status).toBe(404);
      expect(await seededStaff()).toEqual(before);
    });
  });

  describe("PATCH /api/admin/profile-update-requests/[requestId]", () => {
    test("a seeded colleague's request can't be approved; it stays open", async () => {
      for (const as of [admin, clinicianAdmin]) {
        const res = await review(sarasRequest, { action: "approve" }, as);
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject(DEMO_403);
      }
      expect((await q("select status from user_profile_update_requests where id = $1", [sarasRequest]))[0]).toEqual({
        status: "pending",
      });
      expect(await seededStaff()).toEqual(before);
    });

    test("a visitor's own request is approved by their own admin rights, and applied", async () => {
      const made = await createRequest(
        { fieldName: "accountType", requestedValue: "Triage", currentValue: CLINICIAN },
        clinician,
      );
      expect(made.status).toBeLessThan(300);
      const [{ id: requestId }] = await q<{ id: string }>(
        "select id from user_profile_update_requests where user_id = $1 and status = 'pending'",
        [clinician],
      );
      const res = await review(requestId, { action: "approve" }, admin);
      expect(res.status).toBe(200);
      expect((await account(clinician)).account_type).toBe("Triage");
      // The other visitor doesn't reach that request.
      expect((await review(requestId, { action: "approve" }, clinicianAdmin)).status).toBe(404);
      expect(await seededStaff()).toEqual(before);
    });

    test("a seeded colleague's request can be declined: the request closes, the account stays", async () => {
      const res = await review(sarasRequest, { action: "deny", reviewNotes: "Made-up reason" }, admin);
      expect(res.status).toBe(200);
      expect((await q("select status from user_profile_update_requests where id = $1", [sarasRequest]))[0]).toEqual({
        status: "denied",
      });
      expect(await seededStaff()).toEqual(before);
    });
  });

  test("after all of it the seeded staff are as seeded", async () => {
    expect(await seededStaff()).toEqual(before);
    expect((await q("select count(*)::int as n from admins a join users u on u.id = a.user_id where u.demo_visitor_id is null"))[0].n).toBe(
      (before as Array<{ admin_rows: number }>).reduce((sum, row) => sum + row.admin_rows, 0),
    );
  });
});
