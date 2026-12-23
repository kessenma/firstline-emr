// Route tests for the thread, call and staff-conversation guards
// (lib/telegram-thread-access.ts, lib/video-call-access.ts,
// denyUnlessInternalMember in lib/internal-messages-helpers.ts).
//
// A patient's Telegram conversation opens for its participants, for whoever may
// open the linked chart, and for any staff member while it is linked to no
// patient. A call follows its chart (and its starter). Staff-conversation
// uploads need membership now. No database: "@/db" is a recorder.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const PATIENT = "11111111-1111-4111-8111-111111111111";
const LINKED_CHAT = "900000101";
const UNLINKED_CHAT = "900000102";
const CALL = "77777777-7777-4777-8777-777777777777";
const THREAD = "88888888-8888-4888-8888-888888888888";

const doctor = (n: number, extra: object = {}) => ({
  isAuth: true,
  userId: `aaaaaaaa-0000-4000-8000-00000000000${n}`,
  email: `d${n}@example.test`,
  firstName: "Made",
  lastName: `Up${n}`,
  accountType: CLINICIAN,
  isAdmin: false,
  doctorSpecialty: ["Orthopedics"],
  ...extra,
});
const people = {
  outsideDoctor: doctor(1),
  participant: doctor(2),
  callStarter: doctor(3),
  nurse: doctor(4, { accountType: "Triage", doctorSpecialty: [] }),
  member: doctor(5),
  leftMember: doctor(6),
};

let current: unknown = null;
const fake = routeDb({
  answer(table, params) {
    switch (table) {
      case "patients":
        // Facts for the chart rule, and the patient linked to the chat.
        return params.includes(PATIENT) || params.includes(LINKED_CHAT)
          ? [{ id: PATIENT, specialties: ["Cardiology"], careTeam: [], firstName: "Testa", lastName: "Patientson" }]
          : [];
      case "telegram_threads":
        if (params.includes(LINKED_CHAT)) return [{ id: "t1", chatId: LINKED_CHAT, patientId: PATIENT, participants: [people.participant.userId] }];
        if (params.includes(UNLINKED_CHAT)) return [{ id: "t2", chatId: UNLINKED_CHAT, patientId: null, participants: [] }];
        return [];
      case "video_call_sessions":
        return params.includes(CALL) ? [{ patientId: PATIENT, startedById: people.callStarter.userId }] : [];
      case "query:videoCallSessions":
        return [{ id: CALL, patientId: PATIENT, status: "active", startedById: people.callStarter.userId }];
      case "internal_message_threads":
        return params.includes(THREAD) ? [{ id: THREAD }] : [];
      case "internal_message_thread_participants":
        return params.includes(THREAD) && params.includes(people.member.userId) ? [{ id: "p1" }] : [];
      default:
        return [];
    }
  },
  answerWrite: (w) => (w.op === "update" && w.table === "video_call_sessions" ? [{ id: CALL }] : []),
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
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

async function call(
  module: string,
  method: string,
  url: string,
  opts: { body?: unknown; form?: FormData; params?: Record<string, string> } = {},
) {
  const mod = await import(module);
  const { NextRequest } = await import("next/server");
  const init: RequestInit = { method };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    init.headers = { "content-type": "application/json" };
  }
  const req = new NextRequest(`http://localhost:3456${url}`, init as never);
  const res: Response = await mod[method](req, { params: Promise.resolve(opts.params ?? {}) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const as = (who: keyof typeof people | null) => {
  current = who ? people[who] : null;
  fake.reset();
};
const nonReadWrites = () => fake.writes;

describe("a patient's Telegram conversation", () => {
  const get = (chat: string) =>
    call("@/app/api/telegram-thread/[telegramChatId]/get/route", "GET", `/api/telegram-thread/${chat}/get`, { params: { telegramChatId: chat } });
  const sendText = (chat: string) =>
    call("@/app/api/telegram-thread/[telegramChatId]/send-text/route", "POST", `/api/telegram-thread/${chat}/send-text`, {
      body: { text: "Made-up reply" },
      params: { telegramChatId: chat },
    });
  const sendPhoto = (chat: string) =>
    call("@/app/api/telegram-thread/[telegramChatId]/send-photo/route", "POST", `/api/telegram-thread/${chat}/send-photo`, {
      body: { mediaUrl: "https://x.test/p.jpg" },
      params: { telegramChatId: chat },
    });
  const listMedia = (chat: string) =>
    call("@/app/api/telegram-thread/list-media/route", "GET", `/api/telegram-thread/list-media?chatId=${chat}`);

  test("a doctor outside the chart and the thread: 404 on read, send and media list, nothing written", async () => {
    as("outsideDoctor");
    for (const r of [await get(LINKED_CHAT), await sendText(LINKED_CHAT), await sendPhoto(LINKED_CHAT), await listMedia(LINKED_CHAT)]) {
      expect(r.status).toBe(404);
      expect(r.body.error).toBe("Thread not found");
    }
    expect(nonReadWrites()).toEqual([]);
  });

  for (const who of ["participant", "nurse"] as const) {
    test(`${who}: gets past the check`, async () => {
      as(who);
      const r = await get(LINKED_CHAT);
      expect([401, 403, 404]).not.toContain(r.status);
    });
  }

  test("a chat not linked to a patient yet stays open to staff", async () => {
    as("outsideDoctor");
    const r = await get(UNLINKED_CHAT);
    expect(r.body?.error).not.toBe("Thread not found");
  });

  test("send-photo reads the session the same way as every route: none, 401", async () => {
    as(null);
    expect((await sendPhoto(LINKED_CHAT)).status).toBe(401);
  });
});

describe("a call follows its chart", () => {
  const patchNotes = () =>
    call("@/app/api/video-call/[sessionId]/route", "PATCH", `/api/video-call/${CALL}`, {
      body: { callNotes: "Made-up notes" },
      params: { sessionId: CALL },
    });
  const end = () => call("@/app/api/video-call/end/route", "POST", "/api/video-call/end", { body: { sessionId: CALL } });
  const consent = () =>
    call("@/app/api/video-call/[sessionId]/photo-consent/route", "GET", `/api/video-call/${CALL}/photo-consent`, { params: { sessionId: CALL } });

  test("a doctor outside the chart: 404 on notes, end and consent, nothing written", async () => {
    as("outsideDoctor");
    for (const r of [await patchNotes(), await end(), await consent()]) {
      expect(r.status).toBe(404);
      expect(r.body.error).toBe("Call not found");
    }
    expect(nonReadWrites()).toEqual([]);
  });

  for (const who of ["nurse", "callStarter"] as const) {
    test(`${who}: saves the notes`, async () => {
      as(who);
      const r = await patchNotes();
      expect(r.status).toBe(200);
      expect(fake.writes.some((w) => w.table === "video_call_sessions")).toBe(true);
    });
  }
});

describe("staff conversation uploads", () => {
  const upload = () => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array([1, 2, 3])], "p.jpg", { type: "image/jpeg" }));
    return call("@/app/api/internal-messages/[id]/upload-photo/route", "POST", `/api/internal-messages/${THREAD}/upload-photo`, { form });
  };

  test("someone who left the conversation: 403", async () => {
    as("leftMember");
    const r = await upload();
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("You're not a member of this conversation.");
  });

  test("a member gets past the check", async () => {
    as("member");
    const r = await upload();
    expect([401, 403, 404]).not.toContain(r.status);
  });
});
