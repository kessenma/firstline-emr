export const dynamic = "force-dynamic";

import { noticeLink, noticePushType } from "@firstline/shared/notifications";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { missions } from "@/db/schema/missions";
import { users } from "@/db/schema/users";
import { eq, sql } from "drizzle-orm";
import { memberOfMissionSql } from "@/lib/missions/membership";
import { notificationService } from "@/lib/NotificationService";
import type { MissionHospital } from "@/db/schema/missions";
import { enumValueProblem } from "@/lib/enumField";
import { dateFieldProblem, idFieldProblem, isValidUuid, readDateField } from "@/lib/validation";

/** The calendar day (UTC) of a stored or sent date, or null for none. */
function dayOf(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

/** What to tell members about one date field, or null when its day did not change. */
function dateChange(label: string, old: Date | null, sent: Date | null | undefined): string | null {
  if (sent === undefined) return null;
  const before = dayOf(old);
  const after = dayOf(sent);
  if (before === after) return null;
  if (!after) return `removed ${label}`;
  return `updated ${label}`;
}

function computeChangeSummary(
  oldMission: typeof missions.$inferSelect,
  updates: Record<string, any>,
): string[] {
  const changes: string[] = [];

  if (updates.name !== undefined && updates.name !== oldMission.name) {
    changes.push(`renamed mission to "${updates.name}"`);
  }
  if (updates.description !== undefined && (updates.description || null) !== (oldMission.description || null)) {
    changes.push("updated the description");
  }
  if (updates.country !== undefined && updates.country !== oldMission.country) {
    changes.push(`changed country to ${updates.country}`);
  }
  if (updates.city !== undefined && (updates.city || null) !== (oldMission.city || null)) {
    changes.push(updates.city ? `changed city to ${updates.city}` : "removed city");
  }
  if (updates.status !== undefined && updates.status !== oldMission.status) {
    changes.push(`changed status to ${updates.status}`);
  }
  // The phone's edit form sends both dates on every save: name a date only when its day
  // really changed (or it was set or cleared).
  const startChange = dateChange("start date", oldMission.startDate, updates.startDate);
  if (startChange) changes.push(startChange);
  const endChange = dateChange("end date", oldMission.endDate, updates.endDate);
  if (endChange) changes.push(endChange);

  // Compare hospitals
  if (updates.hospitals !== undefined) {
    const oldHospitals: MissionHospital[] = (oldMission.hospitals || []) as MissionHospital[];
    const newHospitals: MissionHospital[] = Array.isArray(updates.hospitals) ? updates.hospitals : [];
    const oldNames = new Set(oldHospitals.map((h) => h.name));
    const newNames = new Set(newHospitals.map((h) => h.name));

    const added = newHospitals.filter((h) => !oldNames.has(h.name));
    const removed = oldHospitals.filter((h) => !newNames.has(h.name));

    if (added.length > 0) {
      changes.push(`added hospital${added.length > 1 ? "s" : ""}: ${added.map((h) => h.name).join(", ")}`);
    }
    if (removed.length > 0) {
      changes.push(`removed hospital${removed.length > 1 ? "s" : ""}: ${removed.map((h) => h.name).join(", ")}`);
    }

    // Check for field updates on existing hospitals
    for (const newH of newHospitals) {
      const oldH = oldHospitals.find((h) => h.name === newH.name);
      if (!oldH) continue;
      const fieldChanges: string[] = [];
      if ((newH.url || "") !== (oldH.url || "")) fieldChanges.push("URL");
      if ((newH.mapLink || "") !== (oldH.mapLink || "")) fieldChanges.push("map link");
      if ((newH.website || "") !== (oldH.website || "")) fieldChanges.push("website");
      if ((newH.description || "") !== (oldH.description || "")) fieldChanges.push("description");
      if ((newH.visibility || "public") !== (oldH.visibility || "public")) fieldChanges.push("visibility");
      const oldImgCount = oldH.images?.length || 0;
      const newImgCount = newH.images?.length || 0;
      if (newImgCount !== oldImgCount) {
        fieldChanges.push(`images (${oldImgCount} → ${newImgCount})`);
      }
      if (fieldChanges.length > 0) {
        changes.push(`updated ${fieldChanges.join(", ")} for ${newH.name}`);
      }
    }
  }

  if (updates.urls !== undefined) {
    const oldUrlCount = (oldMission.urls || []).length;
    const newUrlCount = Array.isArray(updates.urls) ? updates.urls.length : 0;
    if (newUrlCount !== oldUrlCount) {
      changes.push(`updated links (${oldUrlCount} → ${newUrlCount})`);
    }
  }

  return changes;
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    const { missionId, name, country, city, hospitals, defaultIntakeHospital, description, status, startDate, endDate, urls } =
      await request.json();

    if (!missionId) {
      return NextResponse.json(
        { message: "Mission ID is required" },
        { status: 400 },
      );
    }
    // The id goes into a uuid column, the dates into timestamp columns: text that is neither
    // is a 400 that names the field, not a database error and a 500.
    if (typeof missionId !== "string" || !isValidUuid(missionId)) {
      return NextResponse.json({ message: idFieldProblem("missionId"), field: "missionId" }, { status: 400 });
    }
    const start = readDateField(startDate);
    const end = readDateField(endDate);
    for (const [field, value] of [["startDate", start], ["endDate", end]] as const) {
      if (value === "invalid") {
        return NextResponse.json({ message: dateFieldProblem(field), field }, { status: 400 });
      }
    }
    const sentStart = startDate === undefined || start === "invalid" ? undefined : start;
    const sentEnd = endDate === undefined || end === "invalid" ? undefined : end;

    // status goes into an enum column: a value outside the database's list is a 400 that names
    // the field (lib/enumField.ts), not a 500.
    const statusProblem = status === undefined ? null : enumValueProblem("status", status, missions.status);
    if (statusProblem) {
      return NextResponse.json({ message: statusProblem, field: "status" }, { status: 400 });
    }

    // Fetch old mission for change comparison
    const [oldMission] = await db
      .select()
      .from(missions)
      .where(eq(missions.id, missionId));

    if (!oldMission) {
      return NextResponse.json(
        { message: "Mission not found" },
        { status: 404 },
      );
    }

    const updatePayload: Record<string, any> = {
      ...(name !== undefined && { name }),
      ...(country !== undefined && { country }),
      ...(city !== undefined && { city: city || null }),
      ...(hospitals !== undefined && { hospitals: Array.isArray(hospitals) ? hospitals : [] }),
      ...(defaultIntakeHospital !== undefined && { defaultIntakeHospital: defaultIntakeHospital || null }),
      ...(description !== undefined && { description: description || null }),
      ...(status !== undefined && { status }),
      ...(sentStart !== undefined && { startDate: sentStart }),
      ...(sentEnd !== undefined && { endDate: sentEnd }),
      ...(urls !== undefined && { urls }),
      updatedAt: new Date(),
    };

    const [updated] = await db
      .update(missions)
      .set(updatePayload)
      .where(eq(missions.id, missionId))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { message: "Mission not found" },
        { status: 404 },
      );
    }

    // Compute change summary and send notifications
    const changes = computeChangeSummary(oldMission, {
      name, country, city, hospitals, description, status, startDate: sentStart, endDate: sentEnd, urls,
    });

    if (changes.length > 0) {
      const changeSummary = changes.join(", ");
      const missionDisplayName = updated.name;
      const notificationMessage = `Mission "${missionDisplayName}" updated: ${changeSummary}`;

      // Find all mission members
      try {
        const memberRows = await db
          .select({ id: users.id })
          .from(users)
          .where(memberOfMissionSql(users.id, missionId));

        const memberIds = memberRows.map((r) => r.id);

        if (memberIds.length > 0) {
          // One notification for all members: in-app rows, then push
          // where each person's settings and quiet hours allow.
          await notificationService.send({
            type: "alert",
            message: notificationMessage,
            recipientIds: memberIds,
            title: `${missionDisplayName} Updated`,
            // The mission is the source: the phone finds it by sourceId (the link is
            // Profile, where missions are listed). The admin is named as the sender.
            sourceId: missionId,
            senderId: session.userId,
            redirectTo: noticeLink("mission.updated"),
            pushData: { type: noticePushType("mission.updated"), missionId },
          });

          console.log(`Sent mission update notifications to ${memberIds.length} members`);
        }
      } catch (notifErr) {
        // Don't fail the update if notifications fail
        console.error("Failed to send mission update notifications:", notifErr);
      }
    }

    return NextResponse.json({ mission: updated, changes }, { status: 200 });
  } catch (error) {
    console.error("Error updating mission:", error);
    return NextResponse.json(
      { message: "Failed to update mission" },
      { status: 500 },
    );
  }
}
