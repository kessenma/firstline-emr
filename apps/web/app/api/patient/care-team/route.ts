// app/api/patient/care-team/route.ts
// CRUD API for patient care team with conflict detection
// Called by PowerSync upload connector (POST/PATCH/DELETE) and the web care team
// modal. Changes to someone else's place: lib/patient/careTeamChanges.ts.

export const dynamic = "force-dynamic";

import { noticeLink } from "@firstline/shared/notifications";
import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { hiddenFromDemoViewer } from "@firstline/shared/demo";
import { db } from "@/db";
import {
  patientCareTeam,
  careTeamConflicts,
  users,
} from "@/db/schema";
import { eq, and, isNull, sql } from "drizzle-orm";
import { notificationService } from "@/lib/NotificationService";
import { syncCareTeamToPatient } from "@/lib/server/syncCareTeamToPatient";
import { lockCareTeamPlace } from "@/lib/server/careTeamPlace";
import {
  addUserToPatientTelegramThread,
  removeUserFromPatientTelegramThread,
} from "@/lib/telegram-thread-sync";
import {
  denyUnlessChartAccess,
  loadCareTeamLeadIds,
  loadChartFacts,
  PATIENT_NOT_FOUND,
} from "@/lib/patient/chartAccessDb";
import { careTeamChangeRefusal } from "@/lib/patient/careTeamChanges";
import { enumValueProblem } from "@/lib/enumField";
import { isAnotherVisitorsAccount } from "@/lib/demo/visitorTargets";
import { tellCareTeamAdded } from "@/lib/my-cases/notices";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET: List care team members for a patient
export async function GET(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const patientId = request.nextUrl.searchParams.get("patientId");
    if (!patientId || !UUID_REGEX.test(patientId)) {
      return NextResponse.json(
        { error: "Valid patientId is required" },
        { status: 400 },
      );
    }

    // The list is part of the chart: only people who can open the chart get
    // it (lib/patient/chartAccess.ts). The join prompt doesn't need it.
    const denied = await denyUnlessChartAccess(session, patientId, request);
    if (denied) return denied;

    const careTeam = await db
      .select({
        id: patientCareTeam.id,
        patientId: patientCareTeam.patientId,
        userId: patientCareTeam.userId,
        role: patientCareTeam.role,
        isLead: patientCareTeam.isLead,
        assignedAt: patientCareTeam.assignedAt,
        assignedBy: patientCareTeam.assignedBy,
        removedAt: patientCareTeam.removedAt,
        userName: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
        userEmail: users.email,
        userAccountType: users.accountType,
      })
      .from(patientCareTeam)
      .leftJoin(users, eq(patientCareTeam.userId, users.id))
      .where(
        and(
          eq(patientCareTeam.patientId, patientId),
          isNull(patientCareTeam.removedAt),
        ),
      )
      .orderBy(
        sql`${patientCareTeam.isLead} DESC`,
        patientCareTeam.assignedAt,
      );

    // A demo shows each visitor the seeded clinic and themselves, not other visitors' own
    // accounts on a shared patient's team (docs/features/demo-per-visitor.md).
    const viewer = { id: session.userId, email: session.email };
    return NextResponse.json({
      careTeam: careTeam.filter(
        (m) => !hiddenFromDemoViewer({ userId: m.userId, email: m.userEmail }, viewer),
      ),
    });
  } catch (error) {
    console.error("[care-team GET] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

const CARE_TEAM_ROW_NOT_FOUND = () =>
  NextResponse.json({ error: "Care team record not found" }, { status: 404 });

/**
 * The active-or-removed row `id` with its patient, or a 404 answer. A body that
 * names another patient than the row's own is answered the same way.
 */
async function loadRowFor(
  id: unknown,
  patientId: unknown,
): Promise<{ row: typeof patientCareTeam.$inferSelect } | { response: NextResponse }> {
  const notFound = {
    response: NextResponse.json({ error: "Care team record not found" }, { status: 404 }),
  };
  if (typeof id !== "string" || !UUID_REGEX.test(id)) return notFound;
  const [row] = await db
    .select()
    .from(patientCareTeam)
    .where(eq(patientCareTeam.id, id))
    .limit(1);
  if (!row) return notFound;
  if (patientId !== undefined && patientId !== null && patientId !== row.patientId) return notFound;
  return { row };
}

// POST: Create/upsert care team record (called by PowerSync upload connector)
// Anyone may put themselves on a care team (the phone's join sheet, also
// offline); adding someone else is for the patient's lead and admins
// (lib/patient/careTeamChanges.ts).
export async function POST(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { id, patientId, userId, role, isLead, assignedAt, assignedBy } =
      body;

    if (!patientId || !userId || !role) {
      return NextResponse.json(
        { error: "patientId, userId, and role are required" },
        { status: 400 },
      );
    }
    // The role goes into an enum column: a value outside its list is a 400, not a 500.
    const roleProblem = enumValueProblem("role", role, patientCareTeam.role);
    if (roleProblem) {
      return NextResponse.json({ error: roleProblem, field: "role" }, { status: 400 });
    }

    if (typeof patientId !== "string" || !UUID_REGEX.test(patientId)) {
      return NextResponse.json({ error: "Valid patientId is required" }, { status: 400 });
    }
    if (!(await loadChartFacts(patientId))) {
      return NextResponse.json({ error: PATIENT_NOT_FOUND }, { status: 404 });
    }
    // A demo answers another visitor's own account like a missing one.
    if (await isAnotherVisitorsAccount(session.userId, userId)) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const refusal = careTeamChangeRefusal(session, await loadCareTeamLeadIds(patientId), {
      kind: "add",
      userId: String(userId),
    });
    if (refusal) return NextResponse.json({ error: refusal }, { status: 403 });

    // Convert isLead to boolean (mobile sends 0/1 integers from SQLite)
    const isLeadBool = Boolean(isLead);

    // Check for existing active or removed record for this patient+user, and
    // write, under the pair's lock: the same request twice at the same moment
    // (a phone's retry, an edit that enrols the person) must not add two rows.
    let joined = false;
    const inserted = await db.transaction(async (tx) => {
      await lockCareTeamPlace(tx, patientId, userId);

      const existing = await tx
        .select()
        .from(patientCareTeam)
        .where(
          and(
            eq(patientCareTeam.patientId, patientId),
            eq(patientCareTeam.userId, userId),
          ),
        )
        .orderBy(sql`${patientCareTeam.removedAt} IS NULL DESC`)
        .limit(1);

      if (existing.length > 0) {
        joined = existing[0].removedAt != null;
        // Update existing record (re-activate if previously removed)
        const [row] = await tx
          .update(patientCareTeam)
          .set({
            role,
            isLead: isLeadBool,
            removedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(patientCareTeam.id, existing[0].id))
          .returning();
        return row;
      }
      // Insert new record
      joined = true;
      const [row] = await tx
        .insert(patientCareTeam)
        .values({
          ...(id ? { id } : {}),
          patientId,
          userId,
          role,
          isLead: isLeadBool,
          assignedAt: assignedAt ? new Date(assignedAt) : new Date(),
          assignedBy: assignedBy || session.userId,
        })
        .returning();
      return row;
    });

    // Conflict detection: check for multiple active leads on the same patient
    let conflict = null;
    if (isLeadBool) {
      const activeLeads = await db
        .select({ userId: patientCareTeam.userId })
        .from(patientCareTeam)
        .where(
          and(
            eq(patientCareTeam.patientId, patientId),
            eq(patientCareTeam.isLead, true),
            isNull(patientCareTeam.removedAt),
          ),
        );

      if (activeLeads.length > 1) {
        const conflictingIds = activeLeads.map((l) => l.userId);

        // Check if unresolved conflict already exists for this patient
        const existingConflict = await db
          .select()
          .from(careTeamConflicts)
          .where(
            and(
              eq(careTeamConflicts.patientId, patientId),
              eq(careTeamConflicts.status, "unresolved"),
            ),
          )
          .limit(1);

        if (existingConflict.length === 0) {
          // Create new conflict record
          const [newConflict] = await db
            .insert(careTeamConflicts)
            .values({
              patientId,
              conflictingUserIds: conflictingIds,
              status: "unresolved",
            })
            .returning();

          conflict = {
            id: newConflict.id,
            conflictingUserIds: conflictingIds,
          };

          console.log(
            `[care-team] Conflict detected for patient ${patientId}: ${conflictingIds.length} leads`,
          );

          // Notify conflicting users
          try {
            await notificationService.send({
              type: "alert",
              message:
                "Multiple clinicians claimed lead for the same patient. Please coordinate to resolve.",
              recipientIds: conflictingIds,
              title: "Care Team Conflict",
              patientId,
              redirectTo: noticeLink("care_team.lead_conflict", { patientId }),
            });
          } catch (notifError) {
            console.error(
              "[care-team] Failed to send conflict notification:",
              notifError,
            );
          }

          // Notify admins
          try {
            await notificationService.sendToAdmins({
              type: "alert",
              message: `Care team conflict: ${conflictingIds.length} clinicians claimed lead for a patient. Resolution needed.`,
              title: "Care Team Conflict (Admin)",
              patientId,
              redirectTo: noticeLink("care_team.lead_conflict_admin", { patientId }),
            });
          } catch (notifError) {
            console.error(
              "[care-team] Failed to send admin notification:",
              notifError,
            );
          }
        } else {
          // Update existing conflict with new user IDs
          await db
            .update(careTeamConflicts)
            .set({ conflictingUserIds: conflictingIds })
            .where(eq(careTeamConflicts.id, existingConflict[0].id));

          conflict = {
            id: existingConflict[0].id,
            conflictingUserIds: conflictingIds,
          };
        }
      }
    }

    // Sync care team JSON to patient record
    await syncCareTeamToPatient(patientId);

    // Sync user to patient's telegram thread (so patient messages appear for them)
    try {
      await addUserToPatientTelegramThread(patientId, userId);
    } catch (syncError) {
      console.error("[care-team POST] Telegram thread sync failed (non-fatal):", syncError);
    }

    // Added by someone else: they are told (My cases D6, F2; category case_list).
    if (joined && String(userId) !== session.userId) {
      await tellCareTeamAdded(patientId, String(userId), String(role), session);
    }

    return NextResponse.json({
      success: true,
      careTeamMember: inserted,
      conflict,
    });
  } catch (error) {
    console.error("[care-team POST] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

// PATCH: Update existing care team record (e.g., yield lead, change role)
export async function PATCH(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { id, isLead, role, removedAt } = body;

    if (!id) {
      return NextResponse.json(
        { error: "id is required" },
        { status: 400 },
      );
    }

    // Own row, the patient's lead, or an admin (lib/patient/careTeamChanges.ts).
    const found = await loadRowFor(id, body.patientId);
    if ("response" in found) return found.response;
    // A demo answers another visitor's place like a missing one.
    if (await isAnotherVisitorsAccount(session.userId, found.row.userId)) return CARE_TEAM_ROW_NOT_FOUND();
    const refusal = careTeamChangeRefusal(
      session,
      await loadCareTeamLeadIds(found.row.patientId),
      { kind: "change", rowUserId: found.row.userId },
    );
    if (refusal) return NextResponse.json({ error: refusal }, { status: 403 });

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (isLead !== undefined) updateData.isLead = Boolean(isLead);
    if (role !== undefined) {
      // The role goes into an enum column: a value outside its list is a 400, not a 500.
      const roleProblem = enumValueProblem("role", role, patientCareTeam.role);
      if (roleProblem) {
        return NextResponse.json({ error: roleProblem, field: "role" }, { status: 400 });
      }
      updateData.role = role;
    }
    if (removedAt !== undefined)
      updateData.removedAt = removedAt ? new Date(removedAt) : null;

    const [updated] = await db
      .update(patientCareTeam)
      .set(updateData)
      .where(eq(patientCareTeam.id, found.row.id))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Care team record not found" },
        { status: 404 },
      );
    }

    // If yielding lead (isLead changed to false/0), check if this resolves a conflict
    if (isLead !== undefined && !Boolean(isLead)) {
      const remainingLeads = await db
        .select({ userId: patientCareTeam.userId })
        .from(patientCareTeam)
        .where(
          and(
            eq(patientCareTeam.patientId, updated.patientId),
            eq(patientCareTeam.isLead, true),
            isNull(patientCareTeam.removedAt),
          ),
        );

      if (remainingLeads.length <= 1) {
        // Conflict resolved — only one (or zero) leads remain
        await db
          .update(careTeamConflicts)
          .set({
            status: "resolved",
            resolvedBy: session.userId,
            resolvedAt: new Date(),
            resolutionNotes: "Resolved automatically when a clinician yielded lead.",
          })
          .where(
            and(
              eq(careTeamConflicts.patientId, updated.patientId),
              eq(careTeamConflicts.status, "unresolved"),
            ),
          );
      }

      // Sync care team JSON to patient record
      await syncCareTeamToPatient(updated.patientId);
    }

    // If user is being removed via PATCH (removedAt set), remove from telegram thread
    if (removedAt) {
      try {
        await removeUserFromPatientTelegramThread(updated.patientId, updated.userId);
      } catch (syncError) {
        console.error("[care-team PATCH] Telegram thread sync failed (non-fatal):", syncError);
      }
    }

    return NextResponse.json({ success: true, careTeamMember: updated });
  } catch (error) {
    console.error("[care-team PATCH] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

// DELETE: Soft-delete a care team record (set removed_at)
export async function DELETE(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    // Own row, the patient's lead, or an admin (lib/patient/careTeamChanges.ts).
    const found = await loadRowFor(id, undefined);
    if ("response" in found) return found.response;
    // A demo answers another visitor's place like a missing one.
    if (await isAnotherVisitorsAccount(session.userId, found.row.userId)) return CARE_TEAM_ROW_NOT_FOUND();
    const refusal = careTeamChangeRefusal(
      session,
      await loadCareTeamLeadIds(found.row.patientId),
      { kind: "change", rowUserId: found.row.userId },
    );
    if (refusal) return NextResponse.json({ error: refusal }, { status: 403 });

    const [removed] = await db
      .update(patientCareTeam)
      .set({
        removedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(patientCareTeam.id, found.row.id))
      .returning();

    if (!removed) {
      return NextResponse.json(
        { error: "Care team record not found" },
        { status: 404 },
      );
    }

    // Sync care team JSON to patient record
    await syncCareTeamToPatient(removed.patientId);

    // Remove user from patient's telegram thread
    try {
      await removeUserFromPatientTelegramThread(removed.patientId, removed.userId);
    } catch (syncError) {
      console.error("[care-team DELETE] Telegram thread sync failed (non-fatal):", syncError);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[care-team DELETE] Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
