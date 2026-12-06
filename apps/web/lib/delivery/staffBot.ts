// apps/web/lib/delivery/staffBot.ts
// The staff bot channel of deliverExternal: who is linked, what the notice
// says at the admin's detail level, and putting it in the outbox.
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { pushDevices, staffBotLinks, users, type StaffBotSettings } from "@/db/schema";
import {
  renderStaffBotNotice,
  STAFF_BOT_BUTTON_LABEL,
  type StaffBotDetailLevel,
} from "@firstline/shared/staff-bot";
import { enqueueStaffBotMessages, PRIORITY, type OutboxMessage } from "../staff-bot/outbox";

/** The address staff open the app at. Buttons in Telegram point here. */
export function publicBaseUrl(): string {
  return (process.env.PUBLIC_URL || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
}

/** Users with an active link to the bot that's running now. */
export async function linkedUserIds(
  userIds: string[],
  settings: StaffBotSettings,
): Promise<Set<string>> {
  if (userIds.length === 0 || !settings.botId) return new Set();
  const rows = await db
    .select({ userId: staffBotLinks.userId })
    .from(staffBotLinks)
    .where(
      and(
        inArray(staffBotLinks.userId, userIds),
        eq(staffBotLinks.status, "active"),
        eq(staffBotLinks.botId, settings.botId),
      ),
    );
  return new Set(rows.map((r) => r.userId));
}

/** Users with an active device for alert pushes (not the VoIP-only kind). */
export async function usersWithPushDevice(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ userId: pushDevices.userId })
    .from(pushDevices)
    .where(
      and(
        inArray(pushDevices.userId, userIds),
        eq(pushDevices.isActive, true),
        inArray(pushDevices.platform, ["ios", "android"]),
      ),
    );
  return new Set(rows.flatMap((r) => (r.userId ? [r.userId] : [])));
}

export async function displayName(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const [u] = await db
    .select({ firstName: users.firstName, lastName: users.lastName, accountType: users.accountType })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u) return null;
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  if (!name) return null;
  return u.accountType === "Doctor" ? `Dr. ${name}` : name;
}

export interface StaffBotNotice {
  /** Template key; see packages/shared/src/staff-bot/templates.ts. */
  key: string;
  title: string;
  body: string;
  senderId?: string | null;
  /** Row in `notifications`, if there is one. */
  notificationId?: string | null;
  /** Makes the enqueue idempotent when there is no notificationId. */
  dedupeScope?: string | null;
  /** Where the button leads, inside the app. */
  targetPath?: string | null;
  priority?: number;
  collapseKey?: string | null;
  ttlMs?: number;
}

/** Put one notice per user in the outbox. Returns the users enqueued. */
export async function enqueueStaffBotNotice(
  notice: StaffBotNotice,
  settings: StaffBotSettings,
  userIds: string[],
  silentUserIds: string[] = [],
): Promise<string[]> {
  const all = [...userIds.map((id) => ({ id, silent: false })), ...silentUserIds.map((id) => ({ id, silent: true }))];
  if (all.length === 0) return [];

  const text = renderStaffBotNotice({
    key: notice.key,
    level: (settings.detailLevel as StaffBotDetailLevel) ?? "minimal",
    title: notice.title,
    body: notice.body,
    senderName: await displayName(notice.senderId),
  });
  const base = publicBaseUrl();
  const scope = notice.notificationId ?? notice.dedupeScope ?? null;

  const messages: OutboxMessage[] = all.map(({ id: userId, silent }) => {
    const id = randomUUID();
    return {
      id,
      userId,
      kind: notice.key,
      text,
      notificationId: notice.notificationId ?? null,
      dedupeKey: scope ? `${scope}:${userId}:staff_bot` : null,
      collapseKey: notice.collapseKey ?? null,
      priority: notice.priority ?? PRIORITY.normal,
      // An opaque link: the /go page looks up where to go after sign-in.
      buttonUrl: base ? `${base}/go/${id}` : null,
      buttonLabel: STAFF_BOT_BUTTON_LABEL,
      targetPath: notice.targetPath ?? "/notifications",
      silent,
      ttlMs: notice.ttlMs,
    };
  });

  await enqueueStaffBotMessages(messages);
  return all.map((a) => a.id);
}
