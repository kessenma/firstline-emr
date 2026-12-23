// apps/web/lib/portal/settings.db.test.ts
//
// The portal settings, the staff channel answer and the portal path of deliverToPatient()
// against a real Postgres (docs/features/patient-portal/phases/4-settings-and-channel.md):
// saves upsert and read back, a mode that takes patients out of the portal ends their sign-ins
// in the same save (D26), deleting a mission forgets its notice texts, and a staff message to a
// portal patient is stored and noted with no request to anyone.
//
// Runs only when PORTAL_SETTINGS_DATABASE_URL points at a throwaway copy of a database built
// with `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It writes to
// that database and ends the app's connection pool.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";

const url = process.env.PORTAL_SETTINGS_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("portal settings on a migrated, seeded database", () => {
  let pool: Pool;
  let settings: typeof import("./settings");
  let channel: typeof import("./channel");
  let via: typeof import("./messageVia");
  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  let missionId = "";
  let patientId = "";
  let chatId = "";
  let loosePatientId = "";
  let sessionNo = 0;

  /** A live portal sign-in for a patient (made-up hash, no cookie anywhere). */
  const signIn = async (id: string, chat: string) => {
    sessionNo += 1;
    const [row] = await q<{ id: string }>(
      `insert into portal_sessions (token_hash, patient_id, chat_id, device_label, idle_minutes, expires_at)
       values ($1, $2, $3, 'Made-up browser', 30, now() + interval '1 hour') returning id`,
      [`made-up-session-hash-${sessionNo}`, id, chat],
    );
    return row.id;
  };
  const sessionState = async (id: string) =>
    (await q<{ ended: boolean; reason: string | null }>(
      "select ended_at is not null as ended, end_reason as reason from portal_sessions where id = $1",
      [id],
    ))[0];

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    settings = await import("./settings");
    channel = await import("./channel");
    via = await import("./messageVia");
    // Back to a fresh install's portal state: the demo seed puts one mission on the portal.
    await q("delete from portal_patient_state");
    await q("delete from portal_mission_settings");
    await q(
      `update portal_settings set default_mode = 'telegram', idle_minutes = 30, max_hours = 12,
         notice_choice = 'plain', notice_based_on = null where id = 'org'`,
    );
    // A patient whose chat holds no portal messages (the seed's portal patient has some).
    const [p] = await q<{ id: string; mission_id: string; telegram_chat_id: string }>(
      `select id, mission_id, telegram_chat_id from patients
        where mission_id is not null and coalesce(btrim(telegram_chat_id), '') <> ''
          and not exists (
            select 1 from telegram_threads t
              join telegram_messages m on m.thread_id = t.id
              join portal_message_meta mm on mm.message_id = m.id
             where t.chat_id = patients.telegram_chat_id)
        order by id limit 1`,
    );
    patientId = p.id;
    missionId = p.mission_id;
    chatId = p.telegram_chat_id;
    // A patient without a mission, made from another seeded one for this test.
    const [other] = await q<{ id: string }>(
      `select id from patients where coalesce(btrim(telegram_chat_id), '') <> '' and id <> $1 order by id limit 1`,
      [patientId],
    );
    loosePatientId = other.id;
    await q("update patients set mission_id = null where id = $1", [loosePatientId]);
  });

  afterAll(async () => {
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("before any save: Telegram everywhere, the migration's organization row", async () => {
    expect(await settings.readOrgSettings()).toMatchObject({
      defaultMode: "telegram",
      idleMinutes: 30,
      maxHours: 12,
      noticeChoice: "plain",
      noticeBasedOn: null,
    });
    const mission = await settings.readMissionSettings(missionId);
    expect(mission).toMatchObject({ missionId, mode: "telegram", idleMinutes: null, maxHours: null, noticeChoice: null });
    expect(mission!.linkedPatients).toBeGreaterThan(0);
    expect(typeof mission!.country).toBe("string");
    expect(await settings.readMissionSettings("00000000-0000-4000-8000-000000000000")).toBeNull();
    expect((await channel.readStaffChannel(patientId)).channel).toBe("telegram");
  });

  test("a mission save upserts, reads back, and moving into the portal ends nobody's sign-in", async () => {
    const session = await signIn(patientId, chatId);
    const saved = await settings.saveMissionSettings(missionId, { mode: "portal", idleMinutes: 15 }, null);
    expect(saved!.settings).toMatchObject({ mode: "portal", idleMinutes: 15, maxHours: null });
    expect(saved!.outcome.endedSessions).toBe(0);
    expect(await settings.readMissionSettings(missionId)).toMatchObject({ mode: "portal", idleMinutes: 15 });
    expect(await sessionState(session)).toEqual({ ended: false, reason: null });
    // A field left out keeps its value.
    await settings.saveMissionSettings(missionId, { maxHours: 4 }, null);
    expect(await settings.readMissionSettings(missionId)).toMatchObject({ mode: "portal", idleMinutes: 15, maxHours: 4 });
    expect(await channel.readStaffChannel(patientId)).toMatchObject({ channel: "portal", mode: "portal" });
  });

  test("portal → chooser keeps sign-ins; chooser → Telegram ends them (mode_changed)", async () => {
    const session = await signIn(patientId, chatId);
    expect((await settings.saveMissionSettings(missionId, { mode: "chooser" }, null))!.outcome.endedSessions).toBe(0);
    expect(await sessionState(session)).toEqual({ ended: false, reason: null });
    const back = await settings.saveMissionSettings(missionId, { mode: "telegram" }, null);
    expect(back!.outcome.endedSessions).toBeGreaterThanOrEqual(1);
    expect(await sessionState(session)).toEqual({ ended: true, reason: "mode_changed" });
    const live = await q("select id from portal_sessions where patient_id = $1 and ended_at is null", [patientId]);
    expect(live).toEqual([]);
  });

  test("the organization default applies to patients without a mission, and its save ends theirs", async () => {
    const loose = await signIn(loosePatientId, "900000777");
    const missionPatient = await signIn(patientId, chatId);
    await settings.saveMissionSettings(missionId, { mode: "portal" }, null);
    await settings.saveOrgSettings({ defaultMode: "portal", idleMinutes: 60 }, null);
    expect(await settings.readOrgSettings()).toMatchObject({ defaultMode: "portal", idleMinutes: 60, maxHours: 12 });
    expect((await channel.readStaffChannel(loosePatientId)).mode).toBe("portal");
    const { outcome } = await settings.saveOrgSettings({ defaultMode: "telegram" }, null);
    expect(outcome.endedSessions).toBe(1);
    expect(await sessionState(loose)).toEqual({ ended: true, reason: "mode_changed" });
    // The mission's own patient follows the mission, not the default.
    expect(await sessionState(missionPatient)).toEqual({ ended: false, reason: null });
  });

  test("the portal path stores the message and notes it, with no request anywhere", async () => {
    const realFetch = globalThis.fetch;
    const requests: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requests.push(String(input instanceof Request ? input.url : input));
      return Response.json({ ok: true });
    }) as typeof fetch;
    const token = process.env.TELEGRAM_BOT_TOKEN;
    process.env.TELEGRAM_BOT_TOKEN = "1:made-up";
    try {
      const { deliverToPatient } = await import("@/lib/patient-channel/deliver");
      const result = await deliverToPatient({
        chatId,
        patientId,
        sender: { name: "Made-up Doctor", id: null },
        delivery: { kind: "text", text: "Made-up reply for the portal.", signatureMode: "separate", followUps: ["123456"] },
      });
      expect(result.channel).toBe("portal");
      expect(requests).toEqual([]);
      const rows = await q<{ text: string; via: string }>(
        `select m.text, mm.via from telegram_messages m
           join telegram_threads t on t.id = m.thread_id
           join portal_message_meta mm on mm.message_id = m.id
          where t.chat_id = $1 order by m.timestamp, m.text`,
        [chatId],
      );
      expect(rows.map((r) => [r.text, r.via])).toEqual([
        ["Made-up reply for the portal.", "staff_portal"],
        ["123456", "staff_portal"],
        ["-- Made-up Doctor", "staff_portal"],
      ]);
    } finally {
      globalThis.fetch = realFetch;
      if (token === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = token;
    }
  });

  test("a message the portal patient wrote in Telegram is marked; a Telegram patient's isn't", async () => {
    const [thread] = await q<{ id: string }>("select id from telegram_threads where chat_id = $1", [chatId]);
    const [msg] = await q<{ id: string }>(
      `insert into telegram_messages (id, thread_id, text, sender, timestamp, type)
       values (gen_random_uuid(), $1, 'Made-up patient text', 'patient', now(), 'text') returning id`,
      [thread.id],
    );
    await via.markSentOnTelegram(patientId, msg.id);
    expect((await channel.readStaffChannel(patientId)).sentOnTelegram).toEqual([msg.id]);
    await settings.saveMissionSettings(missionId, { mode: "telegram" }, null);
    const [msg2] = await q<{ id: string }>(
      `insert into telegram_messages (id, thread_id, text, sender, timestamp, type)
       values (gen_random_uuid(), $1, 'Made-up second text', 'patient', now(), 'text') returning id`,
      [thread.id],
    );
    await via.markSentOnTelegram(patientId, msg2.id);
    // The earlier mark stays (it says how that message came in); the new one isn't marked.
    expect((await channel.readStaffChannel(patientId)).sentOnTelegram).toEqual([msg.id]);
  });

  test("deleting a mission forgets its notice texts and ends its patients' sign-ins", async () => {
    await settings.saveMissionSettings(missionId, { mode: "portal" }, null);
    const session = await signIn(patientId, chatId);
    await q(
      `insert into portal_notice_texts (scope_key, language, text) values ($1, 'English', 'Made-up text from {clinic}.'),
              ('org', 'English', 'Made-up organization text.')`,
      [missionId],
    );
    const outcome = await settings.forgetMissionPortal(missionId);
    expect(outcome.endedSessions).toBe(1);
    expect(await sessionState(session)).toEqual({ ended: true, reason: "mode_changed" });
    expect(await q("select scope_key from portal_notice_texts order by scope_key")).toEqual([{ scope_key: "org" }]);
  });
});
