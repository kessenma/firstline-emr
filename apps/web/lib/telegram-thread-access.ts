// apps/web/lib/telegram-thread-access.ts
//
// Route helpers for a patient's Telegram conversation. Reading it, writing
// into it and its files follow one rule, canOpenTelegramChat
// (lib/storage/mediaAccess.ts): its participants, anyone who may open the
// linked patient's chart, and any signed-in staff member for a chat not
// linked to a patient yet. Anyone else gets the same 404 as for a chat that
// doesn't exist.

import { NextResponse } from "next/server";
import type { UserSession } from "@/lib/dal";
import { canOpenTelegramChat, type TelegramChatFacts } from "@/lib/storage/mediaAccess";
import { dbMediaAccessLookups } from "@/lib/storage/mediaAccessDb";

export const THREAD_NOT_FOUND = "Thread not found";

function notFound(): NextResponse {
  return NextResponse.json({ error: THREAD_NOT_FOUND }, { status: 404 });
}

async function openableChat(
  session: UserSession,
  chatId: unknown,
): Promise<TelegramChatFacts | null> {
  if (typeof chatId !== "string" || !chatId.trim()) return null;
  const chat = await dbMediaAccessLookups.telegramChat(chatId.trim());
  return chat && canOpenTelegramChat(session, chat) ? chat : null;
}

/** 404 unless the session may open this chat (see the rule above), else null. */
export async function denyUnlessThreadAccess(
  session: UserSession,
  chatId: unknown,
): Promise<NextResponse | null> {
  return (await openableChat(session, chatId)) ? null : notFound();
}
