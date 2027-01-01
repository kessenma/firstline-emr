// Docs: https://docs.firstline.care/admin/notifications/
// app/api/admin/POST/notifications/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { notifications, notificationRecipients, userNotifications } from "@/db/schema";
import { incrementUnreadCounts } from "@/lib/NotificationService";
import { enumValueProblem } from "@/lib/enumField";
import { namesAnotherVisitor } from "@/lib/demo/visitorTargets";

interface CreateNotificationRequest {
  message: string;
  type?: "message" | "alert";
  subject?: string;
  patientId?: string;
  redirectTo?: string;
  recipients?: string[]; // Array of user IDs
}

export async function POST(request: NextRequest) {
  try {
    // Verify admin access
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    // Parse request body
    const {
      message,
      type = "message",
      subject,
      patientId,
      redirectTo,
      recipients: asked = [],
    }: CreateNotificationRequest = await request.json();
    // Each person once.
    const recipients = Array.isArray(asked) ? [...new Set(asked.filter((id) => typeof id === "string" && id))] : [];

    // Validate required fields
    if (!message) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 },
      );
    }

    // type goes into an enum column: a value outside the database's list is a 400 that names
    // the field (lib/enumField.ts), not a 500.
    const typeProblem = enumValueProblem("type", type, notifications.type);
    if (typeProblem) {
      return NextResponse.json({ error: typeProblem, field: "type" }, { status: 400 });
    }

    // A demo answers another visitor's own account like a missing one.
    if (await namesAnotherVisitor(session.userId, recipients)) {
      return NextResponse.json({ error: "No users found" }, { status: 404 });
    }

    // Use a transaction for multi-table insert
    const result = await db.transaction(async (tx) => {
      // Create the notification
      const [newNotification] = await tx
        .insert(notifications)
        .values({
          message,
          type,
          subject,
          patientId: patientId || null,
          redirectTo: redirectTo || null,
        })
        .returning();

      // The intended recipients, and a row in each person's list (user_notifications), as every
      // other sender writes (lib/NotificationService.ts). In the app only: no push.
      if (recipients.length > 0) {
        const recipientRecords = recipients.map((userId) => ({
          notificationId: newNotification.id,
          userId,
        }));

        await tx.insert(notificationRecipients).values(recipientRecords);
        await tx.insert(userNotifications).values(recipientRecords.map((r) => ({ ...r, read: false })));
      }

      return newNotification;
    });

    await incrementUnreadCounts(recipients);

    return NextResponse.json(
      {
        success: true,
        notification: result,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating notification:", error);

    if (error instanceof Error) {
      return NextResponse.json(
        { error: "Failed to create notification", details: error.message },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { error: "Failed to create notification" },
      { status: 500 },
    );
  }
}
