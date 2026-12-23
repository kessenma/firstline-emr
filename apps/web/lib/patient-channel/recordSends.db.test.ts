// apps/web/lib/patient-channel/recordSends.db.test.ts
//
// The before/after recorder for the deliverToPatient() seam
// (docs/features/patient-portal/phases/0-seam.md). It drives the five ways the web app sends
// patient content today through the real route handlers, against a real scratch Postgres,
// with the network replaced by a recorder that answers like Telegram. It writes three files:
//
//   bot-api.json    every request the fake received: method, path without the token, JSON body
//   stored.json     every telegram_messages row and thread JSON list entry the sends made
//   responses.json  each route's HTTP status and body
//
// Ids and times are masked (ids by order of first appearance), and so is the prescription's
// access code, so two runs on fresh copies of the same seed give byte-for-byte equal files.
//
// Runs only when PORTAL_RECORD_DATABASE_URL (a throwaway copy of a database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`) and
// PORTAL_RECORD_OUT (a folder outside the repo) are set, with TELEGRAM_BOT_TOKEN set to a short
// made-up value. It writes to that database and ends the app's connection pool. Nothing leaves
// the machine: the recorder answers every request itself.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.PORTAL_RECORD_DATABASE_URL;
const out = process.env.PORTAL_RECORD_OUT;
if (url && out) process.env.DATABASE_URL = url;

// Seeded by lib/demo/seed.ts: Mahmoud's chat, his lead surgeon and his prescription.
const PATIENT_FIRST_NAME = "Mahmoud";
const DOCTOR_EMAIL = "omar@demo.firstline.local";

interface BotCall {
  method: string;
  path: string;
  body: unknown;
}

describe.skipIf(!url || !out)("patient sends, recorded against a scratch database", () => {
  let pool: Pool;
  const calls: BotCall[] = [];
  const otherCalls: BotCall[] = [];
  const responses: Array<{ step: string; status: number; body: unknown }> = [];
  let refuseNext = 0;
  let nextMessageId = 5000;
  let session: Record<string, unknown> | null = null;
  const stand = dalStandIn(() => session);
  const saved = {
    fetch: globalThis.fetch,
    demo: process.env.DEMO_MODE,
    apiUrl: process.env.TELEGRAM_BOT_API_URL,
    token: process.env.TELEGRAM_BOT_TOKEN,
  };

  let patientId = "";
  let chatId = "";
  let rxOrderId = "";
  let threadId = "";
  let knownRows = new Set<string>();
  let listLength = 0;

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  beforeAll(async () => {
    expect(process.env.TELEGRAM_BOT_TOKEN ?? "").not.toBe("");
    // Every send takes the ordinary path: not a demo, the default Bot API address.
    process.env.DEMO_MODE = "";
    process.env.TELEGRAM_BOT_API_URL = "";

    // The recorder goes in before any route is imported. It answers everything itself, so
    // no request can reach Telegram (send-photo always names Telegram's own address).
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const address = new URL(String(input instanceof Request ? input.url : input));
      const raw = typeof init?.body === "string" ? init.body : "";
      let body: unknown = raw;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        // kept as text
      }
      const bot = address.pathname.match(/^\/bot[^/]+\/([A-Za-z]+)$/);
      if (!bot) {
        otherCalls.push({ method: init?.method ?? "GET", path: `${address.host}${address.pathname}`, body });
        return Response.json({ ok: true });
      }
      calls.push({ method: bot[1], path: `${address.host}/bot<token>/${bot[1]}`, body });
      if (refuseNext > 0) {
        refuseNext -= 1;
        return Response.json({ ok: false, error_code: 400, description: "Bad Request: chat not found" }, { status: 400 });
      }
      const payload = (body ?? {}) as Record<string, unknown>;
      nextMessageId += 1;
      return Response.json({
        ok: true,
        result: {
          message_id: nextMessageId,
          from: { id: 1, is_bot: true, first_name: "Recorder", username: "recorder_bot" },
          chat: { id: Number(payload.chat_id), type: "private" },
          date: 1767225600,
          ...(typeof payload.text === "string" ? { text: payload.text } : {}),
          ...(typeof payload.caption === "string" ? { caption: payload.caption } : {}),
        },
      });
    }) as typeof fetch;

    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    mock.module("@/lib/dal", () => stand.module);

    pool = new Pool({ connectionString: url, max: 2 });
    const [patient] = await q<{ id: string; telegram_chat_id: string }>(
      "select id, telegram_chat_id from patients where first_name = $1",
      [PATIENT_FIRST_NAME],
    );
    patientId = patient.id;
    chatId = patient.telegram_chat_id;
    const [doctor] = await q<{
      id: string;
      email: string;
      account_type: string;
      first_name: string;
      last_name: string;
      doctor_specialty: string[];
    }>("select id, email, account_type, first_name, last_name, doctor_specialty from users where email = $1", [
      DOCTOR_EMAIL,
    ]);
    session = {
      isAuth: true,
      userId: doctor.id,
      email: doctor.email,
      accountType: doctor.account_type,
      doctorSpecialty: doctor.doctor_specialty,
      firstName: doctor.first_name,
      lastName: doctor.last_name,
      isAdmin: false,
    };
    const [order] = await q<{ id: string }>(
      "select id from rx_orders where patient_id = $1 and cancelled_at is null order by id limit 1",
      [patientId],
    );
    rxOrderId = order.id;
    // The seeded order has no patient link; a prescription made in the app has one.
    await pool.query("update rx_orders set patient_rx_url = $2 where id = $1", [
      rxOrderId,
      `http://localhost:3521/rx/${rxOrderId}`,
    ]);
    const [thread] = await q<{ id: string; n: number }>(
      "select id, coalesce(json_array_length(messages), 0)::int as n from telegram_threads where chat_id = $1",
      [chatId],
    );
    threadId = thread.id;
    listLength = thread.n;
    knownRows = new Set(
      (await q<{ id: string }>("select id from telegram_messages where thread_id = $1", [threadId])).map((r) => r.id),
    );
  });

  afterAll(async () => {
    stand.handOver();
    globalThis.fetch = saved.fetch;
    for (const [name, value] of [
      ["DEMO_MODE", saved.demo],
      ["TELEGRAM_BOT_API_URL", saved.apiUrl],
      ["TELEGRAM_BOT_TOKEN", saved.token],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  const post = async (
    step: string,
    load: () => Promise<{ POST: (...args: never[]) => Promise<Response> }>,
    path: string,
    params: Record<string, string>,
    body: unknown,
  ) => {
    const { NextRequest } = await import("next/server");
    const route = await load();
    const request = new NextRequest(`http://localhost:3521${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const handler = route.POST as unknown as (r: unknown, p: unknown) => Promise<Response>;
    const res = await handler(request, { params: Promise.resolve(params) });
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // kept as text
    }
    responses.push({ step, status: res.status, body: parsed });
    return res.status;
  };

  const sendText = (step: string, body: unknown) =>
    post(step, () => import("@/app/api/telegram-thread/[telegramChatId]/send-text/route"),
      `/api/telegram-thread/${chatId}/send-text`, { telegramChatId: chatId }, body);
  const sendPhoto = (step: string, body: unknown) =>
    post(step, () => import("@/app/api/telegram-thread/[telegramChatId]/send-photo/route"),
      `/api/telegram-thread/${chatId}/send-photo`, { telegramChatId: chatId }, body);
  const sendAudio = (step: string, body: unknown) =>
    post(step, () => import("@/app/api/telegram-thread/[telegramChatId]/send-audio/route"),
      `/api/telegram-thread/${chatId}/send-audio`, { telegramChatId: chatId }, body);
  const sendRx = (step: string) =>
    post(step, () => import("@/app/api/patient/[id]/medications/rx-order/[rxOrderId]/send-to-patient/route"),
      `/api/patient/${patientId}/medications/rx-order/${rxOrderId}/send-to-patient`,
      { id: patientId, rxOrderId }, {});
  const cancelRx = (step: string, body: unknown) =>
    post(step, () => import("@/app/api/patient/[id]/medications/rx-order/[rxOrderId]/cancel/route"),
      `/api/patient/${patientId}/medications/rx-order/${rxOrderId}/cancel`, { id: patientId, rxOrderId }, body);

  const photoUrl = "https://storage.example.org/telegram/photos/900000100/made-up.jpg?X-Amz-Signature=made-up";
  const audioUrl = "https://storage.example.org/telegram/audio/900000100/made-up.ogg?X-Amz-Signature=made-up";

  test("one send of each kind through each path, with the refusals", async () => {
    // 1. Text, signature appended, with the text before send-time translation.
    expect(await sendText("text inline", {
      text: "Made-up check: please rest your leg today.",
      originalMessage: "Made-up original before translation.",
    })).toBe(200);
    // 2. Text with the signature as its own message (the video-call invite shape).
    expect(await sendText("text separate", {
      text: "https://call.example.org/made-up-room",
      signatureMode: "separate",
    })).toBe(200);
    // 3. Photo with a caption, 4. audio without one.
    expect(await sendPhoto("photo with caption", { mediaUrl: photoUrl, caption: "Your X-ray" })).toBe(200);
    expect(await sendAudio("audio", { mediaUrl: audioUrl })).toBe(200);
    expect(await sendAudio("audio with caption", { mediaUrl: audioUrl, caption: "Exercises" })).toBe(200);
    expect(await sendPhoto("photo without caption", { mediaUrl: photoUrl })).toBe(200);

    // Telegram refuses: each route keeps its own answer.
    refuseNext = 1;
    expect(await sendText("text refused", { text: "Made-up refused text." })).toBe(500);
    refuseNext = 1;
    expect(await sendPhoto("photo refused", { mediaUrl: photoUrl, caption: "Refused" })).toBe(400);
    refuseNext = 1;
    expect(await sendAudio("audio refused", { mediaUrl: audioUrl })).toBe(400);
    refuseNext = 1;
    expect(await sendRx("prescription refused")).toBe(500);

    // No bot token: each route keeps its own answer.
    process.env.TELEGRAM_BOT_TOKEN = "";
    expect(await sendText("text not configured", { text: "Made-up text." })).toBe(500);
    expect(await sendPhoto("photo not configured", { mediaUrl: photoUrl })).toBe(500);
    expect(await sendAudio("audio not configured", { mediaUrl: audioUrl })).toBe(500);
    expect(await sendRx("prescription not configured")).toBe(500);
    process.env.TELEGRAM_BOT_TOKEN = saved.token;

    // Validation still answers before anything is sent.
    expect(await sendText("text missing", {})).toBe(400);
    expect(await sendPhoto("photo missing", {})).toBe(400);

    // 5. The prescription with its follow-ups (access code, then signature).
    expect(await sendRx("prescription")).toBe(200);
    // 6. The prescription cancelled by its prescriber: the patient is told.
    expect(await cancelRx("cancellation", { reason: "Made-up reason: dose changed." })).toBe(200);
    expect(responses.at(-1)?.body).toMatchObject({ notifiedPatient: true });
  });

  test("write the three files", async () => {
    const rows = await q(
      `select id, thread_id, text, sender, sender_id, timestamp, type, media_url, reply_to,
              forwarded_from, deleted_at, updated_at, translated_text, is_translated
         from telegram_messages where thread_id = $1`,
      [threadId],
    );
    const [thread] = await q<{ messages: unknown[] }>("select messages from telegram_threads where id = $1", [threadId]);
    const entries = (thread.messages ?? []).slice(listLength) as Array<{ id: string }>;
    const newRows = rows.filter((r) => !knownRows.has(String(r.id)));
    const byId = new Map(newRows.map((r) => [String(r.id), r]));
    // In the order the sends made them (the list is appended in order).
    const ordered = entries.map((e) => byId.get(e.id) ?? { missing: e.id });
    const extra = newRows.filter((r) => !entries.some((e) => e.id === r.id));

    mkdirSync(out!, { recursive: true });
    const write = (name: string, value: unknown) => {
      const ids = new Map<string, string>();
      const text = JSON.stringify(value, null, 2)
        .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, (id) => {
          if (!ids.has(id)) ids.set(id, `<id ${ids.size + 1}>`);
          return ids.get(id)!;
        })
        .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?/g, "<time>")
        // The prescription's access code: a message holding nothing but its digits.
        .replace(/"text": "\d{4,10}"/g, '"text": "<access code>"')
        .replace(/"text": "\\"\d{4,10}\\""/g, '"text": "<access code>"');
      writeFileSync(join(out!, name), `${text}\n`);
    };
    write("bot-api.json", { botApi: calls, otherRequests: otherCalls });
    write("stored.json", { rows: ordered, rowsNotInList: extra, listEntries: entries });
    write("responses.json", responses);

    expect(calls.length).toBeGreaterThan(10);
    expect(extra).toEqual([]);
    expect(ordered.every((r) => !("missing" in r))).toBe(true);
  });
});
