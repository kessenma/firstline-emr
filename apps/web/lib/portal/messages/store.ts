// apps/web/lib/portal/messages/store.ts
//
// The portal conversation in the database (docs/features/patient-portal/phases/5-portal-chat.md).
// One message store (D5): the patient's thread in telegram_threads/telegram_messages, the same
// rows the staff chart and the phone read. A patient's message is saved the way the bot saves
// what a patient writes in Telegram (sender "patient", type text/image/audio, a file key in
// mediaUrl), through addMessageToThread, so the chart sees it at once (the thread trigger), plus
// `portal_message_meta` `portal`, the unread count and the care team's notice. Never the Bot API.

import type { TelegramMessage } from "@/db/schema";
import { getPool } from "@/db/connection";
import { isDemo } from "@/lib/demo/config";
import { messageCarriesMedia } from "@/lib/demo/mediaMessages";
import { errorSummary } from "@/lib/errorSummary";
import { notifyPatientMessage } from "@/lib/notifications/patientMessageNotices";
import { recordMessageVia } from "@/lib/portal/messageVia";
import { serverOrigin } from "@/lib/portal/session/requestChecks";
import { getAppBaseUrl } from "@/lib/server/videoCall";
import type { PortalSession } from "@/lib/portal/session/read";
import {
  addMessageToThread,
  getTelegramThreadByChatId,
  incrementUnreadCount,
} from "@/lib/telegram-db-helpers";
import type { MessageVia, PortalMessage } from "@firstline/shared/patient-portal";
import {
  AFTER_LOOKBACK_MS,
  MAX_AFTER,
  PATIENT_SENDER,
  isSignatureOnly,
  portalMessageId,
  toPortalMessage,
  type StoredChatMessage,
} from "./shape";
import { storedCardOf, type StoredPrescriptionCard } from "./prescriptionCard";

interface Row {
  id: string;
  at: Date;
  sender: string;
  type: string;
  text: string | null;
  media_url: string | null;
  via: string | null;
}

const SELECT = `select m.id, m.timestamp as at, m.sender, m.type::text as type, m.text, m.media_url, pm.via
                  from telegram_messages m
                  join telegram_threads t on t.id = m.thread_id
                  left join portal_message_meta pm on pm.message_id = m.id`;

/** The addresses this server writes call links with (the invite uses the app's base URL). */
function ownOrigins(): string[] {
  const origins = [serverOrigin(), serverOrigin(getAppBaseUrl())];
  return [...new Set(origins.filter((o): o is string => !!o))];
}

function shapeOptions() {
  return { bucket: process.env.OBJECT_STORAGE_BUCKET, ownOrigins: ownOrigins() };
}

/**
 * What staff texts keep in the thread's JSON list only: the writer's own words of a text sent
 * translated, and the card of a prescription sent to a portal patient (prescriptionCard.ts).
 */
async function extrasOf(
  chatId: string,
  ids: string[],
): Promise<Map<string, { original: string | null; card: StoredPrescriptionCard | null }>> {
  if (ids.length === 0) return new Map();
  // `portalCard`: PORTAL_CARD_KEY.
  const { rows } = await getPool().query<{ id: string; original: string | null; card_kind: string | null; card_id: string | null }>(
    `select e->>'id' as id, e->>'originalMessage' as original,
            e->'portalCard'->>'kind' as card_kind, e->'portalCard'->>'id' as card_id
       from telegram_threads t, json_array_elements(coalesce(t.messages, '[]'::json)) e
      where t.chat_id = $1 and e->>'id' = any($2::text[])
        and (e->>'originalMessage' is not null or e->'portalCard' is not null)`,
    [chatId, ids],
  );
  return new Map(rows.map((r) => [r.id, { original: r.original, card: storedCardOf(r.card_kind, r.card_id) }]));
}

async function shapeRows(chatId: string, all: Row[]): Promise<PortalMessage[]> {
  const rows = all.filter((r) => !isSignatureOnly({ sender: r.sender, type: r.type, text: r.text ?? "" }));
  const staffTexts = rows.filter((r) => r.sender !== PATIENT_SENDER && r.type === "text").map((r) => r.id);
  const extras = await extrasOf(chatId, staffTexts);
  const opts = shapeOptions();
  return rows.map((r) =>
    toPortalMessage(
      {
        id: r.id,
        at: r.at,
        sender: r.sender,
        type: r.type,
        text: r.text ?? "",
        mediaUrl: r.media_url,
        originalMessage: extras.get(r.id)?.original ?? null,
        via: (r.via as MessageVia | null) ?? null,
        card: extras.get(r.id)?.card ?? null,
      } satisfies StoredChatMessage,
      opts,
    ),
  );
}

export type MessageQuery = { before: Date | null; after: Date | null; limit: number };

/**
 * A page of the conversation, oldest first: the newest `limit` (no cursor), the `limit` before
 * `before` (inclusive, so messages sharing that instant aren't skipped; the page drops ids it
 * has), or everything from `after` (minus the lookback) on.
 */
export async function listPortalMessages(chatId: string, q: MessageQuery): Promise<PortalMessage[]> {
  const pool = getPool();
  let rows: Row[];
  if (q.after) {
    const from = new Date(q.after.getTime() - AFTER_LOOKBACK_MS);
    ({ rows } = await pool.query<Row>(
      `${SELECT} where t.chat_id = $1 and m.deleted_at is null and m.timestamp >= $2
        order by m.timestamp asc, m.id asc limit $3`,
      [chatId, from, MAX_AFTER],
    ));
  } else {
    ({ rows } = await pool.query<Row>(
      `${SELECT} where t.chat_id = $1 and m.deleted_at is null and ($2::timestamptz is null or m.timestamp <= $2)
        order by m.timestamp desc, m.id desc limit $3`,
      [chatId, q.before, q.limit],
    ));
    rows.reverse();
  }
  return shapeRows(chatId, rows);
}

/** One message of this chat, or null. */
export async function findPortalMessage(chatId: string, id: string): Promise<PortalMessage | null> {
  const { rows } = await getPool().query<Row>(`${SELECT} where t.chat_id = $1 and m.id = $2`, [chatId, id]);
  return rows[0] ? (await shapeRows(chatId, rows))[0]! : null;
}

/** Up to where the patient has read (`portal_patient_state.read_through`). */
export async function readThroughOf(patientId: string): Promise<string | null> {
  const { rows } = await getPool().query<{ read_through: Date | null }>(
    `select read_through from portal_patient_state where patient_id = $1`,
    [patientId],
  );
  return rows[0]?.read_through ? rows[0].read_through.toISOString() : null;
}

/** Moves the read marker forward (never back, never past now). */
export async function markRead(patientId: string, through: Date): Promise<void> {
  await getPool().query(
    `insert into portal_patient_state (patient_id, read_through) values ($1, least($2::timestamptz, now()))
     on conflict (patient_id) do update
       set read_through = greatest(coalesce(portal_patient_state.read_through, excluded.read_through),
                                   excluded.read_through)`,
    [patientId, through],
  );
}

/** The page is on screen: this sign-in was visible now (the doorbell waits while it is, D9). */
export async function markVisible(sessionId: string): Promise<void> {
  await getPool().query(
    `update portal_sessions set last_visible_at = now() where id = $1 and ended_at is null`,
    [sessionId],
  );
}

// ── Saving the patient's messages ────────────────────────────────────────────────────────────

/** A demo keeps photos and voice notes on the device: media messages are refused there. */
export class PortalDemoMediaRefused extends Error {
  constructor() {
    super("media refused on a demo");
    this.name = "PortalDemoMediaRefused";
  }
}

/** Sends with the same id wait for each other, so a quick double tap stores one message. */
const inFlight = new Map<string, Promise<unknown>>();
async function oncePerId<T>(id: string, run: () => Promise<T>): Promise<T> {
  while (inFlight.has(id)) {
    try {
      await inFlight.get(id);
    } catch {
      // The other attempt failed; this one tries again.
    }
  }
  const p = run();
  inFlight.set(id, p);
  try {
    return await p;
  } finally {
    inFlight.delete(id);
  }
}

export type PatientMessageInput =
  | { type: "text"; text: string }
  | { type: "image" | "audio"; mediaKey: string };

/** The text the bot stores for a file without a caption, so the chart reads both alike. */
function storedText(input: PatientMessageInput): string {
  if (input.type === "text") return input.text;
  return input.type === "image" ? "[Image]" : "[Audio]";
}

/**
 * The patient's message with this client id, when it was stored already (a retry), else null.
 * Upload routes ask first, so a retried upload doesn't store the file twice.
 */
export async function existingPatientMessage(session: PortalSession, clientId: string): Promise<PortalMessage | null> {
  return findPortalMessage(session.chatId, portalMessageId(session.patientId, clientId));
}

/**
 * Stores a message the patient wrote in the portal and tells the care team. Idempotent per
 * client id. Null when the patient's chat has no thread (as save-message answers 404).
 */
export async function savePatientMessage(
  session: PortalSession,
  clientId: string,
  input: PatientMessageInput,
): Promise<PortalMessage | null> {
  const id = portalMessageId(session.patientId, clientId);
  return oncePerId(id, async () => {
    const existing = await findPortalMessage(session.chatId, id);
    if (existing) return existing;

    const body = input.type === "text" ? { type: "text" } : { type: input.type, mediaUrl: input.mediaKey };
    if (messageCarriesMedia(body) && (await isDemo())) throw new PortalDemoMediaRefused();

    const thread = await getTelegramThreadByChatId(session.chatId);
    if (!thread) return null;

    const message: TelegramMessage = {
      id,
      text: storedText(input),
      sender: PATIENT_SENDER,
      senderId: null,
      timestamp: new Date(),
      type: input.type,
      ...(input.type === "text" ? {} : { mediaUrl: input.mediaKey }),
    };
    await addMessageToThread(session.chatId, message);
    try {
      await recordMessageVia([id], "portal");
    } catch (error) {
      console.error("[portal messages] Could not note the message as sent in the portal:", errorSummary(error));
    }
    await incrementUnreadCount(session.chatId, 1);
    // The care team's notice. Closed loop (D8): the notice may travel by the staff bot, so it
    // carries no words from the portal, only that a message came in. Never throws, not awaited.
    void notifyPatientMessage({
      chatId: session.chatId,
      patientId: session.patientId,
      messageId: id,
      type: input.type,
      text: "",
    });
    return (await findPortalMessage(session.chatId, id)) ?? null;
  });
}