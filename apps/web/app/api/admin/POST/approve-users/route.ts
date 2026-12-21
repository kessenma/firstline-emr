// app/api/admin/POST/approve-users/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { userProfileLogs } from "@/db/schema/userProfileLogs";
import { inArray, eq } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { approveAccounts } from "@/lib/account/approveAccounts";
import { notificationService } from "@/lib/NotificationService";
import { getOrgDisplayName } from "@/lib/org/profile";
import { namesAnotherVisitor } from "@/lib/demo/visitorTargets";

export async function POST(request: NextRequest) {
  try {
    // Verify admin access
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json(
        { message: "Unauthorized access" },
        { status: 403 },
      );
    }

    // Parse request body
    const { userIds, missionId } = await request.json();

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return NextResponse.json(
        { message: "User IDs are required" },
        { status: 400 },
      );
    }

    // A demo answers another visitor's own account like a missing one.
    if (await namesAnotherVisitor(session.userId, userIds)) {
      return NextResponse.json({ message: "No users found" }, { status: 404 });
    }

    // Fetch users to approve (need their details for email)
    const usersToApprove = await db
      .select({
        id: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
        accountType: users.accountType,
      })
      .from(users)
      .where(inArray(users.id, userIds));

    if (usersToApprove.length === 0) {
      return NextResponse.json({ message: "No users found" }, { status: 404 });
    }

    // Approve them. Accounts denied within the last DENIAL_RESTORE_DAYS get back the care
    // teams and conversations the denial removed (lib/account/approveAccounts.ts).
    const approval = await approveAccounts(userIds, session.userId);

    // Assign mission if provided
    if (missionId) {
      for (const user of usersToApprove) {
        const [currentUser] = await db
          .select({ missions: users.missions })
          .from(users)
          .where(eq(users.id, user.id));

        const currentMissions = currentUser?.missions || [];
        const newMissions = currentMissions.includes(missionId)
          ? currentMissions
          : [...currentMissions, missionId];

        await db
          .update(users)
          .set({ missions: newMissions })
          .where(eq(users.id, user.id));

        // Log the mission assignment
        await db.insert(userProfileLogs).values({
          userId: user.id,
          changedBy: session.userId,
          changes: [{
            field: "missions",
            oldValue: currentMissions,
            newValue: newMissions,
          }],
          isAdminAction: true,
        });
      }
      console.log(`Assigned mission ${missionId} to ${usersToApprove.length} users`);
    }

    // Tell approved users: an in-app notification, plus push where their
    // settings and quiet hours allow. The app's waiting room listens for the
    // "account_approved" push, and also re-checks whenever it comes to the
    // foreground, so a push skipped for quiet hours doesn't strand anyone.
    try {
      const orgName = await getOrgDisplayName();
      const result = await notificationService.send({
        type: "system_notification",
        message: `Your ${orgName} account has been approved. You can now access the app.`,
        recipientIds: usersToApprove.map((u) => u.id),
        title: "Account Approved!",
        subject: "Account Approved",
        sourceId: session.userId,
        pushData: { type: "account_approved" },
      });
      console.log(`✅ Sent approval notifications to ${result.totalCount} users (${result.pushSentCount} push)`);
    } catch (notifError) {
      // Don't fail the request if notifications fail
      console.error("Failed to send approval notifications:", notifError);
    }

    return NextResponse.json(
      {
        message: "Users approved successfully",
        restored: approval.restored,
        tooLateToRestore: approval.tooLate,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error approving users:", error);
    if (error instanceof Error) {
      return NextResponse.json(
        { message: `Authorization failed: ${error.message}` },
        { status: 500 },
      );
    }
    return NextResponse.json(
      { message: "Unknown error occurred during authorization" },
      { status: 500 },
    );
  }
}
