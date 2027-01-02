// Docs: https://docs.firstline.care/developers/notifications/
// apps/web/lib/NotificationService.ts
import { noticeLinks } from "@firstline/shared/notifications";
import { db } from "@/db";
import {
  notifications,
  userNotifications,
  notificationRecipients,
  userMessages,
  users,
  admins,
  type Notification,
} from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { deliverExternal, type NotificationCategory } from "./delivery";
import { type StoredAccountType, CLINICIAN } from "@firstline/shared/user";
import { personSpecialtyNames } from "@/lib/specialties/read";
import { recipientsInPatientsSpace } from "@/lib/demo/notificationSpace";
import { rowPushData } from "@/lib/notifications/pushData";
import { isModuleEnabled, noticeModule } from "@/lib/modules";
import type { NoticeKindId } from "@firstline/shared/notifications";

// Notification types from the schema
export type NotificationType =
  | "message"
  | "alert"
  | "profile_update_approved"
  | "profile_update_denied"
  | "profile_update_request"
  | "patient_update"
  | "system_notification"
  | "new_user_signup"
  | "specialty_no_clinicians"
  | "missed_call";

export type AccountType = StoredAccountType;

// Defined next to the preference filter that interprets it.
export type { NotificationCategory };

export interface SendNotificationOptions {
  type: NotificationType;
  message: string;
  recipientIds: string[];
  title?: string;
  subject?: string;
  patientId?: string;
  redirectTo?: string;
  sourceId?: string;
  category?: NotificationCategory;
  /**
   * The catalog kind (@firstline/shared/notifications). Its module decides whether the notice
   * goes out at all (org-modules plan, D12); without it a case-list notice counts as surgery.
   */
  notice?: NoticeKindId;
  /**
   * Extra fields for the push payload, merged over the defaults (type,
   * notificationId, patientId, redirectTo). The app routes taps and some
   * screens on `type`, e.g. the waiting room listens for "account_approved".
   */
  pushData?: Record<string, unknown>;
  /**
   * false: in-app only, nothing outside the app. For notices about the
   * notification channels themselves ("Telegram connected"), which would
   * otherwise arrive in the channel they describe.
   */
  external?: boolean;
  /** People not to tell on Telegram; see DeliverExternalOptions.skipBotFor. */
  skipBotFor?: string[];
  /** The colleague who caused it, named in Telegram notices. Defaults to sourceId. */
  senderId?: string | null;
  /** Fold notices about the same thing into one Telegram message; see DeliverExternalOptions.coalesceKey. */
  coalesceKey?: string;
}

export interface NotificationResult {
  notification: Notification;
  totalCount: number;
  pushSentCount: number;
}

export interface SendToAccountTypeOptions {
  type: NotificationType;
  message: string;
  accountType: AccountType;
  title?: string;
  subject?: string;
  patientId?: string;
  redirectTo?: string;
  sourceId?: string;
  authorizedOnly?: boolean;
  category?: NotificationCategory;
}

export interface SendToAdminsOptions {
  type: NotificationType;
  message: string;
  title?: string;
  subject?: string;
  patientId?: string;
  redirectTo?: string;
  sourceId?: string;
  category?: NotificationCategory;
  /** The catalog kind; see SendNotificationOptions.notice. */
  notice?: NoticeKindId;
  /** Admins who don't get this one (e.g. the admin who handed a run over to the others). */
  excludeUserIds?: readonly string[];
  /** false: in-app only; see SendNotificationOptions.external. */
  external?: boolean;
  /** Extra push fields; see SendNotificationOptions.pushData. */
  pushData?: Record<string, unknown>;
}

export interface SendToSpecialtyOptions {
  type: NotificationType;
  message: string;
  specialty: string;
  title?: string;
  subject?: string;
  patientId?: string;
  redirectTo?: string;
  sourceId?: string;
  category?: NotificationCategory;
}

/**
 * Unified Notification Service
 *
 * This service consolidates all notification creation and push notification sending
 * into a single entry point. It:
 * 1. Creates the in-app notification (DB records)
 * 2. Creates user_notifications records for each recipient
 * 3. Hands off to lib/delivery, which applies each recipient's notification
 *    settings and quiet hours and sends push
 */
class NotificationService {
  /**
   * Send a notification to specific users
   * This is the core method that all other methods use
   */
  async send(options: SendNotificationOptions): Promise<NotificationResult> {
    const {
      type,
      message,
      title,
      subject,
      patientId,
      redirectTo,
      sourceId,
      category,
      pushData,
      external = true,
    } = options;
    // A notice of a module that is switched off is not sent (org-modules plan, D12): one check
    // here, asked of the modules seam (lib/modules.ts). Nothing is written, nothing is pushed.
    const module = noticeModule({ notice: options.notice, category });
    if (module && !(await isModuleEnabled(module))) {
      return { notification: {} as Notification, totalCount: 0, pushSentCount: 0 };
    }
    // On a demo, a notification about a patient goes only to the accounts of that patient's
    // space (lib/demo/notificationSpace.ts). Any other server: the list as it was given.
    const recipientIds = await recipientsInPatientsSpace(options.recipientIds, patientId);

    if (recipientIds.length === 0) {
      console.log("📭 No recipients for notification, skipping");
      return {
        notification: {} as Notification,
        totalCount: 0,
        pushSentCount: 0,
      };
    }

    // 1. Create the notification record
    const [notification] = await db
      .insert(notifications)
      .values({
        sourceId,
        message,
        type,
        subject,
        patientId,
        redirectTo,
        category,
      })
      .returning();

    if (!notification) {
      throw new Error("Failed to create notification");
    }

    // 2. Create notification recipients records
    const recipientRecords = recipientIds.map((userId) => ({
      notificationId: notification.id,
      userId,
    }));
    await db.insert(notificationRecipients).values(recipientRecords);

    // 3. Create user notification records
    const userNotificationRecords = recipientIds.map((userId) => ({
      userId,
      notificationId: notification.id,
      read: false,
    }));
    await db.insert(userNotifications).values(userNotificationRecords);

    // 4. Increment unread counts for all recipients
    for (const userId of recipientIds) {
      await this.incrementUserNotificationCount(userId);
    }

    // 5. Tell recipients outside the app, respecting each person's toggles
    //    and quiet hours (lib/delivery). Never throws.
    const { pushUserIds } = external
      ? await deliverExternal({
          userIds: recipientIds,
          title: title || this.getDefaultTitle(type),
          body: message,
          data: rowPushData(
            { id: notification.id, type, patientId, redirectTo },
            pushData,
          ),
          category,
          kind: (pushData?.type as string | undefined) ?? category ?? type,
          notificationId: notification.id,
          senderId: options.senderId !== undefined ? options.senderId : sourceId,
          coalesceKey: options.coalesceKey,
          targetPath:
            redirectTo ?? (patientId ? noticeLinks.patient(patientId) : noticeLinks.notifications()),
          skipBotFor: options.skipBotFor,
        })
      : { pushUserIds: [] as string[] };
    const pushSentCount = pushUserIds.length;
    if (pushSentCount > 0) {
      console.log(
        `📱 Sent push notifications to ${pushSentCount}/${recipientIds.length} users`,
      );
    } else {
      console.log("📭 No users have push notifications enabled");
    }

    console.log(
      `✉️ Created notification for ${recipientIds.length} users (${pushSentCount} push)`,
    );

    return {
      notification,
      totalCount: recipientIds.length,
      pushSentCount,
    };
  }

  /**
   * Send notification to all users of a specific account type
   */
  async sendToAccountType(
    options: SendToAccountTypeOptions,
  ): Promise<NotificationResult> {
    const { accountType, authorizedOnly = true, ...notificationOptions } = options;

    // Get all users of the specified account type
    let query = db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.accountType, accountType));

    const targetUsers = await query;

    // Filter by authorized if needed
    let filteredUsers = targetUsers;
    if (authorizedOnly) {
      const authorizedUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.accountType, accountType), eq(users.authorized, true)));
      filteredUsers = authorizedUsers;
    }

    if (filteredUsers.length === 0) {
      console.log(`📭 No ${accountType} users found to notify`);
      return {
        notification: {} as Notification,
        totalCount: 0,
        pushSentCount: 0,
      };
    }

    const recipientIds = filteredUsers.map((u) => u.id);
    console.log(
      `📤 Sending notification to ${recipientIds.length} ${accountType} users`,
    );

    return this.send({
      ...notificationOptions,
      recipientIds,
    });
  }

  /**
   * Send notification to all admin users
   */
  async sendToAdmins(options: SendToAdminsOptions): Promise<NotificationResult> {
    const { excludeUserIds, ...notificationOptions } = options;
    // Get all admin user IDs
    const adminRecords = await db
      .select({ userId: admins.userId })
      .from(admins);

    const excluded = new Set(excludeUserIds ?? []);
    const adminUserIds = adminRecords.map((admin) => admin.userId).filter((id) => !excluded.has(id));

    if (adminUserIds.length === 0) {
      console.log("📭 No admins found to notify");
      return {
        notification: {} as Notification,
        totalCount: 0,
        pushSentCount: 0,
      };
    }

    console.log(`📤 Sending notification to ${adminUserIds.length} admins`);

    return this.send({
      ...notificationOptions,
      recipientIds: adminUserIds,
    });
  }

  /**
   * Send notification to users with a specific specialty
   */
  async sendToSpecialty(
    options: SendToSpecialtyOptions,
  ): Promise<NotificationResult> {
    const { specialty, ...notificationOptions } = options;

    // Get all doctors with the specified specialty
    const doctorUsers = await db
      .select({
        id: users.id,
        doctorSpecialty: personSpecialtyNames(),
      })
      .from(users)
      .where(and(eq(users.accountType, CLINICIAN), eq(users.authorized, true)));

    // Filter by specialty (doctorSpecialty is an array)
    const matchingDoctors = doctorUsers.filter((doctor) => {
      const specialties = doctor.doctorSpecialty || [];
      return specialties.includes(specialty);
    });

    if (matchingDoctors.length === 0) {
      console.log(`📭 No doctors found with specialty: ${specialty}`);
      return {
        notification: {} as Notification,
        totalCount: 0,
        pushSentCount: 0,
      };
    }

    const recipientIds = matchingDoctors.map((d) => d.id);
    console.log(
      `📤 Sending notification to ${recipientIds.length} doctors with specialty ${specialty}`,
    );

    return this.send({
      ...notificationOptions,
      recipientIds,
    });
  }

  /**
   * Increment user's notification unread count
   */
  private async incrementUserNotificationCount(userId: string): Promise<void> {
    await incrementUnreadCounts([userId]);
  }

  /**
   * Get default title based on notification type
   */
  private getDefaultTitle(type: NotificationType): string {
    switch (type) {
      case "new_user_signup":
        return "New User Signup";
      case "specialty_no_clinicians":
        return "Specialty Alert";
      case "alert":
        return "New Alert";
      case "message":
        return "New Message";
      case "profile_update_approved":
        return "Profile Approved";
      case "profile_update_denied":
        return "Profile Update Denied";
      case "profile_update_request":
        return "Profile Update Request";
      case "patient_update":
        return "Patient Update";
      case "system_notification":
        return "System Notification";
      case "missed_call":
        return "Missed Call";
      default:
        return "Notification";
    }
  }
}

// Export singleton instance
export const notificationService = new NotificationService();

/**
 * One more unread notice for each person (user_messages.unread_count), as every sender does
 * for the rows it writes. Senders that write their rows themselves call this too.
 */
export async function incrementUnreadCounts(userIds: readonly string[]): Promise<void> {
  for (const userId of userIds) {
    const [existing] = await db
      .select()
      .from(userMessages)
      .where(eq(userMessages.userId, userId))
      .limit(1);

    if (existing) {
      await db
        .update(userMessages)
        .set({
          unreadCount: (existing.unreadCount || 0) + 1,
          updatedAt: new Date(),
        })
        .where(eq(userMessages.userId, userId));
    } else {
      await db.insert(userMessages).values({
        userId,
        unreadCount: 1,
        lastReadAt: new Date(),
      });
    }
  }
}
