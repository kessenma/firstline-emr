// apps/web/lib/delivery/index.ts
// The one place that tells people about something outside the app.
//
// Callers:
//   - lib/NotificationService.ts, for everything that also leaves an in-app
//     notification. Routes go through NotificationService, not through here.
//   - The few senders with no row in `notifications` (admin announcements;
//     later patient messages, calls and staff-bot test messages).
//
// Nothing outside this folder should import pushNotificationService. Today the
// only channel is Apple push; the staff Telegram bot is added here later. See
// docs/features/staff-bot-plan.md.

import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { userSettings } from "@/db/schema";
import { pushNotificationService } from "../pushNotifications";
import {
  filterByPreferences,
  type DeliveryPreferences,
  type NotificationCategory,
} from "./preferences";

export { filterByPreferences } from "./preferences";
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
}

export interface DeliverExternalResult {
  /** Users a push was requested for, after preferences. */
  pushUserIds: string[];
}

/** Load the settings `filterByPreferences` needs. */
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
      quietHoursEnabled: userSettings.quietHoursEnabled,
      quietHoursStart: userSettings.quietHoursStart,
      quietHoursEnd: userSettings.quietHoursEnd,
      quietHoursTimezone: userSettings.quietHoursTimezone,
    })
    .from(userSettings)
    .where(inArray(userSettings.userId, userIds));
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
  const {
    userIds,
    title,
    body,
    data,
    category,
    respectPreferences = true,
  } = options;

  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { pushUserIds: [] };

  let recipients = uniqueIds;
  if (respectPreferences) {
    try {
      const settings = await loadDeliveryPreferences(uniqueIds);
      recipients = filterByPreferences(uniqueIds, settings, category);
    } catch (error) {
      console.error("❌ Failed to load notification preferences:", error);
      return { pushUserIds: [] };
    }
  }

  if (recipients.length === 0) return { pushUserIds: [] };

  // pushNotificationService logs and swallows its own errors.
  await pushNotificationService.sendNotificationToUsers(recipients, {
    title,
    body,
    data: data ?? {},
  });

  return { pushUserIds: recipients };
}
