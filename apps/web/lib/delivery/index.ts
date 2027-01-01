// apps/web/lib/delivery/index.ts
// The one place that tells people about something outside the app.
//
// Callers:
//   - lib/NotificationService.ts, for everything that also leaves an in-app
//     notification. Routes go through NotificationService, not through here.
//   - The few senders with no row in `notifications` (admin announcements,
//     patient messages, calls).
//
// Channels: Apple push (sendAlerts in lib/push/gateway.ts) and the staff Telegram
// bot (lib/staff-bot). Which one each person gets depends on the bot's mode
// (routing.ts). Nothing outside this folder sends alerts (boundary.test.ts).
// See docs/features/staff-bot-plan.md.

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { userSettings, users } from "@/db/schema";
import { sendAlerts } from "../push/gateway";
import { effectiveModeNow, getStaffBotSettings } from "../staff-bot/settings";
import {
  classifyByPreferences,
  type DeliveryPreferences,
  type NotificationCategory,
} from "./preferences";
import { routeChannels } from "./routing";
import { withPushServer } from "../notifications/pushData";
import { getOrgProfile } from "../org/profile";
import {
  enqueueStaffBotNotice,
  linkedUserIds,
  usersWithPushDevice,
  type StaffBotNotice,
} from "./staffBot";
import {
  pushNoticeContent,
  type StaffBotQuietHoursBehavior,
} from "@firstline/shared/staff-bot";

export { filterByPreferences, classifyByPreferences } from "./preferences";
export type { NotificationCategory, DeliveryPreferences } from "./preferences";

export interface DeliverExternalOptions {
  userIds: string[];
  title: string;
  body: string;
  /** Passed through to the app for routing a tap. */
  data?: Record<string, unknown>;
  category?: NotificationCategory;
  /**
   * false skips each person's toggles and quiet hours. Only admin
   * announcements use it, and the admin docs say so.
   */
  respectPreferences?: boolean;

  // For the staff bot
  /** Template key; defaults to data.type, then category. */
  kind?: string;
  /** Row in `notifications`, if there is one. */
  notificationId?: string | null;
  /** Makes the Telegram enqueue idempotent when there's no notificationId. */
  dedupeScope?: string | null;
  senderId?: string | null;
  /** Where the Telegram button leads, inside the app. */
  targetPath?: string | null;
  priority?: number;
  collapseKey?: string | null;
  ttlMs?: number;
  /** People not to tell on Telegram (they were told another way, e.g. an edited call notice). */
  skipBotFor?: string[];
  /**
   * Notices with the same key, while the earlier one is unread and recent,
   * update that Telegram message ("3 new messages") instead of sending another.
   */
  coalesceKey?: string;
}

export interface DeliverExternalResult {
  /** Users a push was requested for. */
  pushUserIds: string[];
  /** Users a Telegram notice was queued for. */
  botUserIds: string[];
}

/** Load the settings the preference filter needs. */
export async function loadDeliveryPreferences(
  userIds: string[],
): Promise<DeliveryPreferences[]> {
  if (userIds.length === 0) return [];
  return db
    .select({
      userId: userSettings.userId,
      pushNotificationsEnabled: userSettings.pushNotificationsEnabled,
      notifyInternalMessages: userSettings.notifyInternalMessages,
      notifyPatientMessages: userSettings.notifyPatientMessages,
      notifyPatientActions: userSettings.notifyPatientActions,
      notifyCalls: userSettings.notifyCalls,
      notifyCaseList: userSettings.notifyCaseList,
      quietHoursEnabled: userSettings.quietHoursEnabled,
      quietHoursStart: userSettings.quietHoursStart,
      quietHoursEnd: userSettings.quietHoursEnd,
      quietHoursTimezone: userSettings.quietHoursTimezone,
    })
    .from(userSettings)
    .where(inArray(userSettings.userId, userIds));
}

/** The ids among `ids` whose account is approved (authorized = true). */
async function approvedUserIds(ids: string[]): Promise<string[]> {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, ids), eq(users.authorized, true)));
  const ok = new Set(rows.map((r) => r.id));
  return ids.filter((id) => ok.has(id));
}

/**
 * Tell `userIds` about something outside the app, on whichever channels they
 * can be reached.
 *
 * Never throws: a delivery failure must not fail the action that caused it.
 */
export async function deliverExternal(
  options: DeliverExternalOptions,
): Promise<DeliverExternalResult> {
  const { userIds, title, body, data, category, respectPreferences = true } = options;
  const none: DeliverExternalResult = { pushUserIds: [], botUserIds: [] };

  const asked = Array.from(new Set(userIds.filter(Boolean)));
  if (asked.length === 0) return none;

  // 0. Approved accounts only: a denied or not yet reviewed account hears nothing.
  let uniqueIds: string[];
  try {
    uniqueIds = await approvedUserIds(asked);
  } catch (error) {
    console.error("❌ Failed to check recipients' accounts:", error);
    return none;
  }
  if (uniqueIds.length === 0) return none;

  // 1. Each person's toggles and quiet hours.
  let sendIds = uniqueIds;
  let quietIds: string[] = [];
  if (respectPreferences) {
    try {
      const outcomes = classifyByPreferences(
        uniqueIds,
        await loadDeliveryPreferences(uniqueIds),
        category,
      );
      sendIds = uniqueIds.filter((id) => outcomes.get(id) === "send");
      quietIds = uniqueIds.filter((id) => outcomes.get(id) === "quiet");
    } catch (error) {
      console.error("❌ Failed to load notification preferences:", error);
      return none;
    }
  }
  if (sendIds.length === 0 && quietIds.length === 0) return none;

  // 2. Which channel for whom. A broken bot setup falls back to push only.
  let settings = null;
  let route = { push: sendIds, bot: [] as string[], botSilent: [] as string[] };
  try {
    settings = await getStaffBotSettings();
    if (settings?.enabled) {
      const candidates = [...sendIds, ...quietIds];
      const mode = await effectiveModeNow(settings);
      route = routeChannels({
        botEnabled: true,
        mode,
        sendIds,
        quietIds,
        linked: await linkedUserIds(candidates, settings),
        hasPushDevice:
          mode === "push_first" ? await usersWithPushDevice(sendIds) : new Set(),
        quietHoursBehavior: settings.quietHoursBehavior as StaffBotQuietHoursBehavior,
      });
    }
  } catch (error) {
    console.error("❌ Staff bot routing failed; using push only:", error);
    settings = null;
    route = { push: sendIds, bot: [], botSilent: [] };
  }

  if (options.skipBotFor?.length) {
    const skip = new Set(options.skipBotFor);
    route.bot = route.bot.filter((id) => !skip.has(id));
    route.botSilent = route.botSilent.filter((id) => !skip.has(id));
  }

  // 3. Send.
  const botNotice: StaffBotNotice = {
    key: options.kind ?? (data?.type as string | undefined) ?? category ?? "notification",
    title,
    body,
    senderId: options.senderId,
    notificationId: options.notificationId,
    dedupeScope: options.dedupeScope,
    targetPath: options.targetPath,
    priority: options.priority,
    collapseKey: options.coalesceKey ?? options.collapseKey,
    coalesce: !!options.coalesceKey,
    ttlMs: options.ttlMs,
  };
  let botUserIds: string[] = [];
  if (settings?.enabled && (route.bot.length > 0 || route.botSilent.length > 0)) {
    try {
      botUserIds = await enqueueStaffBotNotice(
        botNotice,
        settings,
        route.bot,
        route.botSilent,
      );
    } catch (error) {
      console.error("❌ Failed to queue staff bot notices:", error);
    }
  }

  if (route.push.length > 0) {
    // Patient notices say only as much as the organisation's push detail level
    // allows (admin Privacy Settings; default minimal: no patient name, no
    // message text). getOrgProfile never throws and falls back to minimal.
    const { pushDetailLevel } = await getOrgProfile();
    const pushed = pushNoticeContent({
      key: options.kind ?? (data?.type as string | undefined) ?? category ?? "notification",
      level: pushDetailLevel,
      title,
      body,
    });
    // sendAlerts logs and swallows its own errors. Through the push gateway, what it
    // can't deliver goes to the staff bot for linked people who weren't told there
    // already (lib/push/sender.ts); the old path ignores the third argument.
    await sendAlerts(
      route.push,
      {
        title: pushed.title,
        body: pushed.body,
        // `server` on every push, rows or not: the phone checks it's signed in here.
        data: withPushServer(data),
        ...(options.collapseKey ? { collapseKey: options.collapseKey } : {}),
        ...(options.ttlMs !== undefined ? { ttlMs: options.ttlMs } : {}),
      },
      {
        staffBotNotice: botNotice,
        alreadyByBot: [...botUserIds, ...(options.skipBotFor ?? [])],
      },
    );
  }

  return { pushUserIds: route.push, botUserIds };
}
