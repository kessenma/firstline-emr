// apps/web/lib/portal/notices/closedLoop.test.ts
//
// The closed loop, end to end (README → D8; phase 6 checklist): for a portal patient, five staff
// sends of every kind go through deliverToPatient(), then the notice timer ticks. A recording
// `fetch` stands in for the network. Exactly one Bot API call goes out: the doorbell, whose text
// is the chosen template filled with the clinic's name, and none of the five messages' words,
// captions, links or codes is in it.
//
// The thread store, the channel facts and the message notes are stand-ins (no database), as in
// lib/patient-channel/deliver.test.ts; the notice queue writes to the in-memory store. Each
// stand-in forwards to the real module once this file is done (bun's mock.module lasts for the
// whole run).
import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import type { TelegramMessage } from "@/db/schema";
import { fillNoticeText, portalText } from "@firstline/shared/patient-portal";
import { memoryNoticeStore, memoryPatient } from "./memoryStore";
import { useNoticeStore } from "./store";

type Helpers = Record<string, (...args: unknown[]) => unknown>;

const PATIENT = "0e0e0e0e-0000-4000-8000-00000000000e";
const CHAT = "900000777";
const CLINIC = "Hope Clinic";
const ENV_KEYS = ["DEMO_MODE", "TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_API_URL"] as const;

// Five staff sends, one of every kind, each with words that must never reach Telegram.
const SENDS: Array<{ name: string; delivery: import("@/lib/patient-channel/deliver").PatientDelivery; secrets: string[] }> = [
  {
    name: "text",
    delivery: { kind: "text", text: "Your knee results look fine, keep icing.", originalMessage: "Made-up original wording." },
    secrets: ["knee results", "Made-up original"],
  },
  {
    name: "photo",
    delivery: { kind: "photo", mediaUrl: `https://storage.example.org/telegram/photos/${CHAT}/xray.jpg?sig=made-up`, caption: "Your X-ray from today" },
    secrets: ["X-ray", "xray.jpg", "storage.example.org"],
  },
  {
    name: "voice note",
    delivery: { kind: "audio", mediaUrl: `https://storage.example.org/telegram/audio/${CHAT}/exercises.ogg?sig=made-up`, caption: "Morning exercises" },
    secrets: ["Morning exercises", "exercises.ogg"],
  },
  {
    name: "prescription",
    delivery: { kind: "text", text: "https://example.org/rx/made-up-order", signatureMode: "separate", followUps: ["482913"] },
    secrets: ["example.org/rx", "482913"],
  },
  {
    name: "cancellation",
    delivery: { kind: "text", text: "Your prescription was cancelled. Made-up reason: duplicate order.", signatureMode: "inline" },
    secrets: ["cancelled", "duplicate order"],
  },
];

const SENDER = { name: "Omar Khalil", id: "made-up-user-id" };

let handedOver = false;
let calls: Array<{ url: string; body: Record<string, unknown> }> = [];
let stored: TelegramMessage[] = [];
let deliver: typeof import("@/lib/patient-channel/deliver");
let tick: typeof import("./tick");
const store = memoryNoticeStore([memoryPatient(PATIENT, { chatId: CHAT })]);
let restoreStore: () => void = () => {};
let realFetch: typeof fetch;
let savedEnv: Record<string, string | undefined> = {};
const quiet = { error: console.error, log: console.log };

beforeAll(async () => {
  const real = (await import(`${new URL("../../telegram-db-helpers.ts", import.meta.url).pathname}?real`)) as Helpers;
  mock.module("@/lib/telegram-db-helpers", () => ({
    ...real,
    addMessageToThread: async (chatId: string, message: TelegramMessage) => {
      if (handedOver) return real.addMessageToThread(chatId, message);
      stored.push(message);
      return { chatId };
    },
  }));
  const realDecide = (await import(
    `${new URL("../../patient-channel/decide.ts", import.meta.url).pathname}?real`
  )) as typeof import("@/lib/patient-channel/decide");
  mock.module("@/lib/patient-channel/decide", () => ({
    ...realDecide,
    readChannelFacts: async (patientId: string) => {
      if (handedOver || patientId !== PATIENT) return realDecide.readChannelFacts(patientId);
      return { found: true, hasTelegramChat: true, missionMode: "portal", orgDefaultMode: "telegram", choice: null };
    },
  }));
  const realVia = (await import(`${new URL("../messageVia.ts", import.meta.url).pathname}?real`)) as Helpers;
  mock.module("@/lib/portal/messageVia", () => ({
    ...realVia,
    recordMessageVia: async (ids: string[], via: string) => {
      if (handedOver) return realVia.recordMessageVia(ids, via);
    },
  }));
  // The queue goes to this file's store (other files mock the queue module for the whole run).
  const realQueue = (await import(`${new URL("./queue.ts", import.meta.url).pathname}?real`)) as Helpers;
  mock.module("@/lib/portal/notices/queue", () => ({
    ...realQueue,
    queueDoorbell: async (patientId: string, now?: Date) => {
      if (handedOver) return realQueue.queueDoorbell(patientId, now);
      return store.queueDoorbell(patientId, now ?? new Date());
    },
  }));
  deliver = await import("@/lib/patient-channel/deliver");
  tick = await import("./tick");
  restoreStore = useNoticeStore(store);

  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  // Emptied, not deleted: db/connection fills in missing variables from the repo's .env.
  for (const k of ENV_KEYS) process.env[k] = "";
  process.env.TELEGRAM_BOT_TOKEN = "1:test";
  process.env.TELEGRAM_BOT_API_URL = "http://bot-api.example.internal:8081";
  realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input instanceof Request ? input.url : input), body: JSON.parse(String(init?.body ?? "{}")) });
    return Response.json({ ok: true, result: { message_id: 4242, chat: { id: Number(CHAT) } } });
  }) as typeof fetch;
  console.error = () => {};
  console.log = () => {};
});

afterAll(() => {
  handedOver = true;
  restoreStore();
  globalThis.fetch = realFetch;
  console.error = quiet.error;
  console.log = quiet.log;
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

test("five staff sends and a tick: one Bot API call, the template only", async () => {
  calls = [];
  stored = [];
  for (const { name, delivery } of SENDS) {
    const result = await deliver.deliverToPatient({ chatId: CHAT, patientId: PATIENT, sender: SENDER, delivery });
    expect(`${name}: ${result.channel}`).toBe(`${name}: portal`);
  }
  // Every message is stored for the portal, and nothing went to Telegram while sending.
  expect(stored.length).toBeGreaterThanOrEqual(SENDS.length);
  expect(calls).toEqual([]);
  // One doorbell gathered all five.
  expect(store.notices.map((n) => [n.kind, n.status, n.eventCount])).toEqual([["doorbell", "pending", 5]]);

  const answer = await tick.runPortalTick({
    store,
    now: () => new Date(Date.now() + 3 * 60_000),
    textSettings: async () => ({ org: { choice: "care_team", basedOn: null, texts: {} }, missions: new Map() }),
    clinic: async () => CLINIC,
    sweep: async () => {},
  });
  expect(answer).toMatchObject({ state: "on", sent: 1, waiting: 0 });

  expect(calls.length).toBe(1);
  const [call] = calls;
  expect(call!.url).toBe("http://bot-api.example.internal:8081/bot1:test/sendMessage");
  expect(call!.body.chat_id).toBe(CHAT);
  expect(call!.body.text).toBe(fillNoticeText(portalText("notices", "care_team", "English"), { clinic: CLINIC }));
  expect(call!.body.reply_markup).toEqual({ inline_keyboard: [[{ text: "Open my portal", callback_data: "pp:open" }]] });

  const everything = JSON.stringify(call!.body);
  for (const { name, secrets } of SENDS) {
    for (const secret of secrets) expect(`${name}: ${everything.includes(secret)}`).toBe(`${name}: false`);
  }
  // Nor the staff member's name, nor any stored message text.
  expect(everything.includes(SENDER.name)).toBe(false);
  for (const m of stored) if (m.text.trim().length > 3) expect(everything.includes(m.text)).toBe(false);
  expect(store.notices[0]).toMatchObject({ status: "sent", telegramMessageId: 4242 });
});
