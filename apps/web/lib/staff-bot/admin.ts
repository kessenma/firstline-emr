// apps/web/lib/staff-bot/admin.ts
// Data for the admin dashboard's Staff Telegram Bot section.
import { noticeLink } from "@firstline/shared/notifications";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  notificationDeliveries,
  pushDevices,
  staffBotLinks,
  staffBotSettings,
  users,
} from "@/db/schema";
import type {
  DeliveryLogRow,
  StaffBotAdminAction,
  StaffBotAdminOverview,
  StaffBotCoverageRow,
  StaffBotDetailLevel,
  StaffBotMode,
  StaffBotQuietHoursBehavior,
  StaffBotSettingsUpdate,
} from "@firstline/shared/staff-bot";

export type {
  DeliveryLogRow,
  StaffBotAdminAction,
  StaffBotAdminOverview,
  StaffBotCoverageRow,
  StaffBotSettingsUpdate,
};
import { staffBotText } from "@firstline/shared/staff-bot";
import { notificationService } from "@/lib/NotificationService";
import {
  effectiveModeNow,
  getOrgDisplayName,
  getStaffBotSettings,
  isStaffBotOnline,
} from "./settings";
import { enqueueStaffBotMessages, PRIORITY } from "./outbox";
import { apnsAvailable } from "@/lib/push/status";
import { unlinkUser } from "./linking";
import { cancelOpenSignInConfirmations } from "@/lib/confirmations/signIn";



export async function getStaffBotAdminOverview(): Promise<StaffBotAdminOverview> {
  const s = await getStaffBotSettings();
  // Through the push gateway (push off: false).
  const apns = await apnsAvailable();

  const [counts] = await db
    .select({
      queued: sql<number>`count(*) filter (where ${notificationDeliveries.status} in ('pending','sending'))::int`,
      sent24h: sql<number>`count(*) filter (where ${notificationDeliveries.status} = 'sent' and ${notificationDeliveries.createdAt} > now() - interval '24 hours')::int`,
      failed24h: sql<number>`count(*) filter (where ${notificationDeliveries.status} = 'failed' and ${notificationDeliveries.createdAt} > now() - interval '24 hours')::int`,
      // "folded" rows are notices merged into an earlier message, not failures to send.
      dropped24h: sql<number>`count(*) filter (where ${notificationDeliveries.status} = 'dropped' and ${notificationDeliveries.dropReason} is distinct from 'folded' and ${notificationDeliveries.createdAt} > now() - interval '24 hours')::int`,
    })
    .from(notificationDeliveries);

  const staff = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      accountType: users.accountType,
    })
    .from(users)
    .where(eq(users.authorized, true))
    .orderBy(users.lastName, users.firstName);
  const ids = staff.map((u) => u.id);

  const links = ids.length
    ? await db.select().from(staffBotLinks).where(inArray(staffBotLinks.userId, ids))
    : [];
  const linkBy = new Map(links.map((l) => [l.userId, l]));

  // Apple push only counts where this server can actually deliver it.
  const pushRows =
    ids.length && apns
      ? await db
          .selectDistinct({ userId: pushDevices.userId })
          .from(pushDevices)
          .where(
            and(
              inArray(pushDevices.userId, ids),
              eq(pushDevices.isActive, true),
              inArray(pushDevices.platform, ["ios", "android"]),
            ),
          )
      : [];
  const pushSet = new Set(pushRows.map((r) => r.userId));

  const people: StaffBotCoverageRow[] = staff.map((u) => {
    const l = linkBy.get(u.id);
    return {
      userId: u.id,
      name: [u.firstName, u.lastName].filter(Boolean).join(" "),
      email: u.email,
      accountType: u.accountType,
      hasPush: pushSet.has(u.id),
      telegram: l
        ? {
            status: l.botId === s?.botId ? l.status : "needs_relink",
            username: l.telegramUsername,
            firstName: l.telegramFirstName,
            lastDeliveryAt: l.lastDeliveryAt?.toISOString() ?? null,
            lastError: l.lastError,
          }
        : null,
    };
  });

  const reachableByTelegram = (p: StaffBotCoverageRow) =>
    !!s?.enabled && p.telegram?.status === "active";
  const push = people.filter((p) => p.hasPush && !reachableByTelegram(p)).length;
  const telegram = people.filter((p) => !p.hasPush && reachableByTelegram(p)).length;
  const both = people.filter((p) => p.hasPush && reachableByTelegram(p)).length;

  return {
    settings: {
      enabled: !!s?.enabled,
      mode: (s?.mode as StaffBotMode | null) ?? null,
      effectiveMode: await effectiveModeNow(s),
      detailLevel: (s?.detailLevel as StaffBotDetailLevel) ?? "minimal",
      quietHoursBehavior: (s?.quietHoursBehavior as StaffBotQuietHoursBehavior) ?? "drop",
      callsEnabled: !!s?.callsEnabled,
      deleteOnRead: !!s?.deleteOnRead,
      signInApproval: s?.signInApproval ?? true,
      orgDisplayName: s?.orgDisplayName ?? null,
    },
    bot: {
      configured: !!s?.botId,
      online: isStaffBotOnline(s),
      username: s?.botUsername ?? null,
      tokenHint: s?.botTokenHint ?? null,
      heartbeatAt: s?.botHeartbeatAt?.toISOString() ?? null,
      lastError: s?.botLastError ?? null,
      lastErrorAt: s?.botLastErrorAt?.toISOString() ?? null,
      apnsConfigured: apns,
    },
    stats: counts ?? { queued: 0, sent24h: 0, failed24h: 0, dropped24h: 0 },
    coverage: {
      total: people.length,
      push,
      telegram,
      both,
      neither: people.length - push - telegram - both,
      people,
    },
  };
}


const MODES = ["bot_only", "push_first", "both"];
const LEVELS = ["minimal", "standard", "full"];
const QUIET = ["drop", "silent"];

/** Validate an update from the dashboard. Returns an error message or null. */
export function validateSettingsUpdate(u: Record<string, unknown>): string | null {
  if (u.enabled !== undefined && typeof u.enabled !== "boolean") return "enabled must be true or false";
  if (u.callsEnabled !== undefined && typeof u.callsEnabled !== "boolean") return "callsEnabled must be true or false";
  if (u.deleteOnRead !== undefined && typeof u.deleteOnRead !== "boolean") return "deleteOnRead must be true or false";
  if (u.signInApproval !== undefined && typeof u.signInApproval !== "boolean") return "signInApproval must be true or false";
  if (u.mode !== undefined && !MODES.includes(u.mode as string)) return "Unknown mode";
  if (u.detailLevel !== undefined && !LEVELS.includes(u.detailLevel as string)) return "Unknown detail level";
  if (u.quietHoursBehavior !== undefined && !QUIET.includes(u.quietHoursBehavior as string)) return "Unknown quiet hours behaviour";
  if (
    u.orgDisplayName !== undefined &&
    u.orgDisplayName !== null &&
    (typeof u.orgDisplayName !== "string" || u.orgDisplayName.length > 200)
  ) {
    return "Organization name must be text, up to 200 characters";
  }
  return null;
}

export async function updateStaffBotSettings(
  update: StaffBotSettingsUpdate,
  adminUserId: string,
): Promise<void> {
  const current = await getStaffBotSettings();
  const values: Partial<typeof staffBotSettings.$inferInsert> = {
    updatedBy: adminUserId,
    updatedAt: new Date(),
  };
  if (update.enabled !== undefined) values.enabled = update.enabled;
  if (update.mode !== undefined) values.mode = update.mode;
  if (update.detailLevel !== undefined) values.detailLevel = update.detailLevel;
  if (update.quietHoursBehavior !== undefined) values.quietHoursBehavior = update.quietHoursBehavior;
  if (update.callsEnabled !== undefined) values.callsEnabled = update.callsEnabled;
  if (update.deleteOnRead !== undefined) values.deleteOnRead = update.deleteOnRead;
  if (update.signInApproval !== undefined) values.signInApproval = update.signInApproval;
  if (update.orgDisplayName !== undefined) {
    values.orgDisplayName = update.orgDisplayName?.trim() || null;
  }
  // Turning it on for the first time: remember the default mode explicitly,
  // so it doesn't change later if Apple push is added or removed.
  if (update.enabled && !current?.mode && update.mode === undefined) {
    values.mode = await effectiveModeNow(current);
  }

  await db
    .insert(staffBotSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: staffBotSettings.id, set: values });

  // Switching approvals (or the bot) off closes any open sign-in request.
  if (update.signInApproval === false || update.enabled === false) {
    await cancelOpenSignInConfirmations();
  }
}


export async function getDeliveryLog(opts: {
  status?: string;
  userId?: string;
  limit?: number;
}): Promise<DeliveryLogRow[]> {
  const conditions = [gt(notificationDeliveries.createdAt, sql`now() - interval '30 days'`)];
  if (opts.status) conditions.push(eq(notificationDeliveries.status, opts.status));
  if (opts.userId) conditions.push(eq(notificationDeliveries.userId, opts.userId));

  const rows = await db
    .select({
      id: notificationDeliveries.id,
      userId: notificationDeliveries.userId,
      firstName: users.firstName,
      lastName: users.lastName,
      kind: notificationDeliveries.kind,
      status: notificationDeliveries.status,
      dropReason: notificationDeliveries.dropReason,
      lastError: notificationDeliveries.lastError,
      attempts: notificationDeliveries.attempts,
      priority: notificationDeliveries.priority,
      createdAt: notificationDeliveries.createdAt,
      sentAt: notificationDeliveries.sentAt,
    })
    .from(notificationDeliveries)
    .innerJoin(users, eq(users.id, notificationDeliveries.userId))
    .where(and(...conditions))
    .orderBy(desc(notificationDeliveries.createdAt))
    .limit(Math.min(Math.max(opts.limit ?? 100, 1), 500));

  // Deliberately no message text: it is cleared once sent, and the log is
  // for "did it arrive", not for reading notices.
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    name: [r.firstName, r.lastName].filter(Boolean).join(" "),
    kind: r.kind,
    status: r.status,
    dropReason: r.dropReason,
    lastError: r.lastError,
    attempts: r.attempts,
    priority: r.priority,
    createdAt: r.createdAt.toISOString(),
    sentAt: r.sentAt?.toISOString() ?? null,
  }));
}


/** Returns how many people it applied to. */
export async function runStaffBotAdminAction(
  action: StaffBotAdminAction,
  userIds: string[],
): Promise<number> {
  const ids = Array.from(new Set(userIds)).slice(0, 500);
  if (ids.length === 0) return 0;

  if (action === "test") {
    const org = await getOrgDisplayName();
    const linked = await db
      .select({ userId: staffBotLinks.userId })
      .from(staffBotLinks)
      .where(and(inArray(staffBotLinks.userId, ids), eq(staffBotLinks.status, "active")));
    await enqueueStaffBotMessages(
      linked.map((l) => ({
        userId: l.userId,
        kind: "test",
        text: `${staffBotText.test({ org })} (Sent by an admin to check that notices reach you.)`,
        priority: PRIORITY.call,
      })),
    );
    return linked.length;
  }

  if (action === "disconnect") {
    let n = 0;
    for (const id of ids) if (await unlinkUser(id)) n++;
    return n;
  }

  // remind: an in-app nudge for people who haven't connected.
  const linked = new Set(
    (
      await db
        .select({ userId: staffBotLinks.userId })
        .from(staffBotLinks)
        .where(inArray(staffBotLinks.userId, ids))
    ).map((l) => l.userId),
  );
  const notLinked = ids.filter((id) => !linked.has(id));
  if (notLinked.length > 0) {
    await notificationService.send({
      type: "system_notification",
      message:
        "You can get notices in Telegram when the app is closed. Connect it in Profile → Notification settings.",
      subject: "Connect Telegram",
      recipientIds: notLinked,
      redirectTo: noticeLink("account.telegram_remind"),
      // It's about Telegram; don't send it there.
      external: false,
    });
  }
  return notLinked.length;
}
