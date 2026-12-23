// apps/web/lib/portal/messageVia.ts
//
// Which way a message of a portal-enabled patient travelled (`portal_message_meta`,
// docs/features/patient-portal/contract.md → Tables): `staff_portal` for a staff message stored
// for the portal, `staff_telegram` for a staff message that went by Telegram to a patient whose
// mission is portal or chooser, `telegram` for what such a patient wrote in Telegram (the
// "sent on Telegram" mark, Q5). Patients of Telegram missions get no rows.

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { portalMessageMeta } from "@/db/schema/patientPortal";
import { telegramMessages } from "@/db/schema/telegramMessages";
import { telegramThreads } from "@/db/schema/telegramThreads";
import type { MessageVia } from "@firstline/shared/patient-portal";
import { channelForPatient } from "@/lib/patient-channel/decide";
import { errorSummary } from "@/lib/errorSummary";

/** How many "sent on Telegram" message ids the staff chart gets at most (the newest). */
export const SENT_ON_TELEGRAM_LIMIT = 500;

/**
 * Notes the way for stored messages. A message already noted keeps its first way. Throws on a
 * database error; callers on the Telegram path catch it (the patient already has the message).
 */
export async function recordMessageVia(messageIds: string[], via: MessageVia): Promise<void> {
  const ids = [...new Set(messageIds.filter((id) => typeof id === "string" && id !== ""))];
  if (ids.length === 0) return;
  await db
    .insert(portalMessageMeta)
    .values(ids.map((messageId) => ({ messageId, via })))
    .onConflictDoNothing({ target: portalMessageMeta.messageId });
}

/**
 * save-message (the bot saved what a patient wrote in Telegram): when that patient's replies go
 * to the portal, the message is noted `telegram` so the chart marks it "sent on Telegram" (Q5).
 * Never throws: the patient's message is saved either way.
 */
export async function markSentOnTelegram(patientId: string | null, messageId: string): Promise<void> {
  if (!patientId) return;
  try {
    if ((await channelForPatient(patientId)) === "portal") {
      await recordMessageVia([messageId], "telegram");
    }
  } catch (error) {
    console.error("[portal][messageVia] Could not note a message sent on Telegram:", errorSummary(error));
  }
}

/** Ids of the messages in a chat's thread that the patient sent on Telegram while on the portal. */
export async function sentOnTelegramIds(chatId: string): Promise<string[]> {
  const rows = await db
    .select({ id: portalMessageMeta.messageId })
    .from(portalMessageMeta)
    .innerJoin(telegramMessages, eq(telegramMessages.id, portalMessageMeta.messageId))
    .innerJoin(telegramThreads, eq(telegramThreads.id, telegramMessages.threadId))
    .where(and(eq(telegramThreads.chatId, chatId), eq(portalMessageMeta.via, "telegram")))
    .orderBy(desc(portalMessageMeta.createdAt))
    .limit(SENT_ON_TELEGRAM_LIMIT);
  return rows.map((r) => r.id);
}
