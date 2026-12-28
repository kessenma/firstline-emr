// lib/notifications/adminUserNotificationRow.ts
// One row of Admin › Notifications › User Notifications: what
// GET /api/admin/GET/user-notifications returns and the table reads.
// The delivery method is not stored per user notification (the
// `notification_method` enum has no column), so a row has none.

import type { Notification } from "@/db/schema/notifications";

export type AdminUserNotificationType = Notification["type"];

export interface AdminUserNotificationRecipient {
  id: string;
  name: string;
  email: string;
  accountType: string;
}

export interface AdminUserNotificationRow {
  /** user_notifications.id */
  id: string;
  notificationId: string;
  message: string;
  type: AdminUserNotificationType;
  subject: string | null;
  read: boolean;
  /** ISO time the notification was created (JSON turns the Date into a string). */
  createdAt: string;
  patientId: string | null;
  redirectTo: string | null;
  recipient: AdminUserNotificationRecipient;
  specialty: string;
}

/** The joined columns the route selects for one user notification. */
export interface AdminUserNotificationJoin {
  id: string;
  notificationId: string;
  userId: string;
  read: boolean;
  message: string;
  notificationType: AdminUserNotificationType;
  subject: string | null;
  patientId: string | null;
  redirectTo: string | null;
  notificationCreatedAt: Date | string;
  userEmail: string;
  userFirstName: string | null;
  userLastName: string | null;
  userAccountType: string;
}

/** "First Last", or the email when the account has no name. */
export function recipientName(
  first: string | null | undefined,
  last: string | null | undefined,
  email: string,
): string {
  const name = [first, last]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(" ");
  return name || email;
}

export function toAdminUserNotificationRow(
  un: AdminUserNotificationJoin,
  specialty: string | undefined,
): AdminUserNotificationRow {
  const created =
    un.notificationCreatedAt instanceof Date
      ? un.notificationCreatedAt.toISOString()
      : String(un.notificationCreatedAt);
  return {
    id: un.id,
    notificationId: un.notificationId,
    message: un.message,
    type: un.notificationType,
    subject: un.subject ?? null,
    read: un.read,
    createdAt: created,
    patientId: un.patientId ?? null,
    redirectTo: un.redirectTo ?? null,
    recipient: {
      id: un.userId,
      name: recipientName(un.userFirstName, un.userLastName, un.userEmail),
      email: un.userEmail,
      accountType: un.userAccountType,
    },
    specialty: specialty || "Unknown",
  };
}
