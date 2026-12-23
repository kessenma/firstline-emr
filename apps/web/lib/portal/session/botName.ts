// apps/web/lib/portal/session/botName.ts
//
// The patient bot's username (NEXT_PUBLIC_TELEGRAM_BOT_NAME, without "@"), for t.me links and
// the sign-in QR. Null when it isn't set: the pages then show no QR and no "Open Telegram"
// button, and the text says to send the number to the clinic's Telegram bot.

import { PAIRING_START_PREFIX } from "@firstline/shared/patient-portal";

export function telegramBotName(value: string | undefined = process.env.NEXT_PUBLIC_TELEGRAM_BOT_NAME): string | null {
  const bot = (value ?? "").trim().replace(/^@/, "");
  return /^[A-Za-z0-9_]{3,64}$/.test(bot) ? bot : null;
}

/** t.me/<bot>?start=pp_<code>, or "" without a bot name. */
export function pairingBotLink(code: string, botName: string | null = telegramBotName()): string {
  return botName ? `https://t.me/${botName}?start=${PAIRING_START_PREFIX}${code}` : "";
}
