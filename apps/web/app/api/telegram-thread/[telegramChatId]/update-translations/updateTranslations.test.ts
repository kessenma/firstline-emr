// Saving translations on a patient chat's messages:
// PATCH /api/telegram-thread/<chat>/update-translations.
//
// The route answered "updatedCount: <number of items sent>" whatever it stored. An item that
// named its message another way than `id` (the phone did), or named a message the thread does
// not have, was counted as saved and stored nowhere. Now the route says what it stored.
//
// No database: "@/db" is a recorder that holds one thread with two messages.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";
import { updateTranslationsBody } from "@firstline/shared/messaging";

const CHAT = "900000201";
const messages = [
  { id: "m-1", text: "مرحبا", sender: "Patient", timestamp: "2026-01-05T09:00:00.000Z", type: "text" },
  { id: "m-2", text: "شكرا", sender: "Patient", timestamp: "2026-01-05T09:05:00.000Z", type: "text" },
];

const fake = routeDb({
  answer(table, params) {
    // An unlinked chat: any signed-in staff member may open it.
    if (table === "telegram_threads" && params.includes(CHAT)) {
      return [{ id: "t1", chatId: CHAT, patientId: null, participants: [], messages }];
    }
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ({
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-000000000001",
  email: "d1@example.test",
  firstName: "Made",
  lastName: "Up",
  accountType: CLINICIAN,
  isAdmin: false,
  doctorSpecialty: ["Orthopedics"],
}));
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, warn: console.warn, error: console.error, info: console.info };
beforeAll(() => {
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
  console.info = () => {};
});
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

async function save(body: unknown, chat = CHAT) {
  fake.reset();
  const { PATCH } = await import("@/app/api/telegram-thread/[telegramChatId]/update-translations/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest(`http://localhost:3456/api/telegram-thread/${chat}/update-translations`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  } as never);
  const res: Response = await PATCH(req, { params: Promise.resolve({ telegramChatId: chat }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** The message lists written to the thread by the last request. */
const writtenLists = () =>
  fake.writes
    .filter((w) => w.op === "update" && w.table === "telegram_threads")
    .map((w) => (w.values as { messages: Array<Record<string, unknown>> }).messages);

/** Updates of message rows in telegram_messages (the table phones read through sync). */
const messageRowWrites = () => fake.writes.filter((w) => w.op === "update" && w.table === "telegram_messages");

describe("the translation also reaches the column phones sync", () => {
  test("a stored translation is written to its message's row in telegram_messages", async () => {
    await save(updateTranslationsBody([{ id: "m-1", translatedText: "Hello" }]));

    const rows = messageRowWrites();
    expect(rows).toHaveLength(1);
    expect(rows[0].values).toMatchObject({ translatedText: "Hello", isTranslated: true });
    // Only that message of that thread.
    expect(rows[0].params).toEqual(expect.arrayContaining(["t1", "m-1"]));
  });

  test("one row per stored message, none for an id the chat does not have", async () => {
    await save(
      updateTranslationsBody([
        { id: "m-1", translatedText: "Hello" },
        { id: "m-2", translatedText: "Thanks" },
        { id: "m-9", translatedText: "Nobody" },
      ]),
    );

    const rows = messageRowWrites();
    expect(rows.map((w) => (w.values as { translatedText: string }).translatedText).sort()).toEqual(["Hello", "Thanks"]);
    expect(rows.some((w) => w.params.includes("m-9"))).toBe(false);
  });
});

describe("saving translations on a chat's messages", () => {
  test("a body from the shared definition is stored on its message and counted", async () => {
    const res = await save(updateTranslationsBody([{ id: "m-1", translatedText: "Hello" }]));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, updatedCount: 1, unknownIds: [] });
    expect(writtenLists()).toEqual([
      [{ ...messages[0], translatedText: "Hello", isTranslated: true, showTranslated: true }, messages[1]],
    ]);
  });

  test("an id no message of the chat has is not counted, is named in the answer, and nothing is written", async () => {
    const res = await save(updateTranslationsBody([{ id: "m-9", translatedText: "Hello" }]));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: false, updatedCount: 0, unknownIds: ["m-9"] });
    expect(fake.writes).toEqual([]);
  });

  test("known and unknown together: the known one is stored, the count is one", async () => {
    const res = await save(
      updateTranslationsBody([
        { id: "m-2", translatedText: "Thanks" },
        { id: "m-9", translatedText: "Hello" },
      ]),
    );

    expect(res.body).toEqual({ success: true, updatedCount: 1, unknownIds: ["m-9"] });
    expect(writtenLists()).toEqual([
      [messages[0], { ...messages[1], translatedText: "Thanks", isTranslated: true, showTranslated: true }],
    ]);
  });

  test("the body the phone used to send (messages named messageId) is refused, not reported as saved", async () => {
    const res = await save({ translations: [{ messageId: "m-1", translatedText: "Hello" }] });

    expect(res.status).toBe(400);
    expect(res.body.updatedCount).toBeUndefined();
    expect(typeof res.body.error).toBe("string");
    expect(fake.writes).toEqual([]);
  });

  test("one item without an id refuses the whole request: nothing is half saved", async () => {
    const res = await save({
      translations: [
        { id: "m-1", translatedText: "Hello", isTranslated: true, showTranslated: true },
        { translatedText: "No message named" },
      ],
    });

    expect(res.status).toBe(400);
    expect(fake.writes).toEqual([]);
  });

  test("no list, or an empty one, is refused as before", async () => {
    expect((await save({})).status).toBe(400);
    expect((await save({ translations: [] })).status).toBe(400);
  });

  test("a chat that does not exist: 404 as before", async () => {
    const res = await save(updateTranslationsBody([{ id: "m-1", translatedText: "Hello" }]), "900000299");
    expect(res.status).toBe(404);
    expect(fake.writes).toEqual([]);
  });
});
