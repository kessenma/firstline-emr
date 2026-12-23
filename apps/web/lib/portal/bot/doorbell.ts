// apps/web/lib/portal/bot/doorbell.ts
//
// The one portal file that calls the Telegram Bot API (lib/portal/portalBoundary.test.ts lists
// it): it sends a bot notice (the doorbell, an invite, the mode-change notice) to a patient's
// chat. It takes only a NoticeMessage, which only lib/portal/notices/texts.ts makes: fixed words
// in the patient's language with the clinic's name, never message content (D4, D8).
//
// Through callTelegramBotApi, so a demo server contacts nobody (it answers a made-up success).
// The answer is read into a SendResult for the rules (lib/portal/notices/rules.ts → afterSend).
// Nothing from Telegram's answer is logged here.

import { callTelegramBotApi, TelegramNotConfiguredError } from "@/lib/telegram-send";
import type { NoticeMessage } from "@/lib/portal/notices/texts";
import type { SendResult } from "@/lib/portal/notices/rules";

/** How long one send may take before the tick moves on (the tick answers within 8 s). */
export const SEND_TIMEOUT_MS = 4_000;

/** The Bot API body for a notice: plain text, no link preview, one inline keyboard. */
export function noticePayload(chatId: string, notice: NoticeMessage): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text: notice.text,
    link_preview_options: { is_disabled: true },
  };
  if (notice.buttons.length > 0) {
    payload.reply_markup = {
      inline_keyboard: notice.buttons.map((row) => row.map((b) => ({ text: b.text, callback_data: b.data }))),
    };
  }
  return payload;
}

/** Reads Telegram's answer: the message id, or the status and `retry_after` of a refusal. */
export async function readBotAnswer(response: Response): Promise<SendResult> {
  const body = (await response.json().catch(() => null)) as {
    ok?: boolean;
    result?: { message_id?: unknown };
    parameters?: { retry_after?: unknown };
  } | null;
  if (response.ok && body?.ok !== false) {
    const id = body?.result?.message_id;
    return { ok: true, messageId: typeof id === "number" && Number.isFinite(id) ? id : null };
  }
  const retry = body?.parameters?.retry_after;
  return {
    ok: false,
    status: response.status,
    retryAfterSec: typeof retry === "number" && Number.isFinite(retry) ? retry : null,
    code: `http_${response.status}`,
  };
}

const timeout = (ms: number) =>
  new Promise<"timeout">((resolve) => {
    const t = setTimeout(() => resolve("timeout"), ms);
    (t as { unref?: () => void }).unref?.();
  });

/** Sends one notice. Never throws: every outcome is a SendResult. */
export async function sendNotice(chatId: string, notice: NoticeMessage): Promise<SendResult> {
  try {
    const answer = await Promise.race([callTelegramBotApi("sendMessage", noticePayload(chatId, notice)), timeout(SEND_TIMEOUT_MS)]);
    if (answer === "timeout") return { ok: false, status: null, retryAfterSec: null, code: "timeout" };
    return await readBotAnswer(answer);
  } catch (error) {
    if (error instanceof TelegramNotConfiguredError) {
      return { ok: false, status: null, retryAfterSec: null, code: "not_configured" };
    }
    return { ok: false, status: null, retryAfterSec: null, code: "network" };
  }
}
