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

// The portal part: channel facts per patient id, and what the seam noted and queued.
type Facts = import("./decide").PatientChannelFacts;
const PORTAL_PATIENT = "0a0a0a0a-0000-4000-8000-00000000000a";
const CHOOSER_TELEGRAM_PATIENT = "0b0b0b0b-0000-4000-8000-00000000000b";
const TELEGRAM_PATIENT = "0c0c0c0c-0000-4000-8000-00000000000c";
const LOOKUP_FAILS = "0d0d0d0d-0000-4000-8000-00000000000d";
const facts = (missionMode: Facts["missionMode"], choice: Facts["choice"] = null): Facts => ({
  found: true,
  hasTelegramChat: true,
  missionMode,
  orgDefaultMode: "telegram",
  choice,
});
const FACTS: Record<string, Facts> = {
  [PORTAL_PATIENT]: facts("portal"),
  [CHOOSER_TELEGRAM_PATIENT]: facts("chooser", "telegram"),
  [TELEGRAM_PATIENT]: facts("telegram"),
};
let noted: Array<{ ids: string[]; via: string }> = [];
let doorbells: string[] = [];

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
  const realDecide = (await import(`${new URL("./decide.ts", import.meta.url).pathname}?real`)) as typeof import("./decide");
  mock.module("@/lib/patient-channel/decide", () => ({
    ...realDecide,
    readChannelFacts: async (patientId: string) => {
      if (handedOver) return realDecide.readChannelFacts(patientId);
      if (patientId === LOOKUP_FAILS) throw new Error("made-up database failure");
      return FACTS[patientId] ?? realDecide.readChannelFacts(patientId);
    },
  }));
  const realVia = (await import(`${new URL("../portal/messageVia.ts", import.meta.url).pathname}?real`)) as Helpers;
  mock.module("@/lib/portal/messageVia", () => ({
    ...realVia,
    recordMessageVia: async (ids: string[], via: string) => {
      if (handedOver) return realVia.recordMessageVia(ids, via);
      noted.push({ ids, via });
    },
  }));
  const realQueue = (await import(`${new URL("../portal/notices/queue.ts", import.meta.url).pathname}?real`)) as Helpers;
  mock.module("@/lib/portal/notices/queue", () => ({
    ...realQueue,
    queueDoorbell: async (patientId: string) => {
      if (handedOver) return realQueue.queueDoorbell(patientId);
      doorbells.push(patientId);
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
  noted = [];
  doorbells = [];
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

// ── The portal path (Phase 4): the closed loop, D8 ──────────────────────────────────────────

/** Every send the web app makes to a patient, in the shapes its five callers use. */
const RX_ORDER = "0e0e0e0e-0000-4000-8000-00000000000e";
const RX_TELEGRAM = { text: "https://example.org/rx/1", signatureMode: "separate" as const, followUps: ["123456"] };
const EVERY_SEND: Array<[string, import("./deliver").PatientDelivery]> = [
  ["text", { kind: "text", text: "Please rest your leg.", originalMessage: "Before translation." }],
  ["video-call invite", { kind: "text", text: "https://call.example.org/made-up-room", signatureMode: "separate" }],
  ["photo", { kind: "photo", mediaUrl: PHOTO, caption: "Your X-ray" }],
  ["photo without caption", { kind: "photo", mediaUrl: PHOTO }],
  ["audio", { kind: "audio", mediaUrl: AUDIO, caption: "Exercises" }],
  ["audio without caption", { kind: "audio", mediaUrl: AUDIO }],
  ["prescription", { kind: "prescription", rxOrderId: RX_ORDER, language: "Arabic", telegram: RX_TELEGRAM }],
  ["cancellation", { kind: "text", text: "Your prescription was cancelled. Made-up reason.", signatureMode: "inline" }],
];

const forPatient = (patientId: string, delivery: import("./deliver").PatientDelivery) => ({
  ...input(delivery),
  patientId,
});
/** What a stored message says, without its id and time. */
const shape = (m: TelegramMessage) => {
  const { id: _id, timestamp: _t, ...rest } = m;
  return rest;
};

describe("portal patient", () => {
  test("no Bot API call of any kind across text, photo, audio, prescription and cancellation", async () => {
    const answers: string[] = [];
    for (const [name, delivery] of EVERY_SEND) {
      const result = await deliver.deliverToPatient(forPatient(PORTAL_PATIENT, delivery));
      answers.push(`${name}: ${result.channel}`);
      expect(result.telegramResponse).toBeUndefined();
    }
    expect(calls).toEqual([]);
    expect(answers).toEqual(EVERY_SEND.map(([name]) => `${name}: portal`));
    expect(doorbells).toEqual(EVERY_SEND.map(() => PORTAL_PATIENT));
  });

  test("stores exactly what the Telegram path stores, signature rules included (a prescription aside)", async () => {
    for (const [, delivery] of EVERY_SEND) {
      if (delivery.kind === "prescription") continue;
      stored = [];
      await deliver.deliverToPatient(forPatient(TELEGRAM_PATIENT, delivery));
      const byTelegram = stored.map((s) => [s.chatId, shape(s.message)]);
      stored = [];
      const result = await deliver.deliverToPatient(forPatient(PORTAL_PATIENT, delivery));
      expect(stored.map((s) => [s.chatId, shape(s.message)])).toEqual(byTelegram);
      expect(result.savedMessage).toBe(stored[0].message);
    }
  });

  test("a prescription is one card in the patient's language: no link, no access code, no signature", async () => {
    const result = await deliver.deliverToPatient(forPatient(PORTAL_PATIENT, EVERY_SEND[6][1]));
    expect(calls).toEqual([]);
    expect(stored.length).toBe(1);
    expect(stored[0].chatId).toBe(CHAT);
    expect(shape(stored[0].message)).toEqual({
      text: "وصفة طبية جديدة من Omar Khalil",
      // The chart shows staff the English line (the way it shows a text sent translated).
      originalMessage: "New prescription from Omar Khalil",
      sender: "Omar Khalil",
      senderId: "made-up-user-id",
      type: "text",
      portalCard: { kind: "prescription", id: RX_ORDER },
    });
    const everything = JSON.stringify(stored);
    expect(everything).not.toContain("123456");
    expect(everything).not.toContain("example.org/rx");
    expect(everything).not.toContain("-- Omar Khalil");
    expect(result).toEqual({ channel: "portal", savedMessage: stored[0].message });
    expect(noted).toEqual([{ ids: [stored[0].message.id], via: "staff_portal" }]);
    expect(doorbells).toEqual([PORTAL_PATIENT]);
  });

  test("an English-speaking patient's card has no separate staff line", async () => {
    await deliver.deliverToPatient(
      forPatient(PORTAL_PATIENT, { kind: "prescription", rxOrderId: RX_ORDER, language: "English", telegram: RX_TELEGRAM }),
    );
    expect(stored.map((s) => s.message.text)).toEqual(["New prescription from Omar Khalil"]);
    expect(stored[0].message.originalMessage).toBeUndefined();
  });

  test("each stored message is noted staff_portal, nothing staff_telegram", async () => {
    await deliver.deliverToPatient(forPatient(PORTAL_PATIENT, EVERY_SEND[1][1]));
    expect(stored.map((s) => s.message.text)).toEqual(["https://call.example.org/made-up-room", "-- Omar Khalil"]);
    expect(noted).toEqual([{ ids: stored.map((s) => s.message.id), via: "staff_portal" }]);
  });

  test("works without a bot token (nothing is sent anyway)", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "";
    const result = await deliver.deliverToPatient(forPatient(PORTAL_PATIENT, EVERY_SEND[2][1]));
    expect(result.channel).toBe("portal");
    expect(calls).toEqual([]);
    expect(stored.length).toBe(1);
  });

  test("a failed save is an error (nobody would see the message), still nothing sent", async () => {
    failSave = true;
    const error = await deliver.deliverToPatient(forPatient(PORTAL_PATIENT, EVERY_SEND[0][1])).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(calls).toEqual([]);
    expect(doorbells).toEqual([]);
  });

  test("the channel can't be read: nothing is sent", async () => {
    const error = await deliver.deliverToPatient(forPatient(LOOKUP_FAILS, EVERY_SEND[0][1])).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(calls).toEqual([]);
    expect(stored).toEqual([]);
  });
});

describe("Telegram path notes", () => {
  test("a Telegram patient's prescription: byte for byte the text send it always was", async () => {
    for (const patientId of [TELEGRAM_PATIENT, CHOOSER_TELEGRAM_PATIENT, null]) {
      calls = [];
      stored = [];
      await deliver.deliverToPatient({ ...input({ kind: "text", ...RX_TELEGRAM }), patientId });
      const asText = { calls: JSON.stringify(calls), stored: JSON.stringify(stored.map((s) => [s.chatId, shape(s.message)])) };
      calls = [];
      stored = [];
      const result = await deliver.deliverToPatient({ ...input(EVERY_SEND[6][1]), patientId });
      expect(JSON.stringify(calls)).toBe(asText.calls);
      expect(JSON.stringify(stored.map((s) => [s.chatId, shape(s.message)]))).toBe(asText.stored);
      expect(texts()).toEqual(["https://example.org/rx/1", "123456", "-- Omar Khalil"]);
      expect(result.channel).toBe("telegram");
      expect(JSON.stringify(stored)).not.toContain("portalCard");
    }
  });

  test("a chooser patient on Telegram: sent as today, every stored message noted staff_telegram", async () => {
    const result = await deliver.deliverToPatient(forPatient(CHOOSER_TELEGRAM_PATIENT, EVERY_SEND[6][1]));
    expect(result.channel).toBe("telegram");
    expect(texts()).toEqual(["https://example.org/rx/1", "123456", "-- Omar Khalil"]);
    expect(noted).toEqual([{ ids: stored.map((s) => s.message.id), via: "staff_telegram" }]);
    expect(doorbells).toEqual([]);
  });

  test("a patient of a Telegram mission, or a thread without a patient: no notes", async () => {
    await deliver.deliverToPatient(forPatient(TELEGRAM_PATIENT, EVERY_SEND[0][1]));
    await deliver.deliverToPatient({ ...input(EVERY_SEND[2][1]), patientId: null });
    expect(calls.length).toBe(2);
    expect(noted).toEqual([]);
  });
});
