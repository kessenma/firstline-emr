// app/api/profile-update-requests/route.ts
//
// A person's requests to change their own account type or specialties (edge audit Phase 6):
// only an admin changes those directly, everyone else asks here and an admin approves or
// declines (PATCH /api/admin/profile-update-requests/{id}).
//
// One open request per person and field: a second request for the same field replaces the
// open one's value (answer 200, `replaced: true`) instead of piling up requests an admin would
// have to decline one by one. Values are checked against what the database stores, and the
// current value is read from the database, never taken from the client.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { userProfileUpdateRequests, users } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { notifyAdminsOfProfileUpdateRequest } from "@/lib/notifications/profileUpdateNotifications";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  DOCTOR_NEEDS_A_SPECIALTY,
  LAST_SPECIALTY_MESSAGE,
  isAdminGatedField,
  isProfileRequestStatus,
  isProviderKindProfileField,
  removesLastSpecialty,
  sameGatedValue,
} from "@firstline/shared/user";
import { checkStoredValue } from "@/lib/profile/adminGatedChanges";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { checkPersonSpecialties } from "@/lib/specialties/assign";
import { checkProviderKindRequest } from "@/lib/providerKinds/statement";

// POST - Create (or replace) the open request for a field
export async function POST(request: NextRequest) {
  try {
    // Cookie (web) or Bearer token (phone)
    const session = await verifySessionFromRequest(request);

    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const fieldName = body?.fieldName;
    const requestedValue = body?.requestedValue;

    if (!fieldName || requestedValue === undefined) {
      return NextResponse.json(
        { error: "Missing required fields: fieldName and requestedValue" },
        { status: 400 },
      );
    }

    // A kind of care provider or a stage of training is requested the same way.
    const kindField = isProviderKindProfileField(fieldName) ? fieldName : null;
    if (!kindField && !isAdminGatedField(fieldName)) {
      return NextResponse.json(
        {
          error:
            "Invalid field name. Only doctorSpecialty and accountType require admin approval.",
        },
        { status: 400 },
      );
    }

    // What this account may be given as a kind and stage (lib/providerKinds/statement.ts).
    const kind = kindField
      ? await checkProviderKindRequest(db, session.userId, kindField, requestedValue)
      : null;
    if (kind && !kind.ok) {
      return NextResponse.json({ error: kind.message, code: kind.code }, { status: 400 });
    }

    // Specialties: what this person may hold (lib/specialties/assign.ts).
    const checked = kind
      ? { ok: true as const, value: kind.requestValue }
      : fieldName === "doctorSpecialty"
        ? await checkPersonSpecialties(db, session.userId, requestedValue, { ownSetup: true })
        : checkStoredValue(fieldName, requestedValue);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.message }, { status: 400 });
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, session.userId),
      extras: personSpecialtiesExtra(),
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const currentValue = kind
      ? kind.currentValue
      : fieldName === "accountType"
        ? user.accountType
        : (user.doctorSpecialty ?? []);

    if (
      fieldName === "doctorSpecialty" &&
      removesLastSpecialty(user.accountType, currentValue, checked.value)
    ) {
      return NextResponse.json(
        { error: LAST_SPECIALTY_MESSAGE, code: DOCTOR_NEEDS_A_SPECIALTY },
        { status: 400 },
      );
    }

    if (kind ? !kind.changed : sameGatedValue(fieldName, currentValue, checked.value)) {
      return NextResponse.json(
        { error: "That is already on your profile: nothing to request." },
        { status: 400 },
      );
    }

    const existingPendingRequest =
      await db.query.userProfileUpdateRequests.findFirst({
        where: and(
          eq(userProfileUpdateRequests.userId, session.userId),
          eq(userProfileUpdateRequests.fieldName, fieldName),
          eq(userProfileUpdateRequests.status, "pending"),
        ),
      });

    const now = new Date();
    let saved: typeof userProfileUpdateRequests.$inferSelect | undefined;
    if (existingPendingRequest) {
      [saved] = await db
        .update(userProfileUpdateRequests)
        .set({
          currentValue,
          requestedValue: checked.value,
          requestedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(userProfileUpdateRequests.id, existingPendingRequest.id),
            eq(userProfileUpdateRequests.status, "pending"),
          ),
        )
        .returning();
      if (!saved) {
        // Reviewed between the read and the write.
        return NextResponse.json(
          { error: "Your earlier request was just reviewed. Reload and try again." },
          { status: 409 },
        );
      }
    } else {
      [saved] = await db
        .insert(userProfileUpdateRequests)
        .values({
          userId: session.userId,
          fieldName,
          currentValue,
          requestedValue: checked.value,
          status: "pending",
          userEmail: user.email,
          userName: `${user.firstName} ${user.lastName}`,
        })
        .returning();
    }

    try {
      await notifyAdminsOfProfileUpdateRequest({
        userId: session.userId,
        userEmail: user.email,
        userName: `${user.firstName} ${user.lastName}`,
        fieldName,
        // A kind reads as its words ("Doctor, in training"), not as the stored shape.
        requestedValue: kind ? kind.words.after : checked.value,
        requestId: saved.id,
      });
    } catch (notificationError) {
      console.error("Error sending admin notification:", notificationError);
      // Don't fail the request if notification fails
    }

    const replaced = !!existingPendingRequest;
    return NextResponse.json(
      {
        message: replaced
          ? "Your open request was updated"
          : "Profile update request created successfully",
        request: saved,
        replaced,
      },
      { status: replaced ? 200 : 201 },
    );
  } catch (error) {
    console.error("Error creating profile update request:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// GET - The signed-in person's own requests
export async function GET(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);

    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    const mine = eq(userProfileUpdateRequests.userId, session.userId);
    const whereConditions =
      isProfileRequestStatus(status)
        ? and(mine, eq(userProfileUpdateRequests.status, status))
        : mine;

    const requests = await db.query.userProfileUpdateRequests.findMany({
      where: whereConditions,
      orderBy: (userProfileUpdateRequests, { desc }) => [
        desc(userProfileUpdateRequests.requestedAt),
      ],
    });

    return NextResponse.json({ requests }, { status: 200 });
  } catch (error) {
    console.error("Error fetching profile update requests:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
