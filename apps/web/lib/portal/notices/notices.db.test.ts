// apps/web/lib/portal/notices/notices.db.test.ts
//
// The portal notices on the real tables (docs/features/patient-portal/phases/6-doorbell-and-
// notices.md): the doorbell queue's upsert, the claim with its patient facts, what a finished
// notice stores, a whole tick with a fake sender, leaving the portal (skip + mode-change notice),
// mission invites, the reply to a Telegram message (once per 10 minutes), the notice texts.
//
// Runs only when PORTAL_TEST_DATABASE_URL points at a scratch database built with
// `bun scripts/check-migrations.ts --apply`. It makes its own missions and made-up patients and
// deletes them at the end; the organization's notice setting is put back as it was. Run it in its
// own `bun test` process: it ends the app's connection pool when it finishes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";

const url = process.env.PORTAL_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("portal notices on the real tables", () => {
  let pool: Pool;
  let store: typeof import("./store");
  let queue: typeof import("./queue");
  let tick: typeof import("./tick");
  let noticeTexts: typeof import("./noticeTexts");
  let settings: typeof import("@/lib/portal/settings");
  let reply: typeof import("@/lib/portal/bot/telegramReply");

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  const run = crypto.randomUUID().slice(0, 8);
  const missions: string[] = [];
  const patientIds: string[] = [];
  const chats: string[] = [];
  let chatSeq = 0;
  const newChat = () => {
    const chat = `6${String(parseInt(run, 16) % 1e8).padStart(8, "0")}${String(chatSeq++).padStart(3, "0")}`;
    chats.push(chat);
    return chat;
  };
  let orgBefore: { notice_choice: string; notice_based_on: string | null } | undefined;
  let orgTextsBefore: { language: string; text: string }[] = [];

  async function newMission(mode: "telegram" | "portal" | "chooser") {
    const [m] = await q<{ id: string }>(`insert into missions (name, country) values ($1, 'Testland') returning id`, [
      `Notices test ${run} ${missions.length}`,
    ]);
    missions.push(m!.id);
    await q(`insert into portal_mission_settings (mission_id, mode) values ($1, $2)`, [m!.id, mode]);
    return m!.id;
  }

  async function newPatient(missionId: string, opts: { chat?: string | null; language?: string } = {}) {
    const chat = opts.chat === undefined ? newChat() : opts.chat;
    const [p] = await q<{ id: string }>(
      `insert into patients (first_name, last_name, language, mission_id, telegram_chat_id)
       values ('Test', $1, $2, $3, $4) returning id`,
      [`Notices ${run}`, opts.language ?? "English", missionId, chat],
    );
    patientIds.push(p!.id);
    return { id: p!.id, chat: chat! };
  }

  /** A staff message stored for the portal at `at` (thread, message, meta). */
  async function staffMessage(chat: string, patientId: string, at: Date) {
    const [t] = await q<{ id: string }>(
      `insert into telegram_threads (chat_id, patient_id) values ($1, $2)
       on conflict (chat_id) do update set patient_id = excluded.patient_id returning id`,
      [chat, patientId],
    );
    const [m] = await q<{ id: string }>(
      `insert into telegram_messages (thread_id, text, sender, timestamp) values ($1, 'made-up staff text', 'Staff', $2) returning id`,
      [t!.id, at],
    );
    await q(`insert into portal_message_meta (message_id, via) values ($1, 'staff_portal')`, [m!.id]);
  }

  const noticesOf = (patientId: string) =>
    q<{ kind: string; status: string; event_count: number; due_at: Date; error_code: string | null; attempts: number }>(
      `select kind, status, event_count, due_at, error_code, attempts from portal_notices where patient_id = $1 order by created_at, id`,
      [patientId],
    );

  let portalMission: string;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 10 });
    const { getPool } = await import("@/db/connection");
    const shared = getPool() as unknown as { ending?: boolean; ended?: boolean };
    if (shared.ending) {
      shared.ending = false;
      shared.ended = false;
    }
    store = await import("./store");
    queue = await import("./queue");
    tick = await import("./tick");
    noticeTexts = await import("./noticeTexts");
    settings = await import("@/lib/portal/settings");
    reply = await import("@/lib/portal/bot/telegramReply");
    [orgBefore] = await q(`select notice_choice, notice_based_on from portal_settings where id = 'org'`);
    orgTextsBefore = await q(`select language, text from portal_notice_texts where scope_key = 'org'`);
    portalMission = await newMission("portal");
  });

  afterAll(async () => {
    if (patientIds.length) await q(`delete from patients where id = any($1::uuid[])`, [patientIds]);
    if (chats.length) await q(`delete from telegram_threads where chat_id = any($1)`, [chats]);
    if (missions.length) {
      await q(`delete from portal_notice_texts where scope_key = any($1)`, [missions]);
      await q(`delete from missions where id = any($1::uuid[])`, [missions]);
    }
    await q(`delete from portal_notice_texts where scope_key = 'org'`);
    for (const t of orgTextsBefore) {
      await q(`insert into portal_notice_texts (scope_key, language, text) values ('org', $1, $2)`, [t.language, t.text]);
    }
    if (orgBefore) {
      await q(`update portal_settings set notice_choice = $1, notice_based_on = $2 where id = 'org'`, [
        orgBefore.notice_choice,
        orgBefore.notice_based_on,
      ]);
    }
    await pool.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("three staff messages: one pending doorbell, three events, due two minutes after the first", async () => {
    const p = await newPatient(portalMission);
    const t0 = new Date();
    expect(await queue.queueDoorbell(p.id, t0)).toBe("queued");
    expect(await queue.queueDoorbell(p.id, new Date(t0.getTime() + 5_000))).toBe("gathered");
    expect(await queue.queueDoorbell(p.id, new Date(t0.getTime() + 9_000))).toBe("gathered");
    const rows = await noticesOf(p.id);
    expect(rows.map((r) => [r.kind, r.status, r.event_count])).toEqual([["doorbell", "pending", 3]]);
    expect(rows[0]!.due_at.getTime()).toBe(t0.getTime() + 2 * 60_000);
    const noChat = await newPatient(portalMission, { chat: null });
    expect(await queue.queueDoorbell(noChat.id, t0)).toBe("no_chat");
  });

  test("the claim holds the notice and reads the patient's facts in one go", async () => {
    const p = await newPatient(portalMission, { language: "farsi" });
    const t0 = new Date(Date.now() - 10 * 60_000);
    await staffMessage(p.chat, p.id, new Date(t0.getTime() + 1_000));
    await q(`insert into portal_patient_state (patient_id, read_through, last_opened_at) values ($1, $2, $2)`, [p.id, t0]);
    await q(
      `insert into portal_sessions (token_hash, patient_id, chat_id, device_label, idle_minutes, expires_at, last_visible_at)
       values ($1, $2, $3, 'test device', 30, now() + interval '1 hour', now() - interval '30 seconds')`,
      [`test-${run}-${p.id}`, p.id, p.chat],
    );
    await store.pgNoticeStore.queueDoorbell(p.id, t0);
    const claimed = (await store.pgNoticeStore.claimDue(new Date(), 50)).find((c) => c.patientId === p.id)!;
    expect(claimed).toMatchObject({ kind: "doorbell", language: "Farsi", missionId: portalMission, mode: "portal" });
    expect(claimed.facts).toMatchObject({ chatId: p.chat, channel: "portal", mayUsePortal: true, doorbellState: "ok", sentLast24h: [] });
    expect(claimed.facts.newestStaffMessageAt!.getTime()).toBe(t0.getTime() + 1_000);
    expect(claimed.facts.readThrough!.getTime()).toBe(t0.getTime());
    expect(Date.now() - claimed.facts.lastVisibleAt!.getTime()).toBeLessThan(60_000);
    expect((await noticesOf(p.id))[0]!.status).toBe("sending");
    // A second claim doesn't take a held notice before its lease runs out.
    expect((await store.pgNoticeStore.claimDue(new Date(), 50)).some((c) => c.id === claimed.id)).toBe(false);
    // Put back while another doorbell started gathering: folded into it.
    await store.pgNoticeStore.queueDoorbell(p.id, new Date());
    await store.pgNoticeStore.finish(claimed, { status: "pending", dueAt: new Date(), code: null, attempted: false }, new Date());
    const rows = await noticesOf(p.id);
    expect(rows.map((r) => [r.status, r.event_count, r.error_code])).toEqual([
      ["skipped", 1, "merged"],
      ["pending", 2, null],
    ]);
  });

  test("a whole tick: due doorbells go once, through the sender, and the patient's state records it", async () => {
    const p = await newPatient(portalMission, { language: "Spanish" });
    await queue.queueDoorbell(p.id, new Date(Date.now() - 3 * 60_000));
    const sent: Array<{ chatId: string; text: string }> = [];
    tick.resetSweepClock();
    const answer = await tick.runPortalTick({
      send: async (chatId, notice) => {
        sent.push({ chatId, text: notice.text });
        return { ok: true, messageId: 31337 };
      },
      clinic: async () => "Hope Clinic",
    });
    expect(answer.state).toBe("on");
    expect(sent.filter((s) => s.chatId === p.chat).length).toBe(1);
    const [row] = await q<{ status: string; telegram_message_id: string; sent_at: Date | null }>(
      `select status, telegram_message_id, sent_at from portal_notices where patient_id = $1`,
      [p.id],
    );
    expect(row).toMatchObject({ status: "sent" });
    expect(Number(row!.telegram_message_id)).toBe(31337);
    const [state] = await q<{ last_doorbell_at: Date | null; doorbell_state: string }>(
      `select last_doorbell_at, doorbell_state from portal_patient_state where patient_id = $1`,
      [p.id],
    );
    expect(state!.doorbell_state).toBe("ok");
    expect(state!.last_doorbell_at).not.toBeNull();
    // A 403 marks the patient blocked.
    const b = await newPatient(portalMission);
    await queue.queueDoorbell(b.id, new Date(Date.now() - 3 * 60_000));
    await tick.runPortalTick({ send: async () => ({ ok: false, status: 403, retryAfterSec: null, code: "http_403" }), clinic: async () => "Hope Clinic" });
    expect((await noticesOf(b.id))[0]).toMatchObject({ status: "failed", error_code: "blocked", attempts: 1 });
    expect((await q<{ doorbell_state: string }>(`select doorbell_state from portal_patient_state where patient_id = $1`, [b.id]))[0]!.doorbell_state).toBe(
      "blocked",
    );
  });

  test("switching a mission back to Telegram skips waiting doorbells and queues one mode-change notice", async () => {
    const mission = await newMission("portal");
    const a = await newPatient(mission);
    const noChat = await newPatient(mission, { chat: null });
    const neverHeard = await newPatient(mission);
    // `a` heard of the portal: an invite went out before.
    await q(
      `insert into portal_notices (patient_id, chat_id, kind, status, due_at, first_event_at, created_at, sent_at)
       values ($1, $2, 'invite', 'sent', now() - interval '1 day', now() - interval '1 day', now() - interval '1 day', now() - interval '1 day')`,
      [a.id, a.chat],
    );
    await queue.queueDoorbell(a.id, new Date());
    await queue.queueNotice(a.id, "invite");
    const saved = await settings.saveMissionSettings(mission, { mode: "telegram" }, null);
    expect(saved!.outcome).toMatchObject({ skippedDoorbells: 2, modeChangedNotices: 1 });
    // Sorted: rows made within the same millisecond have no stable order.
    expect((await noticesOf(a.id)).map((r) => [r.kind, r.status, r.error_code]).sort()).toEqual([
      ["doorbell", "skipped", "left_portal"],
      ["invite", "sent", null],
      ["invite", "skipped", "left_portal"],
      ["mode_changed", "pending", null],
    ]);
    expect(await noticesOf(noChat.id)).toEqual([]);
    // A patient who never heard of the portal never left Telegram: no notice.
    expect(await noticesOf(neverHeard.id)).toEqual([]);
    // Once told, switching portal → Telegram again without new portal contact tells nobody again.
    await q(`update portal_notices set status = 'sent', sent_at = now() where patient_id = $1 and kind = 'mode_changed'`, [a.id]);
    await settings.saveMissionSettings(mission, { mode: "portal" }, null);
    expect((await settings.saveMissionSettings(mission, { mode: "telegram" }, null))!.outcome).toMatchObject({ modeChangedNotices: 0 });
  });

  test("invites: one per patient with Telegram, not again within a day, none on a Telegram mission", async () => {
    const mission = await newMission("chooser");
    const a = await newPatient(mission);
    const chose = await newPatient(mission);
    const blocked = await newPatient(mission);
    await newPatient(mission, { chat: null });
    await q(`insert into portal_patient_state (patient_id, channel_choice) values ($1, 'telegram')`, [chose.id]);
    await q(`insert into portal_patient_state (patient_id, doorbell_state) values ($1, 'blocked')`, [blocked.id]);
    expect(await queue.queueMissionInvites(mission)).toBe(1);
    expect((await noticesOf(a.id)).map((r) => r.kind)).toEqual(["invite"]);
    expect(await queue.queueMissionInvites(mission)).toBe(0);
    await q(`update portal_notices set status = 'sent', sent_at = now() where patient_id = $1`, [a.id]);
    expect(await queue.queueMissionInvites(mission)).toBe(0);
    expect(await queue.missionInviteCounts(mission)).toEqual({ queued: 0, sent: 1 });
    expect(await queue.queueMissionInvites(await newMission("telegram"))).toBeNull();
  });

  test("a portal patient writing in Telegram: the reply once per 10 minutes; a blocked state clears", async () => {
    const p = await newPatient(portalMission, { language: "French" });
    await q(`insert into portal_patient_state (patient_id, doorbell_state) values ($1, 'blocked')`, [p.id]);
    const first = await reply.portalReplyFor(p.id);
    expect(first?.text).toStartWith("Merci, nous avons bien reçu votre message.");
    expect(first?.callbackButtons).toEqual([[{ text: "Ouvrir mon portail", data: "pp:open" }]]);
    expect(await reply.portalReplyFor(p.id)).toBeUndefined();
    expect((await q<{ doorbell_state: string }>(`select doorbell_state from portal_patient_state where patient_id = $1`, [p.id]))[0]!.doorbell_state).toBe("ok");
    await q(`update portal_patient_state set portal_reply_at = now() - interval '11 minutes' where patient_id = $1`, [p.id]);
    expect(await reply.portalReplyFor(p.id)).toBeDefined();
    const telegramMission = await newMission("telegram");
    expect(await reply.portalReplyFor((await newPatient(telegramMission)).id)).toBeUndefined();
  });

  test("notice texts: a custom text in two languages, a mission following or owning, read back for the tick", async () => {
    const saved = await noticeTexts.saveNoticeTexts(
      "org",
      { choice: "custom", basedOn: "care_team", texts: { English: "{clinic} wrote to you.", Turkish: "{clinic} size yazdı." } },
      null,
    );
    expect(saved).toMatchObject({ choice: "custom", basedOn: "care_team", texts: { English: "{clinic} wrote to you.", Turkish: "{clinic} size yazdı." } });
    const mission = await newMission("portal");
    expect(await noticeTexts.readNoticeTexts(mission)).toMatchObject({ followsOrganization: true, choice: "custom", texts: {} });
    await noticeTexts.saveNoticeTexts(mission, { choice: "plain", basedOn: null }, null);
    const all = await noticeTexts.loadNoticeTextSettings();
    expect(all.org.texts).toEqual({ English: "{clinic} wrote to you.", Turkish: "{clinic} size yazdı." });
    expect(all.missions.get(mission)).toMatchObject({ choice: "plain" });
    // Saving again replaces every language: Turkish left out is gone.
    await noticeTexts.saveNoticeTexts("org", { choice: "custom", basedOn: "care_team", texts: { English: "{clinic} wrote to you." } }, null);
    expect((await noticeTexts.readNoticeTexts("org"))!.texts).toEqual({ English: "{clinic} wrote to you." });
    await noticeTexts.saveNoticeTexts(mission, { choice: null, basedOn: null }, null);
    expect((await noticeTexts.readNoticeTexts(mission))!.followsOrganization).toBe(true);
    expect(await noticeTexts.readNoticeTexts("0f0f0f0f-0000-4000-8000-00000000000f")).toBeNull();
  });

  test("the cleanup deletes finished notices older than 30 days, nothing else", async () => {
    const p = await newPatient(portalMission);
    await q(
      `insert into portal_notices (patient_id, chat_id, kind, status, due_at, created_at)
       values ($1, $2, 'doorbell', 'sent', now() - interval '40 days', now() - interval '40 days'),
              ($1, $2, 'doorbell', 'pending', now() + interval '1 day', now() - interval '40 days')`,
      [p.id, p.chat],
    );
    expect(await tick.sweepOldNotices()).toBeGreaterThanOrEqual(1);
    expect((await noticesOf(p.id)).map((r) => r.status)).toEqual(["pending"]);
  });
});
