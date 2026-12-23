// app/api/admin/profile-update-requests/[requestId]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  userProfileUpdateRequests,
  users,
  userProfileLogs,
} from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { notifyUserOfProfileUpdateResponse } from "@/lib/notifications/profileUpdateNotifications";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  approvedLogChange,
  checkStoredValue,
  declinedLogChange,
  RequestAlreadyReviewed,
} from "@/lib/profile/adminGatedChanges";
import {
  DOCTOR_NEEDS_A_SPECIALTY,
  LAST_SPECIALTY_MESSAGE,
  REQUEST_OUTCOME_LABELS,
  describeGatedValue,
  isProviderKindProfileField,
  providerKindRequestValue,
  removesLastSpecialty,
  requestOutcome,
  type StoredAccountType,
} from "@firstline/shared/user";
import { demoBlocked } from "@/lib/demo/http";
import { isAnotherVisitorsAccount, isAnotherVisitorsRow, isSeededAccount } from "@/lib/demo/visitorTargets";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { checkPersonSpecialties, writePersonSpecialties } from "@/lib/specialties/assign";
import {
  checkProviderKindRequest,
  heldProviderKind,
  type CheckedProviderKindRequest,
} from "@/lib/providerKinds/statement";

export const dynamic = "force-dynamic";

// PATCH - Approve or deny a profile update request
export async function PATCH(
  request: NextRequest,
  props: { params: Promise<{ requestId: string }> },
) {
  const params = await props.params;
  try {
    // Verify admin access using DAL (works with both cookies and Bearer tokens)
    const session = await verifySessionFromRequest(request);

    if (!session || !session.isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { action, reviewNotes } = body;

    // Validate action
    if (!action || !["approve", "deny"].includes(action)) {
      return NextResponse.json(
        { error: 'Invalid action. Must be "approve" or "deny"' },
        { status: 400 },
      );
    }

    // Get the request
    const updateRequest = await db.query.userProfileUpdateRequests.findFirst({
      where: eq(userProfileUpdateRequests.id, params.requestId),
    });

    // A demo answers a request of another visitor's own account like a missing one.
    if (!updateRequest || (await isAnotherVisitorsAccount(session.userId, updateRequest.userId))) {
      return NextResponse.json(
        { error: "Update request not found" },
        { status: 404 },
      );
    }

    // Check if already processed (withdrawn by its sender or closed by a direct change too)
    if (updateRequest.status !== "pending") {
      const outcome = requestOutcome(updateRequest);
      return NextResponse.json(
        { error: `This request is already closed: ${REQUEST_OUTCOME_LABELS[outcome].toLowerCase()}`, outcome },
        { status: 409 },
      );
    }

    // On a demo, seeded staff keep their account type and specialties: a request of theirs
    // can be declined, not approved. Everywhere else this check doesn't run.
    if (action === "approve" && (await isSeededAccount(updateRequest.userId))) return demoBlocked();

    // Get admin user details
    const adminUser = await db.query.users.findFirst({
      where: eq(users.id, session.userId),
    });

    if (!adminUser) {
      return NextResponse.json(
        { error: "Admin user not found" },
        { status: 404 },
      );
    }

    const newStatus = action === "approve" ? "approved" : "denied";
    const fieldName = updateRequest.fieldName;
    const notes: string | null =
      typeof reviewNotes === "string" && reviewNotes.trim() ? reviewNotes.trim() : null;

    // An old request can hold a value the database can't store (an account type that isn't
    // one): refuse to apply it and leave it open, so the admin can decline it instead.
    let approvedValue: string | string[] | null = null;
    // A kind of care provider or a stage of training: what the account may be given now
    // (lib/providerKinds/statement.ts). The same refusal as below leaves the request open.
    const kindField = isProviderKindProfileField(fieldName) ? fieldName : null;
    let approvedKind: Extract<CheckedProviderKindRequest, { ok: true }> | null = null;
    if (action === "approve" && kindField) {
      const kind = await checkProviderKindRequest(
        db,
        updateRequest.userId,
        kindField,
        updateRequest.requestedValue,
      );
      if (!kind.ok) {
        return NextResponse.json(
          { error: `This request can't be applied: ${kind.message}. Decline it instead.`, code: kind.code },
          { status: 422 },
        );
      }
      approvedKind = kind;
    } else if (action === "approve" && !isProviderKindProfileField(fieldName)) {
      // Specialties: what this person may hold now (lib/specialties/assign.ts).
      const checked =
        fieldName === "doctorSpecialty"
          ? await checkPersonSpecialties(db, updateRequest.userId, updateRequest.requestedValue)
          : checkStoredValue(fieldName, updateRequest.requestedValue);
      if (!checked.ok) {
        return NextResponse.json(
          { error: `This request can't be applied: ${checked.message}. Decline it instead.` },
          { status: 422 },
        );
      }
      approvedValue = checked.value;
      // A Doctor account keeps at least one specialty: leave the request open to decline.
      if (fieldName === "doctorSpecialty") {
        const person = await db.query.users.findFirst({
          where: eq(users.id, updateRequest.userId),
          columns: { accountType: true },
          extras: personSpecialtiesExtra(),
        });
        if (removesLastSpecialty(person?.accountType, person?.doctorSpecialty, approvedValue)) {
          return NextResponse.json(
            { error: `${LAST_SPECIALTY_MESSAGE} Decline this request instead.`, code: DOCTOR_NEEDS_A_SPECIALTY },
            { status: 400 },
          );
        }
      }
    }

    // One transaction: the request's status, the profile change and the profile log entry are
    // all written or none is. The status update only matches a request that is still pending,
    // so two admins reviewing at once can't both apply it.
    try {
      await db.transaction(async (tx) => {
        const reviewed = await tx
          .update(userProfileUpdateRequests)
          .set({
            status: newStatus,
            reviewedBy: session.userId,
            reviewedByEmail: adminUser.email,
            reviewedByName: `${adminUser.firstName} ${adminUser.lastName}`,
            reviewedAt: new Date(),
            reviewNotes: notes,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(userProfileUpdateRequests.id, params.requestId),
              eq(userProfileUpdateRequests.status, "pending"),
            ),
          )
          .returning({ id: userProfileUpdateRequests.id });
        if (reviewed.length === 0) throw new RequestAlreadyReviewed();

        // The value the person has now (it may differ from the one stored with the request).
        const person = await tx.query.users.findFirst({
          where: eq(users.id, updateRequest.userId),
          columns: { accountType: true },
          extras: personSpecialtiesExtra(),
        });
        const currentValue = kindField
          ? providerKindRequestValue(kindField, await heldProviderKind(tx, updateRequest.userId))
          : fieldName === "accountType"
            ? (person?.accountType ?? null)
            : (person?.doctorSpecialty ?? []);

        if (approvedKind) {
          if (approvedKind.changed) {
            await tx
              .update(users)
              .set({ ...approvedKind.columns, updatedAt: new Date() })
              .where(eq(users.id, updateRequest.userId));
          }
        } else if (action === "approve" && fieldName === "accountType") {
          await tx
            .update(users)
            .set({ accountType: approvedValue as StoredAccountType, updatedAt: new Date() })
            .where(eq(users.id, updateRequest.userId));
        } else if (action === "approve") {
          await writePersonSpecialties(tx, updateRequest.userId, approvedValue as string[]);
        }

        await tx.insert(userProfileLogs).values({
          userId: updateRequest.userId,
          changedBy: session.userId,
          changes: [
            action === "approve"
              ? approvedLogChange({
                  field: fieldName,
                  oldValue: currentValue,
                  newValue: approvedKind ? approvedKind.requestValue : approvedValue,
                  requestId: params.requestId,
                  reviewNotes: notes,
                })
              : declinedLogChange({
                  field: fieldName,
                  currentValue,
                  requestedValue: updateRequest.requestedValue,
                  requestId: params.requestId,
                  reviewNotes: notes,
                }),
          ],
          isAdminAction: true,
        });
      });
    } catch (txError) {
      if (txError instanceof RequestAlreadyReviewed) {
        return NextResponse.json({ error: txError.message }, { status: 409 });
      }
      throw txError;
    }

    // Notify the user of the approval/denial
    try {
      await notifyUserOfProfileUpdateResponse({
        userId: updateRequest.userId,
        fieldName: updateRequest.fieldName,
        // A kind reads as words ("Doctor, in training"), not as the stored shape.
        requestedValue: kindField
          ? (approvedKind?.words.after ?? describeGatedValue(updateRequest.requestedValue, kindField))
          : updateRequest.requestedValue,
        status: newStatus,
        reviewedByName: `${adminUser.firstName} ${adminUser.lastName}`,
        reviewNotes: reviewNotes,
        requestId: params.requestId,
      });
    } catch (notificationError) {
      console.error("Error sending user notification:", notificationError);
      // Don't fail the request if notification fails
    }

    return NextResponse.json(
      {
        message: action === "approve" ? "Request approved" : "Request declined",
        status: newStatus,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error processing profile update request:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// DELETE - Delete a profile update request
export async function DELETE(
  request: NextRequest,
  props: { params: Promise<{ requestId: string }> },
) {
  const params = await props.params;
  try {
    // Verify admin access using DAL (works with both cookies and Bearer tokens)
    const session = await verifySessionFromRequest(request);

    if (!session || !session.isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // A demo answers a request of another visitor's own account like a missing one.
    if (
      await isAnotherVisitorsRow(
        session.userId,
        userProfileUpdateRequests,
        userProfileUpdateRequests.id,
        userProfileUpdateRequests.userId,
        params.requestId,
      )
    ) {
      return NextResponse.json({ error: "Update request not found" }, { status: 404 });
    }

    // Delete the request
    await db
      .delete(userProfileUpdateRequests)
      .where(eq(userProfileUpdateRequests.id, params.requestId));

    return NextResponse.json(
      { message: "Profile update request deleted successfully" },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error deleting profile update request:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
