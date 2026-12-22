// apps/web/lib/delivery/staffBot.ts
// The staff bot channel of deliverExternal: who is linked, what the notice
// says at the admin's detail level, and putting it in the outbox.
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  notificationDeliveries,
  pushDevices,
  staffBotLinks,
  userNotifications,
  users,
  type StaffBotSettings,
} from "@/db/schema";
import {
  renderStaffBotCoalesced,
  renderStaffBotNotice,
  STAFF_BOT_BUTTON_LABEL,
  type StaffBotDetailLevel,
} from "@firstline/shared/staff-bot";
import { enqueueStaffBotMessages, PRIORITY, type OutboxMessage } from "../staff-bot/outbox";
import { isClinician } from "@firstline/shared/user";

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
  return isClinician(u.accountType) ? `Dr. ${name}` : name;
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
  /** With collapseKey: update an earlier unread notice instead of sending another. */
  coalesce?: boolean;
  ttlMs?: number;
}

/** How recent an earlier notice must be to fold a new one into it. */
export const COALESCE_WINDOW_MINUTES = 15;

interface EarlierNotice {
  id: string;
  status: string;
  /** Notices already folded into it, counting itself. */
  count: number;
}

/**
 * Per user, the most recent notice with this collapse key that a new one can
 * be folded into: sent or waiting, recent, and its notification still unread.
 */
async function foldableNotices(
  collapseKey: string,
  userIds: string[],
): Promise<Map<string, EarlierNotice>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([notificationDeliveries.userId], {
      id: notificationDeliveries.id,
      userId: notificationDeliveries.userId,
      status: notificationDeliveries.status,
      notificationId: notificationDeliveries.notificationId,
      createdAt: notificationDeliveries.createdAt,
    })
    .from(notificationDeliveries)
    .where(
      and(
        eq(notificationDeliveries.collapseKey, collapseKey),
        eq(notificationDeliveries.action, "send"),
        inArray(notificationDeliveries.userId, userIds),
        inArray(notificationDeliveries.status, ["pending", "sending", "sent"]),
        sql`${notificationDeliveries.createdAt} > now() - make_interval(mins => ${COALESCE_WINDOW_MINUTES})`,
      ),
    )
    .orderBy(notificationDeliveries.userId, sql`${notificationDeliveries.createdAt} desc`);
  if (rows.length === 0) return new Map();

  const withNotification = rows.filter((r) => r.notificationId);
  const read = new Set(
    withNotification.length
      ? (
          await db
            .select({ notificationId: userNotifications.notificationId, userId: userNotifications.userId })
            .from(userNotifications)
            .where(
              and(
                inArray(userNotifications.notificationId, withNotification.map((r) => r.notificationId!)),
                eq(userNotifications.read, true),
              ),
            )
        ).map((r) => `${r.notificationId}:${r.userId}`)
      : [],
  );

  const ids = rows.map((r) => r.id);
  const folded = await db
    .select({ target: notificationDeliveries.targetDeliveryId, n: sql<number>`count(*)::int` })
    .from(notificationDeliveries)
    .where(
      and(
        inArray(notificationDeliveries.targetDeliveryId, ids),
        eq(notificationDeliveries.action, "edit"),
        eq(notificationDeliveries.kind, "coalesced"),
      ),
    )
    .groupBy(notificationDeliveries.targetDeliveryId);
  const foldedBy = new Map(folded.map((f) => [f.target, f.n]));

  const out = new Map<string, EarlierNotice>();
  for (const r of rows) {
    if (r.notificationId && read.has(`${r.notificationId}:${r.userId}`)) continue;
    out.set(r.userId, { id: r.id, status: r.status, count: 1 + (foldedBy.get(r.id) ?? 0) });
  }
  return out;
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

  const senderName = await displayName(notice.senderId);
  const text = renderStaffBotNotice({
    key: notice.key,
    level: (settings.detailLevel as StaffBotDetailLevel) ?? "minimal",
    title: notice.title,
    body: notice.body,
    senderName,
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

  if (!notice.coalesce || !notice.collapseKey) {
    await enqueueStaffBotMessages(messages);
    return all.map((a) => a.id);
  }

  // Fold into an earlier unread notice where there is one.
  const earlier = await foldableNotices(notice.collapseKey, all.map((a) => a.id));
  const fresh: OutboxMessage[] = [];
  const edits: OutboxMessage[] = [];
  for (const m of messages) {
    const prev = earlier.get(m.userId);
    if (!prev) {
      fresh.push(m);
      continue;
    }
    const folded = renderStaffBotCoalesced({
      key: notice.key,
      level: (settings.detailLevel as StaffBotDetailLevel) ?? "minimal",
      title: notice.title,
      body: notice.body,
      senderName,
      count: prev.count + 1,
    });
    if (prev.status === "pending") {
      // Not sent yet: just change what it will say.
      const changed = await db
        .update(notificationDeliveries)
        .set({ text: folded })
        .where(
          and(
            eq(notificationDeliveries.id, prev.id),
            eq(notificationDeliveries.status, "pending"),
          ),
        )
        .returning({ id: notificationDeliveries.id });
      if (changed.length > 0) {
        // A row that is never sent, so the count keeps going up.
        await db
          .insert(notificationDeliveries)
          .values({
            userId: m.userId,
            kind: "coalesced",
            notificationId: m.notificationId ?? null,
            dedupeKey: m.dedupeKey ?? null,
            collapseKey: m.collapseKey ?? null,
            action: "edit",
            targetDeliveryId: prev.id,
            status: "dropped",
            dropReason: "folded",
            expiresAt: new Date(),
          })
          .onConflictDoNothing({ target: notificationDeliveries.dedupeKey });
        continue;
      }
    }
    edits.push({
      ...m,
      id: undefined,
      kind: "coalesced",
      text: folded,
      action: "edit",
      targetDeliveryId: prev.id,
      // Keep the first message's button.
      buttonUrl: base ? `${base}/go/${prev.id}` : null,
    });
  }
  await enqueueStaffBotMessages([...fresh, ...edits]);
  return all.map((a) => a.id);
}
