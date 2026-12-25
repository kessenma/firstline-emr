// apps/web/lib/staff-bot/outbox.ts
// Putting messages in the staff bot's outbox. The telegram-bots container sends
// them, paced under Telegram's limits; see apps/telegram-bots/outbox.go.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  notificationDeliveries,
  type NewNotificationDelivery,
} from "@/db/schema";

export const OUTBOX_CHANNEL = "staff_bot_outbox";

/** Priority: lower goes first. */
export const PRIORITY = { call: 0, normal: 1, bulk: 2 } as const;

/** How long a message may wait in the queue before it's pointless. */
export const DEFAULT_TTL_MS: Record<string, number> = {
  call_invite: 45 * 1000,
  // A sign-in confirmation is useless once it expires (2 minutes).
  sign_in: 2 * 60 * 1000,
  link_event: 60 * 60 * 1000,
  test: 10 * 60 * 1000,
  system_notification: 24 * 60 * 60 * 1000,
  default: 6 * 60 * 60 * 1000,
};

export interface OutboxMessage {
  /** Set it to know the id before insert (e.g. for the /go/<id> button). */
  id?: string;
  userId: string;
  kind: string;
  text: string;
  notificationId?: string | null;
  dedupeKey?: string | null;
  collapseKey?: string | null;
  priority?: number;
  buttonUrl?: string | null;
  buttonLabel?: string | null;
  targetPath?: string | null;
  silent?: boolean;
  /** Only for link events, which go to a chat that may not be linked. */
  chatId?: number | null;
  ttlMs?: number;
  action?: "send" | "edit" | "delete";
  targetDeliveryId?: string | null;
  /** Buttons that answer back to the bot (confirmations only). */
  callbackButtons?: { text: string; data: string }[][] | null;
}

/**
 * Insert messages and wake the telegram-bots container. Rows with a dedupe key
 * that already exists are skipped. Returns the ids of the rows inserted.
 */
export async function enqueueStaffBotMessages(
  messages: OutboxMessage[],
): Promise<string[]> {
  if (messages.length === 0) return [];
  const now = Date.now();
  const rows: NewNotificationDelivery[] = messages.map((m) => ({
    ...(m.id ? { id: m.id } : {}),
    channel: "staff_bot",
    userId: m.userId,
    kind: m.kind,
    text: m.text,
    notificationId: m.notificationId ?? null,
    dedupeKey: m.dedupeKey ?? null,
    collapseKey: m.collapseKey ?? null,
    priority: m.priority ?? PRIORITY.normal,
    buttonUrl: m.buttonUrl ?? null,
    buttonLabel: m.buttonLabel ?? null,
    targetPath: m.targetPath ?? null,
    silent: m.silent ?? false,
    chatId: m.chatId ?? null,
    action: m.action ?? "send",
    targetDeliveryId: m.targetDeliveryId ?? null,
    callbackButtons: m.callbackButtons ?? null,
    expiresAt: new Date(
      now + (m.ttlMs ?? DEFAULT_TTL_MS[m.kind] ?? DEFAULT_TTL_MS.default),
    ),
  }));

  const inserted = await db
    .insert(notificationDeliveries)
    .values(rows)
    .onConflictDoNothing({ target: notificationDeliveries.dedupeKey })
    .returning({ id: notificationDeliveries.id });

  if (inserted.length > 0) await wakeOutbox();
  return inserted.map((r) => r.id);
}

/** Tell the telegram-bots container there's work. It also polls, so this is best effort. */
export async function wakeOutbox(): Promise<void> {
  try {
    await db.execute(sql`SELECT pg_notify(${OUTBOX_CHANNEL}, '')`);
  } catch (error) {
    console.error("[staff-bot] pg_notify failed (the server will poll):", error);
  }
}
