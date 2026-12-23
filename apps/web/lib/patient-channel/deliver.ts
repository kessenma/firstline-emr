// apps/web/lib/patient-channel/deliver.ts
//
// deliverToPatient(): the one way a staff send reaches a patient
// (docs/features/patient-portal/contract.md, "The deliverToPatient() seam").
//
// The patient's channel decides the path (lib/patient-channel/decide.ts, the one rule):
//
// - Telegram (and `none`, and a thread without a patient): exactly what the five senders did
//   on their own before (the send-text, send-photo and send-audio routes, the prescription send
//   and lib/rx-cancellation.ts): the same Bot API calls in the same order, the same stored
//   messages, the same error classes, so each route's answer is unchanged. For a patient whose
//   mission is portal or chooser, the stored messages also get `portal_message_meta`
//   `staff_telegram` (so the chart's marks work); nothing is written for anyone else.
// - Portal (Phase 4): no Bot API call of any kind. The message is stored with the same text the
//   Telegram path would have stored (signature rules included), noted `staff_portal`, and the
//   patient's doorbell is queued (lib/portal/notices/queue.ts). The patient reads it in the
//   portal; Telegram only rings the bell (Phase 6). A prescription is the one send that differs:
//   one card that opens it in the portal (lib/portal/messages/prescriptionCard.ts) instead of
//   the Telegram link and access code.
//
// The choice is made here, nowhere else (lib/portal/portalBoundary.test.ts).

import { randomUUID } from "crypto";
import type { TelegramMessage } from "@/db/schema";
import { addMessageToThread } from "@/lib/telegram-db-helpers";
import {
  callTelegramBotApi,
  sendTelegramText,
  telegramSendAvailable,
  TelegramNotConfiguredError,
  TelegramSendError,
  type SignatureMode,
} from "@/lib/telegram-send";
import { resolveMessageSignature } from "@/lib/telegram-signature";
import { decideChannel, type PatientChannel, type PortalMode } from "@firstline/shared/patient-portal";
import { modeFromFacts, readChannelFacts } from "@/lib/patient-channel/decide";
import { recordMessageVia } from "@/lib/portal/messageVia";
import { queueDoorbell } from "@/lib/portal/notices/queue";
import { prescriptionCardMessage } from "@/lib/portal/messages/prescriptionCard";
import { errorSummary } from "@/lib/errorSummary";

export type PatientDelivery =
  | {
      kind: "text";
      text: string;
      signatureMode?: SignatureMode;
      omitSignature?: boolean;
      originalMessage?: string;
      followUps?: string[];
    }
  // mediaUrl: the signed URL the route gets; the stored copy drops the query string.
  | { kind: "photo"; mediaUrl: string; caption?: string }
  | { kind: "audio"; mediaUrl: string; caption?: string }
  // A prescription: Telegram patients get `telegram` exactly as a text delivery (the link, the
  // access code, the signature); portal patients get one card that opens the prescription in
  // their portal, in `language` (the patient's stored language), and neither link nor code.
  | {
      kind: "prescription";
      rxOrderId: string;
      language: string | null;
      telegram: { text: string; signatureMode?: SignatureMode; followUps?: string[] };
    };

export interface DeliverInput {
  /** The thread's chat id. */
  chatId: string;
  /** The thread's patient; null for a chat without one (always the Telegram path). */
  patientId: string | null;
  /** Who the message is signed as: the name and users id each route resolved. */
  sender: { name: string; id: string | null };
  delivery: PatientDelivery;
}

export interface DeliverResult {
  channel: "telegram" | "portal";
  /** What was stored in the thread (the first message, for a text with follow-ups). */
  savedMessage: TelegramMessage;
  /** Telegram path only: Telegram's answer, as the routes return it. */
  telegramResponse?: unknown;
}

/**
 * Telegram refused a photo or an audio file. The routes answer with Telegram's status and its
 * text, as they always have; a TelegramSendError like the one a refused text throws.
 */
export class TelegramMediaRefusedError extends TelegramSendError {
  constructor(
    readonly status: number,
    readonly statusText: string,
    readonly details: string,
  ) {
    super(`Telegram API responded with status: ${status}`, status);
    this.name = "TelegramMediaRefusedError";
  }
}

export { TelegramNotConfiguredError, TelegramSendError };
export type { SignatureMode };

/** The caption Telegram gets and the chat stores, signed the way each route always signed it. */
function signedCaption(kind: "photo" | "audio", caption: string | undefined, senderName: string): string {
  if (kind === "photo") {
    return caption ? `${caption}\n\n-- ${senderName}` : `-- ${senderName}`;
  }
  return caption ? `${caption} - Sent by ${senderName}` : `Audio message - Sent by ${senderName}`;
}

/** The stored copy of a photo or audio message (the address without its query). */
function mediaMessage(
  delivery: Extract<PatientDelivery, { kind: "photo" | "audio" }>,
  caption: string,
  sender: DeliverInput["sender"],
): TelegramMessage {
  return {
    id: randomUUID(),
    text: caption || (delivery.kind === "photo" ? "Image" : "Audio message"),
    sender: sender.name,
    senderId: sender.id,
    timestamp: new Date(),
    type: delivery.kind === "photo" ? "image" : "audio",
    mediaUrl: delivery.mediaUrl.split("?")[0],
  };
}

interface TelegramDelivery extends DeliverResult {
  /** Every message stored, for the `staff_telegram` notes. */
  savedMessages: TelegramMessage[];
}

async function deliverMediaByTelegram(
  input: DeliverInput,
  delivery: Extract<PatientDelivery, { kind: "photo" | "audio" }>,
): Promise<TelegramDelivery> {
  const { chatId, sender } = input;
  const caption = signedCaption(delivery.kind, delivery.caption, sender.name);

  if (!(await telegramSendAvailable())) {
    throw new TelegramNotConfiguredError();
  }

  // Photos have always gone to Telegram's own servers, whatever TELEGRAM_BOT_API_URL says;
  // audio follows the setting. Kept as it was.
  const response =
    delivery.kind === "photo"
      ? await callTelegramBotApi(
          "sendPhoto",
          { chat_id: chatId, photo: delivery.mediaUrl, caption },
          { ignoreApiUrlSetting: true },
        )
      : await callTelegramBotApi("sendAudio", {
          chat_id: chatId,
          audio: delivery.mediaUrl,
          caption,
        });

  if (!response.ok) {
    const details = await response.text();
    throw new TelegramMediaRefusedError(response.status, response.statusText, details);
  }

  const telegramResponse = await response.json();

  const savedMessage = mediaMessage(delivery, caption, sender);

  try {
    await addMessageToThread(chatId, savedMessage);
    console.log(`[deliverToPatient] ${delivery.kind} message saved to database`);
  } catch (dbError) {
    // The patient already has it; losing our copy is bad but not worth failing the send.
    console.error(`[deliverToPatient] Failed to save the ${delivery.kind} message:`, dbError);
  }

  return { channel: "telegram", savedMessage, telegramResponse, savedMessages: [savedMessage] };
}

async function deliverByTelegram(input: DeliverInput): Promise<TelegramDelivery> {
  const { delivery } = input;
  if (delivery.kind === "photo" || delivery.kind === "audio") {
    return deliverMediaByTelegram(input, delivery);
  }
  if (delivery.kind === "prescription") {
    // The legacy link + code flow, unchanged: the same text delivery the route always made.
    return deliverByTelegram({ ...input, delivery: { kind: "text", ...delivery.telegram } });
  }
  const { telegramResponse, savedMessage, savedMessages } = await sendTelegramText({
    chatId: input.chatId,
    text: delivery.text,
    senderName: input.sender.name,
    senderId: input.sender.id,
    omitSignature: delivery.omitSignature,
    signatureMode: delivery.signatureMode,
    originalMessage: delivery.originalMessage,
    followUps: delivery.followUps,
  });
  return { channel: "telegram", savedMessage, telegramResponse, savedMessages };
}

/**
 * The portal path: the messages the Telegram path would have stored, stored without sending
 * anything anywhere. The first message must be stored (otherwise the patient never sees it, so
 * the error is thrown); follow-ups after it are best-effort, as on the Telegram path.
 */
async function deliverByPortal(input: DeliverInput, patientId: string): Promise<DeliverResult> {
  const { chatId, sender, delivery } = input;
  const messages: TelegramMessage[] = [];
  if (delivery.kind === "photo" || delivery.kind === "audio") {
    messages.push(mediaMessage(delivery, signedCaption(delivery.kind, delivery.caption, sender.name), sender));
  } else if (delivery.kind === "prescription") {
    // One card, no link and no access code (the code is still made and stored by the route,
    // for the pharmacy page; the portal shows the QR to the signed-in patient instead).
    messages.push(
      prescriptionCardMessage({
        id: randomUUID(),
        timestamp: new Date(),
        rxOrderId: delivery.rxOrderId,
        language: delivery.language,
        sender,
      }),
    );
  } else {
    const { primaryText, followUpSignature } = resolveMessageSignature({
      text: delivery.text,
      senderName: sender.name,
      omitSignature: delivery.omitSignature,
      signatureMode: delivery.signatureMode,
    });
    const at = () => new Date();
    messages.push({
      id: randomUUID(),
      text: primaryText,
      sender: sender.name,
      senderId: sender.id,
      timestamp: at(),
      type: "text",
      ...(delivery.originalMessage ? { originalMessage: delivery.originalMessage } : {}),
    });
    for (const text of [...(delivery.followUps ?? []), ...(followUpSignature ? [followUpSignature] : [])]) {
      messages.push({ id: randomUUID(), text, sender: sender.name, senderId: sender.id, timestamp: at(), type: "text" });
    }
  }

  const [first, ...rest] = messages;
  await addMessageToThread(chatId, first);
  const stored = [first.id];
  for (const message of rest) {
    try {
      message.timestamp = new Date();
      await addMessageToThread(chatId, message);
      stored.push(message.id);
    } catch (dbError) {
      console.error("[deliverToPatient] Failed to store a follow-up for the portal:", errorSummary(dbError));
    }
  }

  try {
    await recordMessageVia(stored, "staff_portal");
  } catch (metaError) {
    console.error("[deliverToPatient] Failed to note the portal messages:", errorSummary(metaError));
  }
  try {
    await queueDoorbell(patientId);
  } catch (queueError) {
    console.error("[deliverToPatient] Failed to queue the doorbell:", errorSummary(queueError));
  }

  return { channel: "portal", savedMessage: first };
}

/** The patient's channel and the mode that applies to them; Telegram for a thread without one. */
async function routeFor(patientId: string | null): Promise<{ channel: PatientChannel; mode: PortalMode }> {
  if (!patientId) return { channel: "telegram", mode: "telegram" };
  const facts = await readChannelFacts(patientId);
  return { channel: decideChannel(facts), mode: facts.hasTelegramChat ? modeFromFacts(facts) : "telegram" };
}

/**
 * Sends one staff message to a patient and stores it in their thread.
 *
 * Throws what the Telegram senders throw: TelegramNotConfiguredError when no bot token is set,
 * TelegramSendError when Telegram refuses a text, TelegramMediaRefusedError when it refuses a
 * photo or audio file. On the Telegram path a failed save of the stored copy is logged, not
 * thrown; on the portal path a failed save of the message is thrown (nobody would see it).
 */
export async function deliverToPatient(input: DeliverInput): Promise<DeliverResult> {
  // Fails closed: when the channel can't be read, nothing is sent.
  const route = await routeFor(input.patientId);
  if (route.channel === "portal" && input.patientId) {
    return deliverByPortal(input, input.patientId);
  }

  const { savedMessages, ...result } = await deliverByTelegram(input);
  if (route.mode !== "telegram") {
    try {
      await recordMessageVia(savedMessages.map((m) => m.id), "staff_telegram");
    } catch (metaError) {
      // The patient already has the message; only the chart's note of how it went is missing.
      console.error("[deliverToPatient] Failed to note the Telegram messages:", errorSummary(metaError));
    }
  }
  return result;
}
