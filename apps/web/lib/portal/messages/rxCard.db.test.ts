// apps/web/lib/portal/messages/rxCard.db.test.ts
//
// A prescription sent to a portal patient, end to end on a real scratch database: the staff
// send-to-patient route stores one card in the patient's language (no link, no access code
// message, no request to Telegram), the access code is still made and kept hashed for the
// pharmacy page, the staff chart's JSON list shows the line (and the English one for staff),
// the portal conversation answers the card, and the page it opens exists for this patient.
//
// Runs only when PORTAL_RXCARD_DATABASE_URL points at a throwaway copy of a database built with
// `bun scripts/check-migrations.ts --apply` and `bun scripts/seed-demo.ts`. It switches the
// seeded patient's mission to the portal and writes to that database; run it in its own
// `bun test` process (it ends the app's connection pool).
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { Pool } from "pg";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const url = process.env.PORTAL_RXCARD_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

// Seeded by lib/demo/seed.ts: Mahmoud's chat, his lead surgeon and his prescription.
const PATIENT_FIRST_NAME = "Mahmoud";
const DOCTOR_EMAIL = "omar@demo.firstline.local";

describe.skipIf(!url)("a prescription sent to a portal patient", () => {
  let pool: Pool;
  const requests: string[] = [];
  let session: Record<string, unknown> | null = null;
  const stand = dalStandIn(() => session);
  const saved = { fetch: globalThis.fetch, token: process.env.TELEGRAM_BOT_TOKEN, demo: process.env.DEMO_MODE };
  let patientId = "";
  let chatId = "";
  let rxOrderId = "";
  let doctorName = "";
  let knownRows = new Set<string>();

  const q = async <T = Record<string, unknown>>(text: string, values: unknown[] = []) =>
    (await pool.query(text, values)).rows as T[];

  beforeAll(async () => {
    // Anything that tries the network is recorded and answered here; the test expects none.
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requests.push(String(input instanceof Request ? input.url : input));
      return Response.json({ ok: true, result: { message_id: 1 } });
    }) as typeof fetch;
    process.env.TELEGRAM_BOT_TOKEN = "1:made-up";
    process.env.DEMO_MODE = "";
    mock.module("server-only", () => ({}));
    mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
    mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
    mock.module("next-auth", () => ({ getServerSession: async () => null }));
    mock.module("@/lib/auth", () => ({ authOptions: {} }));
    mock.module("@/lib/dal", () => stand.module);

    pool = new Pool({ connectionString: url, max: 2 });
    const [patient] = await q<{ id: string; telegram_chat_id: string; mission_id: string }>(
      "select id, telegram_chat_id, mission_id from patients where first_name = $1",
      [PATIENT_FIRST_NAME],
    );
    patientId = patient.id;
    chatId = patient.telegram_chat_id;
    await q("update patients set language = 'Arabic' where id = $1", [patientId]);
    await q(
      `insert into portal_mission_settings (mission_id, mode) values ($1, 'portal')
       on conflict (mission_id) do update set mode = 'portal'`,
      [patient.mission_id],
    );
    const [doctor] = await q<{
      id: string;
      email: string;
      account_type: string;
      first_name: string;
      last_name: string;
      doctor_specialty: string[];
    }>("select id, email, account_type, first_name, last_name, doctor_specialty from users where email = $1", [DOCTOR_EMAIL]);
    doctorName = `${doctor.first_name} ${doctor.last_name}`.trim();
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
    await q("update rx_orders set patient_rx_url = $2 where id = $1", [rxOrderId, `http://localhost:3590/rx/${rxOrderId}`]);
    knownRows = new Set(
      (
        await q<{ id: string }>(
          "select m.id from telegram_messages m join telegram_threads t on t.id = m.thread_id where t.chat_id = $1",
          [chatId],
        )
      ).map((r) => r.id),
    );
  });

  afterAll(async () => {
    stand.handOver();
    globalThis.fetch = saved.fetch;
    for (const [name, value] of [
      ["TELEGRAM_BOT_TOKEN", saved.token],
      ["DEMO_MODE", saved.demo],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await pool?.end();
    const { getPool } = await import("@/db/connection");
    await getPool().end();
  });

  test("the route stores one card and still makes the hashed access code", async () => {
    const { NextRequest } = await import("next/server");
    const route = await import("@/app/api/patient/[id]/medications/rx-order/[rxOrderId]/send-to-patient/route");
    const res = await route.POST(
      new NextRequest(`http://localhost:3590/api/patient/${patientId}/medications/rx-order/${rxOrderId}/send-to-patient`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
      { params: Promise.resolve({ id: patientId, rxOrderId }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; rxOrder: { patientLinkSentAt: string | null } };
    expect(body.success).toBe(true);
    expect(body.rxOrder.patientLinkSentAt).not.toBeNull();
    // Nothing went to Telegram (the doorbell is queued, sent later by the bot).
    expect(requests).toEqual([]);

    // The pharmacy flow keeps its code: made, stored as a salted hash only.
    const [access] = await q<{ code_hash: string; code_salt: string }>(
      "select code_hash, code_salt from rx_order_access where rx_order_id = $1",
      [rxOrderId],
    );
    expect(access.code_hash.length).toBeGreaterThan(20);
    expect(access.code_salt.length).toBeGreaterThan(0);

    // Exactly one new message in the thread: the card's line in Arabic, noted staff_portal.
    const rows = await q<{ id: string; text: string; type: string; media_url: string | null; via: string | null }>(
      `select m.id, m.text, m.type::text as type, m.media_url, mm.via
         from telegram_messages m join telegram_threads t on t.id = m.thread_id
         left join portal_message_meta mm on mm.message_id = m.id
        where t.chat_id = $1`,
      [chatId],
    );
    const fresh = rows.filter((r) => !knownRows.has(r.id));
    expect(fresh.map((r) => [r.text, r.type, r.via])).toEqual([[`وصفة طبية جديدة من ${doctorName}`, "text", "staff_portal"]]);
    expect(fresh[0].media_url ?? "").toBe("");

    // The staff chart reads the thread's JSON list: the line, the English one, the card.
    const [entry] = await q<{ e: Record<string, unknown> }>(
      `select e from telegram_threads t, json_array_elements(t.messages) e where t.chat_id = $1 and e->>'id' = $2`,
      [chatId, fresh[0].id],
    );
    expect(entry.e).toMatchObject({
      text: `وصفة طبية جديدة من ${doctorName}`,
      originalMessage: `New prescription from ${doctorName}`,
      portalCard: { kind: "prescription", id: rxOrderId },
    });
    const everything = JSON.stringify([fresh, entry]);
    expect(everything).not.toContain("/rx/");
    expect(everything).not.toMatch(/"text":"\d{4,10}"/);

    // The patient's doorbell is queued.
    const [{ n }] = await q<{ n: number }>(
      "select count(*)::int as n from portal_notices where patient_id = $1 and kind = 'doorbell' and status = 'pending'",
      [patientId],
    );
    expect(n).toBe(1);
  });

  test("the portal conversation answers the card, and the page it opens is the patient's", async () => {
    const { listPortalMessages } = await import("./store");
    const messages = await listPortalMessages(chatId, { before: null, after: null, limit: 50 });
    const card = messages.filter((m) => m.card?.kind === "prescription");
    expect(card.length).toBe(1);
    expect(card[0]).toMatchObject({
      from: "care_team",
      senderName: doctorName,
      type: "text",
      text: `وصفة طبية جديدة من ${doctorName}`,
      translatedText: null,
      via: "staff_portal",
      card: { kind: "prescription", id: rxOrderId },
    });
    const { getPortalPrescription } = await import("../documents");
    expect(await getPortalPrescription(patientId, rxOrderId)).not.toBeNull();
  });
});
