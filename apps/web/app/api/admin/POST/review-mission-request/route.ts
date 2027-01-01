export const dynamic = "force-dynamic";

import { noticeLink, noticePushType } from "@firstline/shared/notifications";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { missionRequests } from "@/db/schema/missionRequests";
import { missions } from "@/db/schema/missions";
import { users } from "@/db/schema/users";
import { userProfileLogs } from "@/db/schema/userProfileLogs";
import { eq } from "drizzle-orm";
import { addParticipantsToThread } from "@/lib/internal-messages-helpers";
import { notificationService } from "@/lib/NotificationService";
import { isAnotherVisitorsAccount } from "@/lib/demo/visitorTargets";
import { addMember } from "@/lib/missions/membership";

export async function POST(request: NextRequest) {
  try {
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    const { requestId, action, reviewNotes } = await request.json();

    if (!requestId || !["approve", "deny"].includes(action)) {
      return NextResponse.json(
        { message: "requestId and action (approve/deny) are required" },
        { status: 400 },
      );
    }

    // Fetch the request
    const missionRequest = await db
      .select()
      .from(missionRequests)
      .where(eq(missionRequests.id, requestId))
      .then((rows) => rows[0]);

    // A demo answers a request of another visitor's own account like a missing one.
    if (!missionRequest || (await isAnotherVisitorsAccount(session.userId, missionRequest.userId))) {
      return NextResponse.json(
        { message: "Request not found" },
        { status: 404 },
      );
    }

    if (missionRequest.status !== "pending") {
      return NextResponse.json(
        { message: "Request has already been reviewed" },
        { status: 400 },
      );
    }

    const newStatus = action === "approve" ? "approved" : "denied";

    await db.transaction(async (tx) => {
      // Update request status
      await tx
        .update(missionRequests)
        .set({
          status: newStatus,
          reviewedBy: session.userId,
          reviewedAt: new Date(),
          reviewNotes: reviewNotes || null,
          updatedAt: new Date(),
        })
        .where(eq(missionRequests.id, requestId));

      // If approved, add user to the mission
      if (action === "approve") {
        const user = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, missionRequest.userId))
          .then((rows) => rows[0]);

        if (user) {
          // Membership goes through its one module (lib/missions/membership.ts).
          const change = await addMember(tx, { userId: user.id, missionId: missionRequest.missionId, how: "request", byId: session.userId });
          const currentMissions = change.before;
          if (change.changed) {
            const newMissions = change.after;

            // Log the change
            await tx.insert(userProfileLogs).values({
              userId: user.id,
              changedBy: session.userId,
              changes: [
                {
                  field: "missions",
                  oldValue: currentMissions,
                  newValue: newMissions,
                },
              ],
              isAdminAction: true,
            });
          }
        }

        // Auto-add to mission group chat if it exists
        const mission = await tx
          .select({ groupChatThreadId: missions.groupChatThreadId })
          .from(missions)
          .where(eq(missions.id, missionRequest.missionId))
          .then((rows) => rows[0]);

        if (mission?.groupChatThreadId) {
          try {
            await addParticipantsToThread(
              mission.groupChatThreadId,
              [missionRequest.userId],
              session.userId,
              { requesterIsAdmin: true },
            );
          } catch (err) {
            console.error("Failed to add user to mission group chat:", err);
          }
        }
      }
    });

    // Send in-app notification + push notification (non-blocking)
    try {
      const mission = await db
        .select({ name: missions.name, country: missions.country })
        .from(missions)
        .where(eq(missions.id, missionRequest.missionId))
        .then((rows) => rows[0]);

      const missionLabel = mission
        ? `${mission.name} (${mission.country})`
        : "a mission";

      const adminName = [session.firstName, session.lastName]
        .filter(Boolean)
        .join(" ") || "An admin";

      const notifMessage =
        action === "approve"
          ? `Your request to join ${missionLabel} has been approved by ${adminName}.${reviewNotes ? ` Note: ${reviewNotes}` : ""}`
          : `Your request to join ${missionLabel} has been denied by ${adminName}.${reviewNotes ? ` Reason: ${reviewNotes}` : ""}`;

      const subject =
        action === "approve"
          ? "Mission Request Approved"
          : "Mission Request Denied";

      await notificationService.send({
        type: "system_notification",
        message: notifMessage,
        recipientIds: [missionRequest.userId],
        title: subject,
        subject,
        sourceId: missionRequest.userId,
        redirectTo: noticeLink("mission.join_request_reviewed"),
        pushData: {
          type: noticePushType("mission.join_request_reviewed"),
          action,
          missionId: missionRequest.missionId,
          requestId: missionRequest.id,
        },
      });
    } catch (notifError) {
      // Don't fail the request if notifications fail
      console.error("Failed to send mission request notification:", notifError);
    }

    return NextResponse.json(
      { message: `Request ${newStatus}`, status: newStatus },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error reviewing mission request:", error);
    return NextResponse.json(
      { message: "Failed to review mission request" },
      { status: 500 },
    );
  }
}
