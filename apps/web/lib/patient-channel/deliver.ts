// apps/web/lib/patient-channel/deliver.ts
//
// deliverToPatient(): the one way a staff send reaches a patient
// (docs/features/patient-portal/contract.md, "The deliverToPatient() seam").
//
// Today every patient takes the Telegram path, and it does exactly what the five senders did
// on their own before (the send-text, send-photo and send-audio routes, the prescription send
// and lib/rx-cancellation.ts): the same Bot API calls in the same order, the same stored
// messages, the same error classes, so each route's answer is unchanged. The portal path
// comes later and will be chosen here, nowhere else (lib/portal/portalBoundary.test.ts).

import { randomUUID } from "crypto";
import type { TelegramMessage } from "@/db/schema";
import { addMessageToThread } from "@/lib/telegram-db-helpers";
import { FILE_LINK_SECONDS, fileLink, readFileTicket, ticketOfLink } from "@/lib/storage/fileLinks";
import {
  callTelegramBotApi,
  sendTelegramText,
  telegramSendAvailable,
  TelegramNotConfiguredError,
  TelegramSendError,
  type SignatureMode,
} from "@/lib/telegram-send";

export type PatientDelivery =
  | {
      kind: "text";
      text: string;
      signatureMode?: SignatureMode;
      omitSignature?: boolean;
      originalMessage?: string;
      followUps?: string[];
    }
  // mediaUrl: the link the route gets (a file link of this server, or an older storage link);
  // Telegram fetches a fresh file link and the stored copy keeps the address rows always kept.
  | { kind: "photo"; mediaUrl: string; caption?: string }
  | { kind: "audio"; mediaUrl: string; caption?: string };

export interface DeliverInput {
  /** The thread's chat id. */
  chatId: string;
  /** The thread's patient; null for a chat without one. Not read yet (the portal path will). */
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

/**
 * Where Telegram fetches a staff file from, and the address the thread stores for it.
 *
 * A file link of this server that still works (lib/storage/fileLinks.ts, what uploads hand
 * out) names its storage key: Telegram gets a fresh link at this server's public address, and
 * the thread stores the address such rows have always held (storageService.storedMessageAddress),
 * so stored messages keep one shape. Anything else (an expired link, a link from before file
 * links) goes to Telegram as it came, and the stored copy drops its query string, as always:
 * a link that no longer opens its file is never renewed here.
 */
async function mediaAddresses(mediaUrl: string): Promise<{ forTelegram: string; stored: string }> {
  const ticket = ticketOfLink(mediaUrl);
  const reading = ticket ? readFileTicket(ticket) : null;
  if (!reading?.ok) return { forTelegram: mediaUrl, stored: mediaUrl.split("?")[0] };
  const key = reading.storageKey;
  const { storageService } = await import("@/lib/storage");
  return {
    forTelegram: fileLink(key, FILE_LINK_SECONDS),
    stored: await storageService.storedMessageAddress(key),
  };
}

async function deliverMediaByTelegram(
  input: DeliverInput,
  delivery: Extract<PatientDelivery, { kind: "photo" | "audio" }>,
): Promise<DeliverResult> {
  const { chatId, sender } = input;
  const caption = signedCaption(delivery.kind, delivery.caption, sender.name);

  if (!(await telegramSendAvailable())) {
    throw new TelegramNotConfiguredError();
  }

  const media = await mediaAddresses(delivery.mediaUrl);

  // Photos have always gone to Telegram's own servers, whatever TELEGRAM_BOT_API_URL says;
  // audio follows the setting. Kept as it was.
  const response =
    delivery.kind === "photo"
      ? await callTelegramBotApi(
          "sendPhoto",
          { chat_id: chatId, photo: media.forTelegram, caption },
          { ignoreApiUrlSetting: true },
        )
      : await callTelegramBotApi("sendAudio", {
          chat_id: chatId,
          audio: media.forTelegram,
          caption,
        });

  if (!response.ok) {
    const details = await response.text();
    throw new TelegramMediaRefusedError(response.status, response.statusText, details);
  }

  const telegramResponse = await response.json();

  // The stored copy keeps an address that opens nothing by itself (no signature, no ticket).
  const savedMessage: TelegramMessage = {
    id: randomUUID(),
    text: caption || (delivery.kind === "photo" ? "Image" : "Audio message"),
    sender: sender.name,
    senderId: sender.id,
    timestamp: new Date(),
    type: delivery.kind === "photo" ? "image" : "audio",
    mediaUrl: media.stored,
  };

  try {
    await addMessageToThread(chatId, savedMessage);
    console.log(`[deliverToPatient] ${delivery.kind} message saved to database`);
  } catch (dbError) {
    // The patient already has it; losing our copy is bad but not worth failing the send.
    console.error(`[deliverToPatient] Failed to save the ${delivery.kind} message:`, dbError);
  }

  return { channel: "telegram", savedMessage, telegramResponse };
}

/**
 * Sends one staff message to a patient and stores it in their thread.
 *
 * Throws what the Telegram senders throw: TelegramNotConfiguredError when no bot token is set,
 * TelegramSendError when Telegram refuses a text, TelegramMediaRefusedError when it refuses a
 * photo or audio file. A failed save of the stored copy is logged, not thrown.
 */
export async function deliverToPatient(input: DeliverInput): Promise<DeliverResult> {
  const { delivery } = input;
  if (delivery.kind === "photo" || delivery.kind === "audio") {
    return deliverMediaByTelegram(input, delivery);
  }

  const { telegramResponse, savedMessage } = await sendTelegramText({
    chatId: input.chatId,
    text: delivery.text,
    senderName: input.sender.name,
    senderId: input.sender.id,
    omitSignature: delivery.omitSignature,
    signatureMode: delivery.signatureMode,
    originalMessage: delivery.originalMessage,
    followUps: delivery.followUps,
  });
  return { channel: "telegram", savedMessage, telegramResponse };
}
