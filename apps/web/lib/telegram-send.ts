// Docs: https://docs.firstline.care/clinicians/messaging/
// apps/web/lib/telegram-send.ts
//
// Sending a text message to a patient's Telegram thread, extracted from
// app/api/telegram-thread/[telegramChatId]/send-text/route.ts so the
// prescription send-to-patient route can reuse it rather than growing a second
// copy of the signature rules and the persistence fallback.

import { randomUUID } from "crypto";
import type { TelegramMessage } from "@/db/schema";
import { isDemo } from "@/lib/demo/config";
import { addMessageToThread } from "@/lib/telegram-db-helpers";
import {
  resolveMessageSignature,
  type SignatureMode,
} from "@/lib/telegram-signature";

// Re-exported so callers keep importing the send surface from one place.
export { resolveMessageSignature };
export type { SignatureMode, SignaturePlan } from "@/lib/telegram-signature";

const TELEGRAM_CLOUD_API_URL = "https://api.telegram.org";
// Read when a message is sent, not when this file loads.
const telegramBotApiUrl = () =>
  process.env.TELEGRAM_BOT_API_URL || TELEGRAM_CLOUD_API_URL;
const telegramBotToken = () => process.env.TELEGRAM_BOT_TOKEN;

export class TelegramNotConfiguredError extends Error {
  constructor() {
    super("Telegram bot token is not configured");
    this.name = "TelegramNotConfiguredError";
  }
}

export class TelegramSendError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "TelegramSendError";
  }
}

/** The Bot API methods the web app uses to reach a patient. */
export type TelegramBotMethod = "sendMessage" | "sendPhoto" | "sendAudio";

export interface TelegramBotCallOptions {
  /**
   * Always call Telegram's own servers, even when TELEGRAM_BOT_API_URL names
   * another Bot API server. Only the send-photo route sets it: it has always
   * done so, and moving it here was not meant to change where it sends.
   */
  ignoreApiUrlSetting?: boolean;
}

/**
 * Can a message be handed to Telegram at all? True when the bot token is set.
 * Also true on a demo server, which contacts nobody (see callTelegramBotApi).
 */
export async function telegramSendAvailable(): Promise<boolean> {
  return Boolean(telegramBotToken()) || (await isDemo());
}

// Starts somewhere different in each process, like a chat's own counter would.
let demoMessageId = 100_000 + Math.floor(Math.random() * 800_000);

/** A success shaped like Telegram's own answer. Nobody was contacted. */
function demoBotApiResponse(payload: Record<string, unknown>): Response {
  demoMessageId += 1;
  const chatId = Number(payload.chat_id);
  const result = {
    message_id: demoMessageId,
    from: { id: 0, is_bot: true, first_name: "Demo", username: "demo_bot" },
    chat: {
      id: Number.isFinite(chatId) ? chatId : payload.chat_id,
      type: "private",
    },
    date: Math.floor(Date.now() / 1000),
    ...(typeof payload.text === "string" ? { text: payload.text } : {}),
    ...(typeof payload.caption === "string" ? { caption: payload.caption } : {}),
  };
  return new Response(JSON.stringify({ ok: true, result }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * The one place the web app calls the Telegram Bot API
 * (lib/telegramBoundary.test.ts keeps it that way).
 *
 * Returns Telegram's HTTP response as it came, so each caller keeps its own
 * handling of a refusal. On a demo server it contacts nobody and returns a
 * success with a made-up message id (docs/features/demo-mode-plan.md, D5, D9).
 */
export async function callTelegramBotApi(
  method: TelegramBotMethod,
  payload: Record<string, unknown>,
  options: TelegramBotCallOptions = {},
): Promise<Response> {
  if (await isDemo()) {
    return demoBotApiResponse(payload);
  }

  const token = telegramBotToken();
  if (!token) {
    throw new TelegramNotConfiguredError();
  }

  const baseUrl = options.ignoreApiUrlSetting
    ? TELEGRAM_CLOUD_API_URL
    : telegramBotApiUrl();
  return fetch(`${baseUrl}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function postToTelegram(chatId: string, messageText: string) {
  // No parse_mode: plain text, so URLs auto-link and nothing needs escaping.
  const response = await callTelegramBotApi("sendMessage", {
    chat_id: chatId,
    text: messageText,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    console.error("[telegram-send] Telegram API error:", errorData);
    throw new TelegramSendError(
      `Telegram API responded with status: ${response.status}`,
      response.status,
    );
  }

  return response.json();
}

async function persistMessage(
  chatId: string,
  message: TelegramMessage,
): Promise<void> {
  try {
    await addMessageToThread(chatId, message);
  } catch (dbError) {
    // The patient already has the message; losing our copy of it is bad but
    // not worth failing the send over.
    console.error("[telegram-send] Failed to save message to database:", dbError);
  }
}

export interface SendTelegramTextInput {
  chatId: string;
  text: string;
  senderName: string;
  senderId: string | null;
  omitSignature?: boolean;
  signatureMode?: SignatureMode;
  originalMessage?: string;
  /**
   * Extra messages posted in order after the body and *before* the signature.
   *
   * This is how a prescription's access code lands as its own message with
   * nothing else in it, so a long-press copies just the digits.
   */
  followUps?: string[];
}

export interface SendTelegramTextResult {
  telegramResponse: unknown;
  savedMessage: TelegramMessage;
  /** Every message stored, in order: the body, then each follow-up that went out. */
  savedMessages: TelegramMessage[];
}

/**
 * Posts the body, then any follow-ups, then the signature.
 *
 * Only the body is fatal. Everything after it is best-effort: the message the
 * patient actually needs has already landed, so failing the whole call would
 * misreport a delivery that happened.
 */
export async function sendTelegramText({
  chatId,
  text,
  senderName,
  senderId,
  omitSignature,
  signatureMode,
  originalMessage,
  followUps = [],
}: SendTelegramTextInput): Promise<SendTelegramTextResult> {
  const { primaryText, followUpSignature } = resolveMessageSignature({
    text,
    senderName,
    omitSignature,
    signatureMode,
  });

  const telegramResponse = await postToTelegram(chatId, primaryText);

  const savedMessage: TelegramMessage = {
    id: randomUUID(),
    text: primaryText,
    sender: senderName,
    senderId,
    timestamp: new Date(),
    type: "text",
    ...(originalMessage ? { originalMessage } : {}),
  };
  await persistMessage(chatId, savedMessage);
  const savedMessages = [savedMessage];

  const trailing = [...followUps, ...(followUpSignature ? [followUpSignature] : [])];
  for (const message of trailing) {
    try {
      await postToTelegram(chatId, message);
      const followUp: TelegramMessage = {
        id: randomUUID(),
        text: message,
        sender: senderName,
        senderId,
        timestamp: new Date(),
        type: "text",
      };
      await persistMessage(chatId, followUp);
      savedMessages.push(followUp);
    } catch (followUpError) {
      console.error(
        "[telegram-send] Failed to send follow-up message:",
        followUpError,
      );
    }
  }

  return { telegramResponse, savedMessage, savedMessages };
}
