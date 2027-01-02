// A create with an id that exists follows the edit rules, on real rows
// (lib/patient/createExisting.ts; the same cases on a fake database: createExisting.test.ts).
//
// Both create routes are called with Bearer sessions against a scratch Postgres. For every
// request that names an existing patient's id, the patients, their care teams, specialties,
// list rows, synced chart rows and the drafts are compared before and after: nothing may
// differ. The last part runs as a demo server, with two visitors who each have their own
// patients.
//
// Runs only when CREATE_RULE_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`:
//
//   CREATE_RULE_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/<scratch> bun test lib/patient/createExisting.db.test.ts
//
// It makes its own people and patients (made-up, e-mail addresses at example.test), its demo
// part may reset the whole database the way a demo's nightly reset does, it replaces modules
// for its whole process and it ends the app's connection pool: a throwaway copy only, and one
// of its own.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

const url = process.env.CREATE_RULE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

type Answer = { status: number; body: Record<string, any> };

describe.skipIf(!url)("a create with an id that exists, on a scratch database", () => {
  let pool: Pool;
  const ENV = ["DEMO_MODE", "JWT_SECRET", "NEXTAUTH_SECRET"] as const;
  const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
  const SPINE = "Spine";
  const HAND = "Hand & Upper Extremity";
  const EXISTS = { error: "A patient with this id already exists. Send changes to the patient's own address.", code: "patient_exists" };
  const NOT_FOUND = { error: "Patient Not Found" };
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  let serial = 0;
  const person = async (list: string[] | null, options: { type?: string; admin?: boolean } = {}) => {
    serial += 1;
    const [row] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type, authorized, doctor_specialty)
       values ($1, 'Made-up', $2, $3, true, $4) returning id`,
      [`create-rule-${serial}-${Date.now()}@example.test`, `Create rule ${serial}`, options.type ?? CLINICIAN, list],
    );
    if (options.admin) {
      await q(
        "insert into admins (user_id, first_name, last_name, email) select id, first_name, last_name, email from users where id = $1",
        [row.id],
      );
    }
    return row.id;
  };

  /** Everything a create for an existing id must leave alone. */
  const everything = async () =>
    JSON.stringify(
      await q(
        `select (select coalesce(json_agg(to_jsonb(p) order by p.id), '[]') from patients p) as patients,
                (select coalesce(json_agg(to_jsonb(t) order by t.id), '[]') from patient_care_team t) as care_team,
                (select coalesce(json_agg(to_jsonb(s) order by s.patient_id, s.specialty_id), '[]') from patient_specialties s) as specialties,
                (select coalesce(json_agg(to_jsonb(i) order by i.id), '[]') from patient_list_items i) as list_items,
                (select coalesce(json_agg(to_jsonb(a) order by a.patient_id, a.user_id, a.reason), '[]') from patient_access a) as synced_charts,
                (select coalesce(json_agg(to_jsonb(d) order by d.id), '[]') from patient_drafts d) as drafts,
                (select count(*) from notifications) as notices`,
      ),
    );
  const onTeam = async (patientId: string) =>
    (
      await q<{ user_id: string }>(
        "select user_id from patient_care_team where patient_id = $1 and removed_at is null order by 1",
        [patientId],
      )
    ).map((r) => r.user_id);
  /** The create's notice to triage is not awaited by the route. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 400));

  let tokenFor: (id: string) => Promise<string>;
  let call: (
    handler: (request: never, context: never) => Promise<Response>,
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
    params?: Record<string, string>,
  ) => Promise<Answer>;
  let create: (token: string | null, body: unknown) => Promise<Answer>;
  let edit: (token: string | null, id: string, body: unknown) => Promise<Answer>;
  let saveDraft: (token: string | null, body: unknown) => Promise<Answer>;
  let publish: (token: string | null, body: unknown) => Promise<Answer>;

  /** The request answers exactly this and nothing anywhere has changed. */
  const leftAlone = async (answer: Promise<Answer>, before: string, status: number, body?: Record<string, unknown>) => {
    const got = await answer;
    await settle();
    expect(got.status).toBe(status);
    if (body) expect(got.body).toEqual(body);
    expect(await everything()).toBe(before);
    return got;
  };

  beforeAll(async () => {
    delete process.env.DEMO_MODE;
    process.env.JWT_SECRET = "made-up-secret-for-the-create-rule-test";
    process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-create-rule-test";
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
      return { status: response.status, body: (await response.json()) as Record<string, any> };
    };
    const patientRoute = await import("@/app/api/patient/route");
    const chartRoute = await import("@/app/api/patient/[id]/route");
    const draftsRoute = await import("@/app/api/patient/drafts/route");
    const publishRoute = await import("@/app/api/patient/drafts/publish/route");
    create = (token, body) => call(patientRoute.POST as never, "POST", "/api/patient", token, body);
    edit = (token, id, body) => call(chartRoute.PATCH as never, "PATCH", `/api/patient/${id}`, token, body, { id });
    saveDraft = (token, body) => call(draftsRoute.POST as never, "POST", "/api/patient/drafts", token, body);
    publish = (token, body) => call(publishRoute.POST as never, "POST", "/api/patient/drafts/publish", token, body);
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

  describe("POST /api/patient", () => {
    const id = randomUUID();
    // What a phone's upload sends for a patient made offline: its own id, text shapes, and
    // (older builds) history as text.
    const theCreate = {
      id,
      firstName: "Made-up",
      lastName: "Create rule",
      dob: "1988-03-04",
      phone: JSON.stringify({ countryCode: "+962", phoneNumber: "790000000" }),
      language: "Arabic",
      city: "Made-up town",
      status: "Pre-Op / Not Cleared",
      priority: "Not Selected",
      specialties: JSON.stringify([SPINE]),
      allergies: "Latex",
      createdAt: "2026-01-01 00:00:00.000Z",
      updatedAt: "2026-01-01 00:00:00.000Z",
    };
    const somethingElse = {
      ...theCreate,
      firstName: "Someone",
      lastName: "Else",
      phone: { countryCode: "+1", phoneNumber: "5550100" },
      telegramChatId: "12345",
      specialties: [HAND],
      status: "Post-Op / Discharged",
      allergies: "Penicillin",
    };
    let creator: string;
    let creatorToken: string;

    test("a new id: the patient is made, with its creator on the care team", async () => {
      creator = await person([HAND]);
      creatorToken = await tokenFor(creator);
      const made = await create(creatorToken, theCreate);
      await settle();
      expect(made.status).toBe(201);
      expect(made.body.patient.id).toBe(id);
      expect(made.body.patient.specialties).toEqual([SPINE]);
      const [row] = await q<Record<string, unknown>>(
        "select first_name, created_by_id, allergies from patients where id = $1",
        [id],
      );
      expect(row).toEqual({ first_name: "Made-up", created_by_id: creator, allergies: "Latex" });
      expect(await onTeam(id)).toEqual([creator]);
    });

    test("signed out: 401", async () => {
      await leftAlone(create(null, theCreate), await everything(), 401);
    });

    test("its creator sends the same create again: the same answer, nothing changed", async () => {
      const before = await everything();
      for (let i = 0; i < 2; i++) {
        const again = await leftAlone(create(creatorToken, theCreate), before, 201);
        expect(again.body.message).toBe("Patient created successfully!");
        expect(again.body.patient.id).toBe(id);
        expect(again.body.patient.specialties).toEqual([SPINE]);
        expect(again.body.patient.createdById).toBe(creator);
      }
    });

    test("its creator sends another create for the id: the create's answer with the patient as it is, nothing changed", async () => {
      const before = await everything();
      for (const body of [somethingElse, { ...theCreate, lastName: "Else" }, { ...theCreate, specialties: [SPINE, HAND] }]) {
        const again = await leftAlone(create(creatorToken, body), before, 201);
        expect(`${again.body.patient.firstName} ${again.body.patient.lastName}`).toBe("Made-up Create rule");
        expect(again.body.patient.specialties).toEqual([SPINE]);
      }
    });

    test("another account that can't open the chart: the edit route's answer, nothing changed, not on the team", async () => {
      const outsider = await person([HAND]);
      const token = await tokenFor(outsider);
      const before = await everything();
      const asEdit = await leftAlone(edit(token, id, { firstName: "Someone" }), before, 404, NOT_FOUND);
      for (const body of [theCreate, somethingElse, { id }]) {
        const refused = await leftAlone(create(token, body), before, 404, NOT_FOUND);
        expect(refused).toEqual(asEdit);
      }
      expect(await onTeam(id)).toEqual([creator]);
    });

    test("another account that can open the chart: told the patient exists, nothing changed, not on the team", async () => {
      const sameSpecialty = await person([SPINE]);
      const token = await tokenFor(sameSpecialty);
      const before = await everything();
      await leftAlone(create(token, theCreate), before, 409, EXISTS);
      await leftAlone(create(token, somethingElse), before, 409, EXISTS);
      expect(await onTeam(id)).toEqual([creator]);
    });

    test("an administrator: told the patient exists, nothing changed", async () => {
      const token = await tokenFor(await person([HAND], { admin: true }));
      const before = await everything();
      await leftAlone(create(token, theCreate), before, 409, EXISTS);
      await leftAlone(create(token, somethingElse), before, 409, EXISTS);
    });

    test("a triage account: told the patient exists, nothing changed, not on the team", async () => {
      const token = await tokenFor(await person(null, { type: TRIAGE }));
      const before = await everything();
      await leftAlone(create(token, theCreate), before, 409, EXISTS);
      await leftAlone(create(token, somethingElse), before, 409, EXISTS);
      expect(await onTeam(id)).toEqual([creator]);
    });

    test("a change goes through the edit route; the first create sent again then keeps that change", async () => {
      const triage = await tokenFor(await person(null, { type: TRIAGE }));
      const edited = await edit(triage, id, { city: "Another made-up town" });
      expect(edited.status).toBe(200);
      const before = await everything();
      // The phone's create arriving again after the edit: answered as made, with the patient as
      // it is now, so the phone has no reason to send the old fields to the edit route.
      const again = await leftAlone(create(creatorToken, theCreate), before, 201);
      expect(again.body.patient.city).toBe("Another made-up town");
      const [row] = await q<{ city: string; created_by_id: string }>("select city, created_by_id from patients where id = $1", [id]);
      expect(row).toEqual({ city: "Another made-up town", created_by_id: creator });
    });

    test("its creator, taken off the care team: the edit route's answer", async () => {
      await q("update patient_care_team set removed_at = now() where patient_id = $1 and user_id = $2", [id, creator]);
      const { syncCareTeamToPatient } = await import("@/lib/server/syncCareTeamToPatient");
      await syncCareTeamToPatient(id);
      const before = await everything();
      const asEdit = await leftAlone(edit(creatorToken, id, { firstName: "Someone" }), before, 404, NOT_FOUND);
      expect(await leftAlone(create(creatorToken, theCreate), before, 404, NOT_FOUND)).toEqual(asEdit);
      expect(await onTeam(id)).not.toContain(creator);
    });

    test("two tries of one new create at the same moment: one patient, both answered as made", async () => {
      const twice = { ...theCreate, id: randomUUID(), lastName: "Create rule twice" };
      const answers = await Promise.all([create(creatorToken, twice), create(creatorToken, twice)]);
      await settle();
      expect(answers.map((a) => a.status)).toEqual([201, 201]);
      expect(answers.map((a) => a.body.patient.id)).toEqual([twice.id, twice.id]);
      const [count] = await q<{ n: number }>("select count(*)::int as n from patient_list_items where patient_id = $1", [twice.id]);
      expect(count.n).toBe(1);
      expect(await onTeam(twice.id)).toEqual([creator]);
    });
  });

  describe("POST /api/patient/drafts/publish", () => {
    let patientId: string;
    let creator: string;

    test("a draft with an id of its own becomes a patient, once", async () => {
      creator = await person(null, { type: TRIAGE });
      const token = await tokenFor(creator);
      const draft = await saveDraft(token, { firstName: "Made-up", lastName: "Draft rule", allergies: "Latex" });
      expect(draft.status).toBe(201);
      patientId = draft.body.data.id;
      const published = await publish(token, { draftId: patientId, specialties: [SPINE] });
      await settle();
      expect(published.status).toBe(201);
      expect(published.body.data.id).toBe(patientId);
      expect(await q("select id from patient_drafts where id = $1", [patientId])).toEqual([]);
      await leftAlone(publish(token, { draftId: patientId }), await everything(), 404, {
        error: "Draft not found or not owned by you",
      });
    });

    test("a draft saved under a patient's id is its owner's own draft, and no patient changes", async () => {
      const outsider = await person([HAND]);
      const token = await tokenFor(outsider);
      const before = JSON.parse(await everything())[0];
      const draft = await saveDraft(token, { id: patientId, firstName: "Someone", lastName: "Else", specialties: [HAND] });
      expect(draft.status).toBe(201);
      const after = JSON.parse(await everything())[0];
      expect(after.drafts.length).toBe(before.drafts.length + 1);
      expect({ ...after, drafts: null }).toEqual({ ...before, drafts: null });

      // Publishing it: the edit route's answer for someone who can't open that chart.
      const held = await everything();
      const asEdit = await leftAlone(edit(token, patientId, { firstName: "Someone" }), held, 404, NOT_FOUND);
      expect(await leftAlone(publish(token, { draftId: patientId }), held, 404, NOT_FOUND)).toEqual(asEdit);
      expect(await leftAlone(publish(token, { draftId: patientId, firstName: "Else", status: "Post-Op / Discharged" }), held, 404, NOT_FOUND)).toEqual(asEdit);
      expect(await onTeam(patientId)).not.toContain(outsider);
      await q("delete from patient_drafts where id = $1 and created_by_id = $2", [patientId, outsider]);
    });

    for (const who of ["a triage account", "an administrator", "the patient's creator"] as const) {
      test(`the same by ${who}: told the patient exists, nothing changed, the draft stays`, async () => {
        const owner =
          who === "the patient's creator"
            ? creator
            : await person(who === "an administrator" ? [HAND] : null, who === "an administrator" ? { admin: true } : { type: TRIAGE });
        const token = await tokenFor(owner);
        expect((await saveDraft(token, { id: patientId, firstName: "Someone", lastName: "Else" })).status).toBe(201);
        const held = await everything();
        await leftAlone(publish(token, { draftId: patientId }), held, 409, EXISTS);
        await leftAlone(publish(token, { draftId: patientId, firstName: "Else", specialties: [HAND] }), held, 409, EXISTS);
        await q("delete from patient_drafts where id = $1 and created_by_id = $2", [patientId, owner]);
      });
    }
  });

  // Last: entering a demo may reset the database to its seed.
  describe("on a demo server, where each visitor has their own patients", () => {
    test("a visitor's create for an id in another visitor's space, or in the seeded clinic: the edit route's answer, nothing changed", async () => {
      process.env.DEMO_MODE = "true";
      const session = await import("@/lib/demo/session");
      const enter = async (role: "admin" | "doctor", n: number) => {
        const entry = await session.enterDemo(role, `203.0.113.${n}`, randomUUID());
        if (!entry.ok) throw new Error(`${entry.status} ${entry.error}`);
        return { id: entry.user.id as string, token: await tokenFor(entry.user.id as string) };
      };
      const first = await enter("doctor", 1);
      const second = await enter("doctor", 2);
      const secondAsAdmin = await enter("admin", 3);

      const id = randomUUID();
      const theCreate = { id, firstName: "Made-up", lastName: "Visitor's own", dob: "1990-01-02" };
      const made = await create(first.token, theCreate);
      await settle();
      expect(made.status).toBe(201);
      const [space] = await q<{ patient: string | null; visitor: string | null }>(
        "select p.demo_space as patient, u.demo_space as visitor from patients p, users u where p.id = $1 and u.id = $2",
        [id, first.id],
      );
      expect(space.patient).not.toBeNull();
      expect(space.patient).toBe(space.visitor);

      // The visitor's own retry.
      const before = await everything();
      await leftAlone(create(first.token, theCreate), before, 201);

      // Other visitors, whatever their account, and the seeded clinic's staff.
      const [seededAdmin] = await q<{ id: string }>(
        "select u.id from users u join admins a on a.user_id = u.id where u.demo_space is null and u.authorized order by u.email limit 1",
      );
      for (const token of [second.token, secondAsAdmin.token, await tokenFor(seededAdmin.id)]) {
        const asEdit = await leftAlone(edit(token, id, { firstName: "Someone" }), before, 404, NOT_FOUND);
        expect(await leftAlone(create(token, theCreate), before, 404, NOT_FOUND)).toEqual(asEdit);
        expect(await leftAlone(create(token, { ...theCreate, firstName: "Someone" }), before, 404, NOT_FOUND)).toEqual(asEdit);
        expect((await saveDraft(token, { id, firstName: "Someone" })).status).toBe(201);
        const held = await everything();
        expect(await leftAlone(publish(token, { draftId: id }), held, 404, NOT_FOUND)).toEqual(asEdit);
        await q("delete from patient_drafts where id = $1", [id]);
      }

      // And the other way: a visitor's create for a seeded patient's id.
      const [seeded] = await q<{ id: string }>("select id from patients where demo_space is null order by id limit 1");
      const held = await everything();
      await leftAlone(create(second.token, { id: seeded.id, firstName: "Someone" }), held, 404, NOT_FOUND);
      expect(await onTeam(id)).toEqual([first.id]);
    }, 120_000);
  });
});
