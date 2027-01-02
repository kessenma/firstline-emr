// apps/web/app/api/notifications/admin/route.ts
import { noticeLink, noticePushType } from "@firstline/shared/notifications";
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { users, adminNotifications } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { deliverExternal } from "@/lib/delivery";
import { type StoredAccountType, CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { enumValueProblem } from "@/lib/enumField";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const session = await verifySessionFromRequest(req);

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!session.isAdmin) {
      return NextResponse.json(
        { error: "Admin access required" },
        { status: 403 },
      );
    }

    const { message, type, notifyDoctors, notifyTriage, senderId, actionUrl, description, links, images } =
      await req.json();

    if (!message || (!notifyDoctors && !notifyTriage)) {
      return NextResponse.json(
        { error: "Invalid request parameters." },
        { status: 400 },
      );
    }

    // type goes into an enum column: a value outside the database's list is a 400 that names
    // the field (lib/enumField.ts), not a 500. Not sent or empty is an announcement, as before.
    const typeProblem = type ? enumValueProblem("type", type, adminNotifications.type) : null;
    if (typeProblem) {
      return NextResponse.json({ error: typeProblem, field: "type" }, { status: 400 });
    }

    // Build user query conditions
    const accountTypeConditions: StoredAccountType[] = [];
    if (notifyDoctors) accountTypeConditions.push(CLINICIAN);
    if (notifyTriage) accountTypeConditions.push(TRIAGE);

    // Approved accounts only: a pending or denied account hears nothing (lib/delivery does the
    // same for the push), and a role that has nobody approved is the 400 below.
    const targetUsers = await db
      .select({
        id: users.id,
        firstName: users.firstName,
      })
      .from(users)
      .where(and(inArray(users.accountType, accountTypeConditions), eq(users.authorized, true)));

    if (targetUsers.length === 0) {
      // Nothing would be saved or sent: say so with a 400, so neither client reports a send.
      return NextResponse.json(
        { error: "No users found for the selected roles.", reason: "no_recipients" },
        { status: 400 },
      );
    }

    // Save notification to DB
    const savedNotification = await db
      .insert(adminNotifications)
      .values({
        senderId: senderId || session.userId,
        message,
        type: type || "announcement",
        emailSent: false,
        actionUrl: actionUrl || null,
        description: description || null,
        links: links || null,
        images: images || null,
      })
      .returning();

    // Send push notifications.
    // Announcements are the one sender that skips each person's settings and
    // quiet hours, on purpose: apps/docs/content/docs/admin/notifications.mdx
    // tells admins so. Everything else goes through NotificationService.
    const userIds = targetUsers.map((u) => u.id);
    const { pushUserIds } = await deliverExternal({
      userIds,
      title: `${(type || "announcement").charAt(0).toUpperCase() + (type || "announcement").slice(1)} Notification`,
      body: message,
      data: { type: noticePushType("admin.announcement"), notificationId: savedNotification[0].id },
      respectPreferences: false,
      // Telegram: announcements queue behind everything else (they can be
      // hundreds of messages) and open the announcements page.
      kind: "admin_notification",
      dedupeScope: `admin:${savedNotification[0].id}`,
      senderId: session.userId,
      priority: 2,
      targetPath: noticeLink("admin.announcement"),
    });
    console.log(`Sent admin push notifications to ${pushUserIds.length} users`);

    return NextResponse.json(
      {
        message: "Notification sent successfully.",
        notification: savedNotification[0],
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Server error:", error);
    return NextResponse.json({ error: "Server error." }, { status: 500 });
  }
}
