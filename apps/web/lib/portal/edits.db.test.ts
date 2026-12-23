// apps/web/lib/portal/edits.db.test.ts
//
// Patients change their own chart in the portal, on the real tables
// (docs/features/patient-portal/phases/9-patient-edits.md), through the three routes with a real
// portal sign-in:
//   - every kind of edit (details, add an allergy, add a medicine, change an allergy, change a
//     medicine's dose, stop a medicine) lands in the chart's History (chart_changes, read the way
//     the staff History reads it) as made by the patient, via the portal;
//   - removing an allergy changes nothing in the chart and becomes one message from the patient;
//   - patient A naming patient B's ids gets nothing, and B's rows stay as they were;
//   - the care team gets one notice per patient per 10 minutes of edits, without values.
//
// Runs only when PORTAL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply` (seeded or not). It makes its own mission, staff
// member and made-up patients, switches only that mission to the portal, and deletes all of it
// at the end. Run it in its own `bun test` process: it ends the app's connection pool.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import { CLINICIAN } from "@firstline/shared/user";

const url = process.env.PORTAL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const BASE = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

type Json = Record<string, unknown>;

describe.skipIf(!url)("patients change their own chart in the portal (real tables)", () => {
  let pool: Pool;
  let cookieName: string;
  let origin: string;
  let history: typeof import("@/lib/patient/chartChanges");
  let writes: typeof import("./editWrites");
  let appDb: typeof import("@/db").db;
  let routes: {
    me: typeof import("@/app/api/portal/me/route");
    items: typeof import("@/app/api/portal/health/items/route");
    item: typeof import("@/app/api/portal/health/items/[id]/route");
  };

  const q = async <T = Json>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[];

  const run = crypto.randomUUID().slice(0, 8);
  const started = new Date();
  const patientIds: string[] = [];
  const chats: string[] = [];
  let missionId = "";
  let staffId = "";
  let chatSeq = 0;
  const newChat = () => `7${String(parseInt(run, 16) % 1e8).padStart(8, "0")}${String(chatSeq++).padStart(3, "0")}`;

  interface Seeded {
    id: string;
    chat: string;
    token: string;
    items: { allergy: string; medication: string; problem: string; nka?: string };
  }
  let A: Seeded;
  let B: Seeded;

  async function seedPatient(who: "A" | "B", language: string): Promise<Seeded> {
    const chat = newChat();
    chats.push(chat);
    const [p] = await q<{ id: string }>(
      `insert into patients (first_name, last_name, language, mission_id, telegram_chat_id, phone, city)
       values ($1, $2, $3, $4, $5, $6::json, $7) returning id`,
      [
        `Test${who}`,
        `Edits ${run}`,
        language,
        missionId,
        chat,
        JSON.stringify({ countryCode: "+972", phoneNumber: "501234567", telegramChatId: chat }),
        `City ${who}`,
      ],
    );
    const id = p!.id;
    patientIds.push(id);
    await q(`insert into telegram_threads (chat_id, patient_id, participants) values ($1, $2, '{}')`, [chat, id]);
    await q(`insert into patient_care_team (patient_id, user_id, role, is_lead) values ($1, $2, 'surgeon', true)`, [id, staffId]);
    const item = async (kind: string, text: string, extra: Json = {}) => {
      const [r] = await q<{ id: string }>(
        `insert into patient_list_items (patient_id, kind, text, status, reaction, dose_text, source, code, code_system)
         values ($1, $2, $3, 'active', $4, $5, 'clinician', $6, $7) returning id`,
        [id, kind, text, extra.reaction ?? null, extra.doseText ?? null, extra.code ?? null, extra.codeSystem ?? null],
      );
      return r!.id;
    };
    const items: Seeded["items"] = {
      allergy: await item("allergy", `Penicillin ${who}`, { reaction: "Rash" }),
      medication: await item("medication", `Metformin ${who}`, { doseText: "500 mg" }),
      problem: await item("problem", `Problem ${who}`),
    };
    if (who === "B") {
      items.nka = await item("allergy", NO_KNOWN_ALLERGIES.text, { code: NO_KNOWN_ALLERGIES.code, codeSystem: NO_KNOWN_ALLERGIES.codeSystem });
    }
    const { issueLink, signInWithLink } = await import("./session/links");
    const signIn = await signInWithLink(await issueLink(id, chat), `test ${run} ${who}`);
    if (!signIn.ok) throw new Error(`sign-in failed for ${who}: ${signIn.code}`);
    return { id, chat, token: signIn.session.token, items };
  }

  const request = (path: string, who: Seeded | null, init: { method?: string; origin?: string | null; body?: unknown } = {}) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (who) headers.cookie = `${cookieName}=${who.token}`;
    const o = init.origin === undefined ? origin : init.origin;
    if (o) headers.origin = o;
    return new NextRequest(`${BASE}${path}`, {
      method: init.method ?? "GET",
      headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  };
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const patchMe = (who: Seeded | null, body: unknown, o?: string | null) =>
    routes.me.PATCH(request("/api/portal/me", who, { method: "PATCH", body, origin: o }));
  const addItem = (who: Seeded | null, body: unknown, o?: string | null) =>
    routes.items.POST(request("/api/portal/health/items", who, { method: "POST", body, origin: o }));
  const patchItem = (who: Seeded | null, id: string, body: unknown, o?: string | null) =>
    routes.item.PATCH(request(`/api/portal/health/items/${id}`, who, { method: "PATCH", body, origin: o }), params(id));

  const changesOf = (patientId: string) => q<Json>(`select * from chart_changes where patient_id = $1 order by occurred_at`, [patientId]);
  const rowsOf = (patientId: string) =>
    q(`select id, kind, text, status, reaction, dose_text, end_date, source, updated_at from patient_list_items where patient_id = $1 order by id`, [patientId]);
  const patientRow = (id: string) => q(`select phone, email, city, country, occupation, first_name, dob, updated_at from patients where id = $1`, [id]);
  const messagesOf = (chat: string) =>
    q<{ id: string; text: string; sender: string; via: string | null }>(
      `select m.id, m.text, m.sender, pm.via from telegram_messages m join telegram_threads t on t.id = m.thread_id
         left join portal_message_meta pm on pm.message_id = m.id where t.chat_id = $1 order by m.timestamp`,
      [chat],
    );
  const noticesOf = (patientId: string) =>
    q<{ id: string; message: string; type: string; category: string | null }>(
      `select id, message, type::text, category from notifications where patient_id = $1 and created_at >= $2 order by created_at`,
      [patientId, started],
    );

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 10 });
    // Another suite in the same bun process may have ended the app's shared pool (see
    // signin.db.test.ts): let it take connections again; it is ended again below.
    const { getPool } = await import("@/db/connection");
    const shared = getPool() as unknown as { ending?: boolean; ended?: boolean };
    if (shared.ending) {
      shared.ending = false;
      shared.ended = false;
    }
    cookieName = (await import("./session/cookie")).sessionCookieName();
    origin = (await import("./session/requestChecks")).serverOrigin()!;
    history = await import("@/lib/patient/chartChanges");
    writes = await import("./editWrites");
    appDb = (await import("@/db")).db;
    routes = {
      me: await import("@/app/api/portal/me/route"),
      items: await import("@/app/api/portal/health/items/route"),
      item: await import("@/app/api/portal/health/items/[id]/route"),
    };
    const [m] = await q<{ id: string }>(`insert into missions (name, country) values ($1, 'Testland') returning id`, [`Edits test ${run}`]);
    missionId = m!.id;
    await q(`insert into portal_mission_settings (mission_id, mode) values ($1, 'portal')`, [missionId]);
    const [u] = await q<{ id: string }>(
      `insert into users (email, first_name, last_name, account_type) values ($1, 'Care', 'Lead', $2) returning id`,
      [`edits-${run}@example.test`, CLINICIAN],
    );
    staffId = u!.id;
    A = await seedPatient("A", "English");
    B = await seedPatient("B", "French");
  });

  afterAll(async () => {
    if (patientIds.length) {
      await q(`delete from user_notifications where notification_id in (select id from notifications where patient_id = any($1::uuid[]))`, [patientIds]);
      await q(`delete from notification_recipients where notification_id in (select id from notifications where patient_id = any($1::uuid[]))`, [patientIds]);
      await q(`delete from notifications where patient_id = any($1::uuid[])`, [patientIds]);
    }
    if (chats.length) await q(`delete from telegram_threads where chat_id = any($1::text[])`, [chats]);
    if (patientIds.length) await q(`delete from patients where id = any($1::uuid[])`, [patientIds]);
    if (staffId) {
      await q(`delete from user_notifications where user_id = $1`, [staffId]);
      await q(`delete from notification_recipients where user_id = $1`, [staffId]);
      await q(`delete from users where id = $1`, [staffId]);
    }
    if (missionId) await q(`delete from missions where id = $1`, [missionId]);
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  describe("who may call", () => {
    test("no session: 401 on every write; another origin or none: 403, nothing written", async () => {
      expect((await patchMe(null, { city: "X" })).status).toBe(401);
      expect((await addItem(null, { kind: "allergy", text: "X" })).status).toBe(401);
      expect((await patchItem(null, A.items.allergy, { text: "X" })).status).toBe(401);
      for (const o of [null, "https://elsewhere.example"]) {
        expect((await patchMe(A, { city: "X" }, o)).status).toBe(403);
        expect((await addItem(A, { kind: "allergy", text: "X" }, o)).status).toBe(403);
        expect((await patchItem(A, A.items.allergy, { text: "X" }, o)).status).toBe(403);
      }
      expect(await changesOf(A.id)).toEqual([]);
      expect((await patientRow(A.id))[0]!.city).toBe("City A");
    });
  });

  describe("details", () => {
    test("phone and city change at once, as the patient, via the portal; the phone keeps its other keys", async () => {
      const res = await patchMe(A, { phone: "+962 79 123 4567", city: "Irbid" });
      expect(res.status).toBe(200);
      const me = (await res.json()) as { details: Json };
      expect(me.details).toMatchObject({ phone: "+962 791234567", city: "Irbid", firstName: "TestA" });
      const [row] = await patientRow(A.id);
      expect(row!.phone).toEqual({ countryCode: "+962", phoneNumber: "791234567", telegramChatId: A.chat });
      const changes = await changesOf(A.id);
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({ actor: "patient", via: "portal", actor_user_id: null, target: "patient", action: "update" });
      expect((changes[0]!.changes as { field: string }[]).map((c) => c.field).sort()).toEqual(["city", "phone"]);
    });

    test("the same values again change nothing and record nothing", async () => {
      const before = await patientRow(A.id);
      expect((await patchMe(A, { phone: "+962 791234567", city: "Irbid" })).status).toBe(200);
      expect(await patientRow(A.id)).toEqual(before);
      expect(await changesOf(A.id)).toHaveLength(1);
    });

    test("email, country and work; an empty text clears", async () => {
      const res = await patchMe(A, { email: "testa@example.test", country: "Jordan", occupation: "Teacher" });
      expect(res.status).toBe(200);
      expect((await patchMe(A, { occupation: "" })).status).toBe(200);
      const [row] = await patientRow(A.id);
      expect(row).toMatchObject({ email: "testa@example.test", country: "Jordan", occupation: null });
      const changes = await changesOf(A.id);
      expect(changes).toHaveLength(3);
      expect(changes.every((c) => c.actor === "patient" && c.via === "portal")).toBe(true);
    });

    test("name and date of birth go through the care team; errors come in the patient's language", async () => {
      const before = await patientRow(B.id);
      const name = await patchMe(B, { firstName: "Someone", dob: "2000-01-01" });
      expect(name.status).toBe(400);
      expect(await name.json()).toEqual({
        code: "bad_request",
        fields: { firstName: "Demander à l’équipe de modifier ceci", dob: "Demander à l’équipe de modifier ceci" },
      });
      const email = await patchMe(B, { email: "not-an-address", country: "Atlantis" });
      expect(email.status).toBe(400);
      expect(((await email.json()) as { fields: Json }).fields).toEqual({
        email: "Ceci ne ressemble pas à une adresse e-mail.",
        country: "Choisissez un pays dans la liste.",
      });
      expect(await patientRow(B.id)).toEqual(before);
      expect(await changesOf(B.id)).toEqual([]);
    });
  });

  describe("allergies and medicines", () => {
    let addedAllergy = "";
    let addedMedicine = "";

    test("add an allergy and a medicine: source patient, recorded as created by the patient", async () => {
      const a = await addItem(A, { kind: "allergy", text: "Peanuts", reaction: "Swelling" });
      expect(a.status).toBe(200);
      const { item } = (await a.json()) as { item: Json };
      expect(item).toMatchObject({ kind: "allergy", text: "Peanuts", reaction: "Swelling", fromPatient: true, status: "active" });
      addedAllergy = item.id as string;
      const m = await addItem(A, { kind: "medication", text: "Vitamin D", doseText: "1 a day" });
      expect(m.status).toBe(200);
      addedMedicine = ((await m.json()) as { item: Json }).item.id as string;
      const rows = await q<Json>(`select id, source, recorded_by_id from patient_list_items where id = any($1::uuid[])`, [[addedAllergy, addedMedicine]]);
      expect(rows.map((r) => [r.source, r.recorded_by_id])).toEqual([
        ["patient", null],
        ["patient", null],
      ]);
      for (const id of [addedAllergy, addedMedicine]) {
        const created = await history.listChartChanges(appDb, A.id, { target: id });
        expect(created.map((c) => [c.action, c.actor, c.via, c.actorRole])).toEqual([["create", "patient", "portal", null]]);
      }
    });

    test("change a medicine's dose and an allergy's name and reaction", async () => {
      const dose = await patchItem(A, A.items.medication, { doseText: "1000 mg" });
      expect(dose.status).toBe(200);
      expect(((await dose.json()) as { item: Json }).item).toMatchObject({ doseText: "1000 mg", fromPatient: false });
      const allergy = await patchItem(A, A.items.allergy, { text: "Amoxicillin", reaction: "Hives" });
      expect(allergy.status).toBe(200);
      const [doseChange] = await history.listChartChanges(appDb, A.id, { target: A.items.medication });
      expect(doseChange).toMatchObject({ actor: "patient", via: "portal", action: "update", actorName: null });
      expect(doseChange!.changes).toEqual([{ field: "doseText", before: "500 mg", after: "1000 mg" }]);
      const [allergyChange] = await history.listChartChanges(appDb, A.id, { target: A.items.allergy });
      expect(allergyChange!.changes).toEqual([
        { field: "text", before: "Penicillin A", after: "Amoxicillin" },
        { field: "reaction", before: "Rash", after: "Hives" },
      ]);
    });

    test("stop a medicine: inactive, ended today, recorded; it leaves My health", async () => {
      const res = await patchItem(A, addedMedicine, { status: "inactive" });
      expect(res.status).toBe(200);
      const [row] = await q<Json>(`select status, end_date::text as end_date from patient_list_items where id = $1`, [addedMedicine]);
      expect(row!.status).toBe("inactive");
      expect(row!.end_date).toBe(new Date().toISOString().slice(0, 10));
      const [stop] = await history.listChartChanges(appDb, A.id, { target: addedMedicine });
      expect(stop).toMatchObject({ actor: "patient", via: "portal", action: "update" });
      expect((stop!.changes as { field: string }[]).map((c) => c.field).sort()).toEqual(["endDate", "status"]);
      const { portalHealth } = await import("./documents");
      const health = await portalHealth({ patientId: A.id, language: null });
      expect(health.medications.map((i) => i.id)).not.toContain(addedMedicine);
    });

    test("remove an allergy: 202, the allergy stays, nothing recorded, one message from the patient", async () => {
      const recorded = (await changesOf(A.id)).length;
      const first = await patchItem(A, addedAllergy, { status: "inactive" });
      expect(first.status).toBe(202);
      expect(await first.json()).toEqual({ request: "sent_to_care_team" });
      // A double tap stores one message.
      expect((await patchItem(A, addedAllergy, { status: "inactive" })).status).toBe(202);
      const [row] = await q<Json>(`select status from patient_list_items where id = $1`, [addedAllergy]);
      expect(row!.status).toBe("active");
      expect(await changesOf(A.id)).toHaveLength(recorded);
      const messages = await messagesOf(A.chat);
      expect(messages.map((m) => [m.text, m.sender, m.via])).toEqual([["I'm not allergic to Peanuts any more.", "patient", "portal"]]);
      // The care team sees it as unread in the chat.
      const [thread] = await q<{ unread_count: number }>(`select unread_count from telegram_threads where chat_id = $1`, [A.chat]);
      expect(thread!.unread_count).toBe(1);
    });

    test("problems, 'no known allergies', inactive items and refusals of field kinds", async () => {
      const before = { a: await rowsOf(A.id), b: await rowsOf(B.id) };
      expect((await patchItem(A, A.items.problem, { text: "x" })).status).toBe(404);
      expect((await patchItem(A, A.items.problem, { status: "inactive" })).status).toBe(404);
      expect((await patchItem(B, B.items.nka!, { status: "inactive" })).status).toBe(404);
      expect((await patchItem(B, B.items.nka!, { text: "x" })).status).toBe(404);
      expect((await patchItem(A, addedMedicine, { doseText: "x" })).status).toBe(404);
      const wrongField = await patchItem(A, A.items.allergy, { doseText: "1 a day" });
      expect(wrongField.status).toBe(400);
      expect(((await wrongField.json()) as { fields: Json }).fields.doseText).toBe(
        "This can't be changed here. Please ask your care team in a message.",
      );
      expect((await addItem(A, { kind: "problem", text: "x" })).status).toBe(400);
      expect((await addItem(B, { kind: "allergy", text: "" })).status).toBe(400);
      expect(await rowsOf(A.id)).toEqual(before.a);
      expect(await rowsOf(B.id)).toEqual(before.b);
    });
  });

  describe("only the signed-in patient's rows", () => {
    test("A naming B's items gets the same 404 as an unknown id; B's rows, record and chat stay as they were", async () => {
      const before = { rows: await rowsOf(B.id), patient: await patientRow(B.id), changes: await changesOf(B.id), messages: await messagesOf(B.chat) };
      for (const id of [B.items.allergy, B.items.medication, B.items.problem, B.items.nka!, crypto.randomUUID(), "not-an-id", "' or 1=1 --"]) {
        for (const body of [{ text: "Taken over" }, { status: "inactive" }, { doseText: "9 mg" }, { reaction: "x" }]) {
          const res = await patchItem(A, id, body);
          expect([400, 404]).toContain(res.status);
          if (res.status === 404) expect(await res.json()).toEqual({ code: "not_found" });
        }
      }
      // A can't create a row with an id of its choosing (B's or new): the id field is refused.
      const withId = await addItem(A, { kind: "allergy", text: "x", id: B.items.allergy });
      expect(withId.status).toBe(400);
      // PATCH /me never takes a patient id: it writes the session's patient only.
      expect((await patchMe(A, { patientId: B.id, city: "Elsewhere" })).status).toBe(400);
      expect(await rowsOf(B.id)).toEqual(before.rows);
      expect(await patientRow(B.id)).toEqual(before.patient);
      expect(await changesOf(B.id)).toEqual(before.changes);
      expect(await messagesOf(B.chat)).toEqual(before.messages);
    });
  });

  describe("the care team is told", () => {
    test("one notice for A's burst of edits, without values, to the care team; none for B", async () => {
      const notices = await noticesOf(A.id);
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({ message: "TE updated their details in the portal", type: "patient_update", category: "patient_action" });
      for (const value of ["Irbid", "962", "Peanuts", "1000", "Amoxicillin"]) expect(notices[0]!.message).not.toContain(value);
      const recipients = await q<{ user_id: string }>(`select user_id from user_notifications where notification_id = $1`, [notices[0]!.id]);
      expect(recipients.map((r) => r.user_id)).toEqual([staffId]);
      expect(await noticesOf(B.id)).toEqual([]);
    });

    test("ten minutes after the last notice the next edit tells them again", async () => {
      const later = new Date(Date.now() + 5 * 60_000);
      expect(await writes.tellCareTeamAboutEdit(A.id, "allergies", later)).toBe(false);
      const muchLater = new Date(Date.now() + 11 * 60_000);
      expect(await writes.tellCareTeamAboutEdit(A.id, "allergies", muchLater)).toBe(true);
      const notices = await noticesOf(A.id);
      expect(notices.map((n) => n.message)).toEqual([
        "TE updated their details in the portal",
        "TE updated their allergies in the portal",
      ]);
    });
  });

  describe("History names the patient for every kind of edit", () => {
    test("details, add allergy, add medicine, change allergy, change dose, stop medicine: all actor patient via portal", async () => {
      const all = await history.listChartChanges(appDb, A.id);
      expect(all.length).toBeGreaterThanOrEqual(8);
      for (const c of all) {
        expect([c.actor, c.via, c.actorName, c.actorRole]).toEqual(["patient", "portal", null, null]);
      }
      const kinds = new Set(all.map((c) => `${c.target}:${c.itemKind ?? "-"}:${c.action}`));
      for (const kind of ["patient:-:update", "list_item:allergy:create", "list_item:medication:create", "list_item:allergy:update", "list_item:medication:update"]) {
        expect(kinds.has(kind), kind).toBe(true);
      }
      // The stop is a medicine update that changed the status.
      expect(all.some((c) => c.itemKind === "medication" && c.changes.some((f) => f.field === "status" && f.after === "inactive"))).toBe(true);
    });
  });
});
