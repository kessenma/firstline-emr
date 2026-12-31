// The demo and the kinds of care provider, against a real Postgres (docs/features/clinician-roles,
// "After sign-up": seeded staff state a kind, the entry does not ask for one; the work order's
// phase K1).
//
// Seeded staff stay as seeded, their kind and stage included: a visitor with admin rights sets
// a kind on their own account only. A visitor's own account states nothing, whichever seeded
// account it was copied from. A reset keeps the built-in kinds and seeds the staff's again.
//
// Runs only when PROVIDER_KINDS_DEMO_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It sets DEMO_MODE
// and made-up token secrets for this process only, resets the demo of the database it is
// pointed at and ends the app's connection pool: a throwaway copy only.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { ADMIN_APPROVAL_REQUIRED, CLINICIAN, PROVIDER_KIND_NEEDS_ADMIN, TRIAGE } from "@firstline/shared/user";
import type { DemoChoice } from "@/lib/demo/entryChoice";
import { seedId } from "@/lib/demo/seed";
import { BUILTIN_PROVIDER_KINDS } from "./builtin";

const url = process.env.PROVIDER_KINDS_DEMO_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const DEMO_403 = { demo: true, code: "demo_blocked" };

describe.skipIf(!url)("the demo and the kinds of care provider, on a scratch database", () => {
  let pool: Pool;
  let session: typeof import("@/lib/demo/session");
  let reset: typeof import("@/lib/demo/reset");
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  /** What the seeded staff state, by the first part of their address. */
  const seededStaff = async () =>
    Object.fromEntries(
      (
        await q<{ who: string; kind: string | null; stage: string | null }>(
          `select split_part(u.email, '@', 1) as who, k.key as kind, u.training_stage as stage
             from users u left join provider_kinds k on k.id = u.provider_kind_id
            where u.demo_visitor_id is null order by 1`,
        )
      ).map((row) => [row.who, `${row.kind ?? "-"} ${row.stage ?? "-"}`]),
    );
  const held = async (id: string) => {
    const [row] = await q<{ kind: string | null; other: string | null; stage: string | null }>(
      `select k.key as kind, u.provider_kind_other as other, u.training_stage as stage
         from users u left join provider_kinds k on k.id = u.provider_kind_id where u.id = $1`,
      [id],
    );
    return `${row.kind ?? "-"} ${row.stage ?? "-"}${row.other ? ` (${row.other})` : ""}`;
  };
  const kinds = () => q("select id, key, name, field_id, audience, who_group, sort, retired_at, created_at, xmin::text from provider_kinds order by key");
  const dueReset = async () => {
    await pool.query("update demo_state set last_write_at = coalesce(last_reset_at, now()) + interval '1 millisecond' where id = 1");
    return (await reset.resetDemo()).outcome;
  };

  const choice = (role: "triage" | "doctor", adminRights: boolean, specialty: string | null = null): DemoChoice => ({
    resume: false,
    role,
    adminRights,
    accountType: role === "triage" ? TRIAGE : CLINICIAN,
    specialty,
  });
  let nextAddress = 0;
  const enter = async (wanted: DemoChoice, key: string | null) => {
    const entry = await session.enterDemo(wanted, `198.51.100.${(nextAddress += 1)}`, key);
    if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
    return entry;
  };

  let patchUser: (id: string, body: unknown, as: string) => Promise<{ status: number; body: Record<string, unknown> }>;
  let review: (requestId: string, body: unknown, as: string) => Promise<{ status: number; body: Record<string, unknown> }>;

  const SEEDED_AS = {
    amira: "- -",
    huda: "nurse qualified",
    james: "doctor qualified",
    karim: "- -",
    lina: "doctor in_training",
    nadia: "doctor student",
    omar: "doctor qualified",
    // The anesthesia clinician the entry's Anesthesia field copies.
    rana: "doctor qualified",
    sara: "doctor qualified",
    tom: "- -",
    youssef: "doctor qualified",
  };
  const sara = seedId("users", "sara");
  const karim = seedId("users", "karim");

  let admin = ""; // a visitor: triage with admin rights
  let clinician = ""; // the same visitor: clinician without admin rights
  let otherAdmin = ""; // another visitor: clinician with admin rights
  let kindsAtStart: unknown[];

  beforeAll(async () => {
    process.env.DEMO_MODE = "true";
    process.env.JWT_SECRET = "made-up secret of the demo kinds test, ".repeat(2);
    process.env.NEXTAUTH_SECRET = "made-up web secret, demo kinds test, ".repeat(2);
    // The session check outside a running Next server: no cookie session, Bearer tokens only.
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));

    pool = new Pool({ connectionString: url, max: 3 });
    session = await import("@/lib/demo/session");
    reset = await import("@/lib/demo/reset");
    kindsAtStart = await kinds();
    expect((await q("select count(*)::int as n from demo_state"))[0].n).toBe(1);
    await pool.query("update demo_visitors set left_at = now()");
    expect(await dueReset()).toBe("reset");

    const first = await enter(choice("triage", true), null);
    admin = first.user.id;
    clinician = (await enter(choice("doctor", false, "Spine"), first.visitor)).user.id;
    otherAdmin = (await enter(choice("doctor", true, "Orthopedic Trauma"), null)).user.id;

    const { NextRequest } = await import("next/server");
    const { signSessionToken } = await import("@/lib/sessionToken");
    const { startedSessionId } = await import("@/lib/testing/sessionTokens");
    const headers = async (as: string) => {
      const [row] = await q<{ email: string; token_version: number }>("select email, token_version from users where id = $1", [as]);
      return { "content-type": "application/json", authorization: `Bearer ${signSessionToken({ id: as, email: row.email, sessionId: await startedSessionId(as) }, row.token_version)}` };
    };
    const answer = async (response: Response) => ({ status: response.status, body: (await response.json()) as Record<string, unknown> });
    const userRoute = await import("@/app/api/user/[id]/route");
    const reviewRoute = await import("@/app/api/admin/profile-update-requests/[requestId]/route");
    patchUser = async (id, body, as) =>
      answer(
        await userRoute.PATCH(
          new NextRequest(`http://localhost/api/user/${id}`, { method: "PATCH", headers: await headers(as), body: JSON.stringify(body) }),
        ),
      );
    review = async (requestId, body, as) =>
      answer(
        await reviewRoute.PATCH(
          new NextRequest(`http://localhost/api/admin/profile-update-requests/${requestId}`, {
            method: "PATCH",
            headers: await headers(as),
            body: JSON.stringify(body),
          }),
          { params: Promise.resolve({ requestId }) },
        ),
      );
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

  test("a reset kept the six built-in kinds as they were: the same rows, not written again", async () => {
    expect(kindsAtStart.length).toBe(BUILTIN_PROVIDER_KINDS.length);
    expect(await kinds()).toEqual(kindsAtStart);
  });

  test("seeded staff state a kind: surgeons, one in training, a nurse; one who waits for approval is a student", async () => {
    expect(await seededStaff()).toEqual(SEEDED_AS);
  });

  test("a visitor's own account states nothing, whichever seeded account it copies", async () => {
    for (const id of [admin, clinician, otherAdmin]) expect(await held(id)).toBe("- -");
    // The accounts they were copied from do state one.
    const copiedFrom = await q<{ n: number }>(
      "select count(*)::int as n from users where demo_visitor_id is null and provider_kind_id is not null",
    );
    expect(copiedFrom[0].n).toBeGreaterThan(5);
  });

  test("a visitor with admin rights can't change a seeded colleague's kind or stage", async () => {
    for (const as of [admin, otherAdmin]) {
      for (const [id, body] of [
        [sara, { providerKind: "nurse", trainingStage: "student" }],
        [sara, { trainingStage: "student" }],
        [sara, { providerKind: null }],
        [sara, { firstName: "Changed", providerKind: "midwife", trainingStage: "qualified" }],
        [karim, { providerKind: "doctor", trainingStage: "qualified" }],
      ] as const) {
        const got = await patchUser(id, body, as);
        expect(`${JSON.stringify(body)}: ${got.status}`).toBe(`${JSON.stringify(body)}: 403`);
        expect(got.body).toMatchObject(DEMO_403);
      }
    }
    expect((await q("select 1 from users where first_name = 'Changed'")).length).toBe(0);
    expect(await seededStaff()).toEqual(SEEDED_AS);
    // A save that repeats what a seeded colleague states is no change, and is not refused.
    expect((await patchUser(sara, { providerKind: "doctor", trainingStage: "qualified" }, admin)).status).toBe(200);
    expect(await seededStaff()).toEqual(SEEDED_AS);
  });

  test("a visitor without admin rights is told what anyone without them is told", async () => {
    const own = await patchUser(clinician, { providerKind: "doctor", trainingStage: "qualified" }, clinician);
    expect(`${own.status} ${JSON.stringify(own.body)}`).toBe(
      `403 ${JSON.stringify({ error: PROVIDER_KIND_NEEDS_ADMIN, code: ADMIN_APPROVAL_REQUIRED, fields: ["providerKind", "trainingStage"] })}`,
    );
    expect((await patchUser(sara, { providerKind: "nurse", trainingStage: "student" }, clinician)).status).toBe(403);
    expect(await held(clinician)).toBe("- -");
    expect(await seededStaff()).toEqual(SEEDED_AS);
  });

  test("a visitor with admin rights sets a kind on their own accounts, and reaches no other visitor's", async () => {
    expect((await patchUser(admin, { providerKind: "nurse", trainingStage: "in_training" }, admin)).status).toBe(200);
    expect(await held(admin)).toBe("nurse in_training");
    // Their own other account, through the same visitor's admin rights.
    expect((await patchUser(clinician, { providerKind: "doctor", trainingStage: "student" }, admin)).status).toBe(200);
    expect(await held(clinician)).toBe("doctor student");
    // Another visitor's account is answered like a missing one, as before.
    const other = await patchUser(otherAdmin, { providerKind: "nurse", trainingStage: "qualified" }, admin);
    expect(`${other.status} ${JSON.stringify(other.body)}`).toBe(`404 ${JSON.stringify({ error: "User not found" })}`);
    expect(await held(otherAdmin)).toBe("- -");
    expect(await seededStaff()).toEqual(SEEDED_AS);
  });

  test("a seeded colleague's request for a kind can be declined, not approved", async () => {
    const [request] = await q<{ id: string }>(
      `insert into user_profile_update_requests (user_id, field_name, current_value, requested_value, status, user_email, user_name)
       select id, 'providerKind', null, '{"kind":"nurse","stage":"qualified"}'::jsonb, 'pending', email, first_name || ' ' || last_name
         from users where id = $1 returning id`,
      [karim],
    );
    const approved = await review(request.id, { action: "approve" }, admin);
    expect(approved.status).toBe(403);
    expect(approved.body).toMatchObject(DEMO_403);
    expect((await q<{ status: string }>("select status from user_profile_update_requests where id = $1", [request.id]))[0].status).toBe("pending");
    expect(await seededStaff()).toEqual(SEEDED_AS);
    expect((await review(request.id, { action: "deny" }, admin)).status).toBe(200);
    expect(await seededStaff()).toEqual(SEEDED_AS);
  });

  test("the next reset: the same six kinds, the staff as seeded, and a visitor's own account as they left it", async () => {
    expect(await dueReset()).toBe("reset");
    expect(await kinds()).toEqual(kindsAtStart);
    expect(await seededStaff()).toEqual(SEEDED_AS);
    expect(await held(admin)).toBe("nurse in_training");
    expect(await held(clinician)).toBe("doctor student");
    expect(await held(otherAdmin)).toBe("- -");
  });
});
