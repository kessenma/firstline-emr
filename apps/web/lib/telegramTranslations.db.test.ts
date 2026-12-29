// Saving a translation on a chat's message, against a real Postgres: a save that changes
// nothing writes nothing. A written telegram_messages row is synced again to every phone, so
// re-sending a translation already stored must leave the row and its updated_at alone (and the
// thread's list too). The unit half is
// app/api/telegram-thread/[telegramChatId]/update-translations/updateTranslations.test.ts.
//
// Runs only when TELEGRAM_TRANSLATIONS_TEST_DATABASE_URL points at a scratch database built
// with `bun scripts/check-migrations.ts --apply`. It adds one thread of its own and removes it,
// and ends the app's connection pool when it finishes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

const url = process.env.TELEGRAM_TRANSLATIONS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("saving translations on a scratch database", () => {
  let pool: Pool;
  const chatId = `9${Date.now()}`;
  const threadId = randomUUID();
  const msgA = randomUUID();
  const msgB = randomUUID();
  const past = "2026-01-01T00:00:00.000Z";

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];
  const apply = async (items: unknown[]) => {
    const { applyMessageTranslations } = await import("./telegram-db-helpers");
    return applyMessageTranslations(chatId, items as never);
  };
  const thread = async () =>
    (await q<{ updated_at: Date; messages: Array<Record<string, unknown>> }>(
      "select updated_at, messages from telegram_threads where id = $1",
      [threadId],
    ))[0];
  const row = async (id: string) =>
    (await q<{ updated_at: Date | null; translated_text: string | null; is_translated: boolean }>(
      "select updated_at, translated_text, is_translated from telegram_messages where id = $1",
      [id],
    ))[0];
  /** Put every updated_at back in the past, so a write shows as a moved timestamp. */
  const settle = async () => {
    await q("update telegram_threads set updated_at = $1 where id = $2", [past, threadId]);
    await q("update telegram_messages set updated_at = $1 where thread_id = $2", [past, threadId]);
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 });
    const list = [msgA, msgB].map((id, i) => ({
      id,
      text: i === 0 ? "مرحبا" : "شكرا",
      sender: "Patient",
      senderId: null,
      timestamp: `2026-01-05T09:0${i}:00.000Z`,
      type: "text",
    }));
    await q("insert into telegram_threads (id, chat_id, messages) values ($1, $2, $3::json)", [
      threadId,
      chatId,
      JSON.stringify(list),
    ]);
    for (const m of list) {
      await q("insert into telegram_messages (id, thread_id, text, sender) values ($1, $2, $3, $4)", [
        m.id,
        threadId,
        m.text,
        m.sender,
      ]);
    }
  });

  afterAll(async () => {
    await q("delete from telegram_threads where id = $1", [threadId]).catch(() => {});
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("a new translation is written to the list and to the row", async () => {
    await settle();
    const res = await apply([{ id: msgA, translatedText: "Hello", isTranslated: true, showTranslated: true }]);

    expect(res).toEqual({ storedIds: [msgA], unknownIds: [] });
    const t = await thread();
    expect(t.updated_at.toISOString()).not.toBe(past);
    expect(t.messages[0]).toMatchObject({ translatedText: "Hello", isTranslated: true, showTranslated: true });
    const r = await row(msgA);
    expect(r).toMatchObject({ translated_text: "Hello", is_translated: true });
    expect(r.updated_at?.toISOString()).not.toBe(past);
    // The other message is untouched.
    expect((await row(msgB)).updated_at?.toISOString()).toBe(past);
  });

  test("sending the same translation again writes nothing: no updated_at moves", async () => {
    await settle();
    const before = await thread();
    const res = await apply([{ id: msgA, translatedText: "Hello", isTranslated: true, showTranslated: true }]);

    expect(res).toEqual({ storedIds: [msgA], unknownIds: [] });
    const after = await thread();
    expect(after.updated_at.toISOString()).toBe(past);
    expect(after.messages).toEqual(before.messages);
    expect((await row(msgA)).updated_at?.toISOString()).toBe(past);
  });

  test("only the shown mark changed: the list is written, the row is not", async () => {
    await settle();
    await apply([{ id: msgA, translatedText: "Hello", isTranslated: true, showTranslated: false }]);

    const t = await thread();
    expect(t.updated_at.toISOString()).not.toBe(past);
    expect(t.messages[0]).toMatchObject({ translatedText: "Hello", showTranslated: false });
    expect((await row(msgA)).updated_at?.toISOString()).toBe(past);
  });

  test("an earlier phone build's save (no marks) of a translation the row already holds leaves the row alone", async () => {
    await settle();
    // The list entry differs (its marks are dropped), the row's text and mark do not.
    await apply([{ id: msgA, translatedText: "Hello" }]);

    expect((await thread()).updated_at.toISOString()).not.toBe(past);
    const r = await row(msgA);
    expect(r).toMatchObject({ translated_text: "Hello", is_translated: true });
    expect(r.updated_at?.toISOString()).toBe(past);
  });

  test("a changed text is written to both; the later save wins", async () => {
    await settle();
    await apply([{ id: msgA, translatedText: "Hi there", isTranslated: true, showTranslated: true }]);

    expect((await thread()).messages[0]).toMatchObject({ translatedText: "Hi there" });
    const r = await row(msgA);
    expect(r.translated_text).toBe("Hi there");
    expect(r.updated_at?.toISOString()).not.toBe(past);
  });
});
