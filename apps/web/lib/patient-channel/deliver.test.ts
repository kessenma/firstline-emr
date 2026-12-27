// apps/web/lib/patient-channel/deliver.test.ts
//
// deliverToPatient() on its Telegram path (docs/features/patient-portal/phases/0-seam.md):
// what reaches the Bot API, in which order, for which chat, and what is stored in the thread.
// The network is a recorder (globalThis.fetch) and the thread store is a fake
// addMessageToThread, so no database and no Telegram are used.
//
// The store stand-in forwards to the real module once this file is done (bun's mock.module
// lasts for the whole run), the way lib/testing/dalStandIn.ts does for the session.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { TelegramMessage } from "@/db/schema";

type Helpers = Record<string, (...args: unknown[]) => unknown>;

interface Call {
  url: string;
  body: Record<string, unknown>;
}

const ENV_KEYS = ["DEMO_MODE", "TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_API_URL"] as const;
const CLOUD = ["https://api", "telegram", "org"].join(".");
const LOCAL_API = "http://bot-api.example.internal:8081";
const CHAT = "900000123";
const OTHER_PATIENT_CHAT = "900000124";
const SENDER = { name: "Omar Khalil", id: "made-up-user-id" };
const PHOTO = "https://storage.example.org/telegram/photos/900000123/made-up.jpg?X-Amz-Signature=made-up";
const AUDIO = "https://storage.example.org/telegram/audio/900000123/made-up.ogg?X-Amz-Signature=made-up";

let calls: Call[] = [];
let stored: Array<{ chatId: string; message: TelegramMessage }> = [];
let refuse = 0;
let failSave = false;
let handedOver = false;
let saved: Record<string, string | undefined> = {};
let realFetch: typeof fetch;
let realError: typeof console.error;
let realLog: typeof console.log;
let deliver: typeof import("./deliver");

beforeAll(async () => {
  const realPath = `${new URL("../telegram-db-helpers.ts", import.meta.url).pathname}?real`;
  const real = (await import(realPath)) as Helpers;
  mock.module("@/lib/telegram-db-helpers", () => ({
    ...real,
    addMessageToThread: async (chatId: string, message: TelegramMessage) => {
      if (handedOver) return real.addMessageToThread(chatId, message);
      if (failSave) throw new Error("made-up database failure");
      stored.push({ chatId, message });
      return { chatId };
    },
  }));
  deliver = await import("./deliver");
});

afterAll(() => {
  handedOver = true;
});

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  // Emptied, not deleted: db/connection fills in missing variables from the repo's .env.
  for (const k of ENV_KEYS) process.env[k] = "";
  process.env.TELEGRAM_BOT_TOKEN = "1:test";
  calls = [];
  stored = [];
  refuse = 0;
  failSave = false;
  realFetch = globalThis.fetch;
  let messageId = 700;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url: String(input instanceof Request ? input.url : input), body });
    if (refuse > 0) {
      refuse -= 1;
      return new Response(JSON.stringify({ ok: false, description: "Bad Request: chat not found" }), {
        status: 400,
        statusText: "Bad Request",
      });
    }
    messageId += 1;
    return Response.json({ ok: true, result: { message_id: messageId, chat: { id: Number(body.chat_id) } } });
  }) as typeof fetch;
  realError = console.error;
  realLog = console.log;
  console.error = () => {};
  console.log = () => {};
});

afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  console.log = realLog;
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const input = (delivery: import("./deliver").PatientDelivery, chatId = CHAT) => ({
  chatId,
  patientId: "made-up-patient-id",
  sender: SENDER,
  delivery,
});
const method = (c: Call) => c.url.slice(c.url.lastIndexOf("/") + 1);
const texts = () => calls.map((c) => c.body.text ?? c.body.caption);

describe("text", () => {
  test("signed inline: one message to the thread's chat, stored as sent", async () => {
    const result = await deliver.deliverToPatient(
      input({ kind: "text", text: "Please rest your leg.", originalMessage: "Before translation." }),
    );
    expect(calls).toEqual([
      { url: `${CLOUD}/bot1:test/sendMessage`, body: { chat_id: CHAT, text: "Please rest your leg.\n\n-- Omar Khalil" } },
    ]);
    expect(stored.map((s) => [s.chatId, s.message.text, s.message.sender, s.message.senderId, s.message.type])).toEqual([
      [CHAT, "Please rest your leg.\n\n-- Omar Khalil", "Omar Khalil", "made-up-user-id", "text"],
    ]);
    expect(stored[0].message.originalMessage).toBe("Before translation.");
    expect(result.channel).toBe("telegram");
    expect(result.savedMessage).toBe(stored[0].message);
    expect(result.telegramResponse).toEqual({ ok: true, result: { message_id: 701, chat: { id: Number(CHAT) } } });
  });

  test("signature separate, with follow-ups: body, follow-ups, then the signature, each stored", async () => {
    const result = await deliver.deliverToPatient(
      input({ kind: "text", text: "https://example.org/rx/1", signatureMode: "separate", followUps: ["123456"] }),
    );
    expect(texts()).toEqual(["https://example.org/rx/1", "123456", "-- Omar Khalil"]);
    expect(calls.every((c) => method(c) === "sendMessage")).toBe(true);
    expect(stored.map((s) => s.message.text)).toEqual(["https://example.org/rx/1", "123456", "-- Omar Khalil"]);
    expect(result.savedMessage).toBe(stored[0].message);
  });

  test("signature left out when asked", async () => {
    await deliver.deliverToPatient(input({ kind: "text", text: "Plain.", omitSignature: true }));
    expect(texts()).toEqual(["Plain."]);
    expect(stored.map((s) => s.message.text)).toEqual(["Plain."]);
  });

  test("Telegram refuses: TelegramSendError, nothing stored", async () => {
    refuse = 1;
    const error = await deliver.deliverToPatient(input({ kind: "text", text: "Hello" })).catch((e) => e);
    expect(error).toBeInstanceOf(deliver.TelegramSendError);
    expect(error.status).toBe(400);
    expect(stored).toEqual([]);
  });

  test("no bot token: TelegramNotConfiguredError before any request", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "";
    const error = await deliver.deliverToPatient(input({ kind: "text", text: "Hello" })).catch((e) => e);
    expect(error).toBeInstanceOf(deliver.TelegramNotConfiguredError);
    expect(calls).toEqual([]);
    expect(stored).toEqual([]);
  });
});

describe("photo", () => {
  test("to Telegram's own address whatever TELEGRAM_BOT_API_URL says, signed, stored without the query", async () => {
    process.env.TELEGRAM_BOT_API_URL = LOCAL_API;
    const result = await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: PHOTO, caption: "Your X-ray" }));
    expect(calls).toEqual([
      {
        url: `${CLOUD}/bot1:test/sendPhoto`,
        body: { chat_id: CHAT, photo: PHOTO, caption: "Your X-ray\n\n-- Omar Khalil" },
      },
    ]);
    expect(stored.length).toBe(1);
    expect(stored[0].chatId).toBe(CHAT);
    expect(stored[0].message).toMatchObject({
      text: "Your X-ray\n\n-- Omar Khalil",
      sender: "Omar Khalil",
      senderId: "made-up-user-id",
      type: "image",
      mediaUrl: PHOTO.split("?")[0],
    });
    expect(result.savedMessage).toBe(stored[0].message);
    expect(result.telegramResponse).toEqual({ ok: true, result: { message_id: 701, chat: { id: Number(CHAT) } } });
  });

  test("without a caption: the signature alone", async () => {
    await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: PHOTO }));
    expect(texts()).toEqual(["-- Omar Khalil"]);
    expect(stored.map((s) => s.message.text)).toEqual(["-- Omar Khalil"]);
  });

  test("Telegram refuses: its status and text come back, nothing stored", async () => {
    refuse = 1;
    const error = await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: PHOTO })).catch((e) => e);
    expect(error).toBeInstanceOf(deliver.TelegramMediaRefusedError);
    expect(error).toBeInstanceOf(deliver.TelegramSendError);
    expect([error.status, error.statusText, error.details]).toEqual([
      400,
      "Bad Request",
      JSON.stringify({ ok: false, description: "Bad Request: chat not found" }),
    ]);
    expect(stored).toEqual([]);
  });

  test("no bot token: TelegramNotConfiguredError before any request", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "";
    const error = await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: PHOTO })).catch((e) => e);
    expect(error).toBeInstanceOf(deliver.TelegramNotConfiguredError);
    expect(calls).toEqual([]);
  });

  test("a failed save still reports the delivery", async () => {
    failSave = true;
    const result = await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: PHOTO }));
    expect(calls.length).toBe(1);
    expect(result.savedMessage.type).toBe("image");
  });
});

describe("audio", () => {
  test("follows TELEGRAM_BOT_API_URL, signed \"Sent by\", stored without the query", async () => {
    process.env.TELEGRAM_BOT_API_URL = LOCAL_API;
    await deliver.deliverToPatient(input({ kind: "audio", mediaUrl: AUDIO, caption: "Exercises" }));
    expect(calls).toEqual([
      {
        url: `${LOCAL_API}/bot1:test/sendAudio`,
        body: { chat_id: CHAT, audio: AUDIO, caption: "Exercises - Sent by Omar Khalil" },
      },
    ]);
    expect(stored.length).toBe(1);
    expect(stored[0].chatId).toBe(CHAT);
    expect(stored[0].message).toMatchObject({
      text: "Exercises - Sent by Omar Khalil",
      type: "audio",
      mediaUrl: AUDIO.split("?")[0],
    });
  });

  test("without a caption", async () => {
    await deliver.deliverToPatient(input({ kind: "audio", mediaUrl: AUDIO }));
    expect(texts()).toEqual(["Audio message - Sent by Omar Khalil"]);
    expect(stored.map((s) => s.message.text)).toEqual(["Audio message - Sent by Omar Khalil"]);
  });

  test("Telegram refuses: its status and text come back, nothing stored", async () => {
    refuse = 1;
    const error = await deliver.deliverToPatient(input({ kind: "audio", mediaUrl: AUDIO })).catch((e) => e);
    expect(error).toBeInstanceOf(deliver.TelegramMediaRefusedError);
    expect(error.status).toBe(400);
    expect(stored).toEqual([]);
  });
});

test("every kind reaches only the thread's own chat, and is stored in that thread", async () => {
  for (const chatId of [CHAT, OTHER_PATIENT_CHAT]) {
    calls = [];
    stored = [];
    await deliver.deliverToPatient(input({ kind: "text", text: "a", signatureMode: "separate", followUps: ["b"] }, chatId));
    await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: PHOTO }, chatId));
    await deliver.deliverToPatient(input({ kind: "audio", mediaUrl: AUDIO }, chatId));
    expect(calls.map((c) => c.body.chat_id)).toEqual([chatId, chatId, chatId, chatId, chatId]);
    expect(stored.map((s) => s.chatId)).toEqual([chatId, chatId, chatId, chatId, chatId]);
  }
});

describe("a file link of this server (what uploads hand out)", () => {
  const LINK_ENV = ["NEXTAUTH_SECRET", "NEXTAUTH_URL"] as const;
  const PHOTO_KEY = "prod/telegram/photos/900000123/2026-12-24T08-00-00-000Z-made-up.jpg";
  // The address rows keep is storageService's (its own format: lib/storage/storageLinks.test.ts).
  const rowAddress = (key: string) => `https://storage.example.org/made-up-bucket/${key}`;
  let before: Record<string, string | undefined> = {};
  let realAddress: ((key: string) => Promise<string>) | undefined;
  beforeEach(async () => {
    before = Object.fromEntries(LINK_ENV.map((k) => [k, process.env[k]]));
    process.env.NEXTAUTH_SECRET = "made-up-test-secret";
    process.env.NEXTAUTH_URL = "https://emr.example.org";
    const { storageService } = await import("@/lib/storage");
    realAddress = storageService.storedMessageAddress;
    storageService.storedMessageAddress = async (key: string) => rowAddress(key);
  });
  afterEach(async () => {
    for (const k of LINK_ENV) {
      if (before[k] === undefined) delete process.env[k];
      else process.env[k] = before[k];
    }
    const { storageService } = await import("@/lib/storage");
    if (realAddress) storageService.storedMessageAddress = realAddress;
  });

  test("Telegram fetches a fresh link to the same file at the server's address; the row keeps its old shape", async () => {
    const { fileLink, keyOfFileLink, readFileTicket, ticketOfLink } = await import("@/lib/storage/fileLinks");
    // The link a phone or browser got from its upload, made by another address of the server.
    const sent = fileLink(PHOTO_KEY, 3600, { base: "https://other-name.example.org" });
    await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: sent, caption: "Your X-ray" }));

    const photo = String(calls[0].body.photo);
    expect(photo).toStartWith("https://emr.example.org/api/media/file/");
    expect(keyOfFileLink(photo)).toBe(PHOTO_KEY);
    expect(readFileTicket(ticketOfLink(photo)!).ok).toBe(true);
    expect(stored[0].message.mediaUrl).toBe(rowAddress(PHOTO_KEY));
  });

  test("audio the same way", async () => {
    const { fileLink, keyOfFileLink } = await import("@/lib/storage/fileLinks");
    const key = "prod/telegram/audio/900000123/2026-12-24T08-00-00-000Z-made-up.m4a";
    await deliver.deliverToPatient(input({ kind: "audio", mediaUrl: fileLink(key, 3600) }));
    expect(keyOfFileLink(String(calls[0].body.audio))).toBe(key);
    expect(stored[0].message.mediaUrl).toEndWith(key);
  });

  test("an expired link is passed on as it came, never renewed", async () => {
    const { fileLink } = await import("@/lib/storage/fileLinks");
    const old = fileLink(PHOTO_KEY, 60, { nowMs: Date.now() - 3600_000 });
    await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: old }));
    expect(calls[0].body.photo).toBe(old);
    expect(stored[0].message.mediaUrl).toBe(old);
  });

  test("a link whose signature doesn't hold is passed on as it came, like any other address", async () => {
    const { fileLink, ticketOfLink } = await import("@/lib/storage/fileLinks");
    const link = fileLink(PHOTO_KEY, 3600);
    const ticket = ticketOfLink(link)!;
    const forged = link.replace(ticket, `${ticket.slice(0, -1)}${ticket.endsWith("A") ? "B" : "A"}`);
    await deliver.deliverToPatient(input({ kind: "photo", mediaUrl: forged }));
    expect(calls[0].body.photo).toBe(forged);
    expect(stored[0].message.mediaUrl).toBe(forged);
  });
});
