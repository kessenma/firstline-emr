// app/api/profile-update-requests/[requestId]/route.ts
//
// A person withdraws their own open account type / specialty request:
// PATCH { action: "withdraw" }. Cookie (web) or Bearer token (phone).
//
// The database has no "withdrawn" status, so the request is closed as denied with the fixed
// note REQUEST_WITHDRAWN_NOTE (requestOutcome in @firstline/shared/user reads it back), and
// the person's profile log gets a "Request withdrawn" entry in the same transaction.
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { userProfileLogs, userProfileUpdateRequests, users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { isAdminGatedField, requestOutcome } from "@firstline/shared/user";
import { closedLogChange, withdrawnRequestUpdate } from "@/lib/profile/adminGatedChanges";

export const dynamic = "force-dynamic";

class AlreadyClosed extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: NextRequest,
  props: { params: Promise<{ requestId: string }> },
) {
  const { requestId } = await props.params;
  try {
    const session = await verifySessionFromRequest(request);
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (body?.action !== "withdraw") {
      return NextResponse.json({ error: 'Invalid action. Must be "withdraw"' }, { status: 400 });
    }

    // Someone else's request reads as missing: nobody learns which ids exist.
    if (!UUID.test(requestId)) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }
    const row = await db.query.userProfileUpdateRequests.findFirst({
      where: and(
        eq(userProfileUpdateRequests.id, requestId),
        eq(userProfileUpdateRequests.userId, session.userId),
      ),
    });
    if (!row) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }
    if (row.status !== "pending") {
      const outcome = requestOutcome(row);
      return NextResponse.json(
        { error: `This request is already closed (${outcome}).`, outcome },
        { status: 409 },
      );
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, session.userId),
      columns: { email: true, firstName: true, lastName: true, accountType: true, doctorSpecialty: true },
    });
    const field = row.fieldName;
    const current =
      field === "accountType" ? (user?.accountType ?? null) : (user?.doctorSpecialty ?? []);

    try {
      await db.transaction(async (tx) => {
        const closed = await tx
          .update(userProfileUpdateRequests)
          .set(withdrawnRequestUpdate({ userId: session.userId, user }))
          .where(
            and(
              eq(userProfileUpdateRequests.id, requestId),
              eq(userProfileUpdateRequests.userId, session.userId),
              eq(userProfileUpdateRequests.status, "pending"),
            ),
          )
          .returning({ id: userProfileUpdateRequests.id });
        if (closed.length === 0) throw new AlreadyClosed();

        if (isAdminGatedField(field)) {
          await tx.insert(userProfileLogs).values({
            userId: session.userId,
            changedBy: session.userId,
            isAdminAction: false,
            changes: [
              closedLogChange({
                field,
                value: current,
                requestedValue: row.requestedValue,
                requestId,
                decision: "withdrawn",
              }),
            ],
          });
        }
      });
    } catch (error) {
      if (error instanceof AlreadyClosed) {
        return NextResponse.json(
          { error: "An admin reviewed this request a moment ago. Reload to see it." },
          { status: 409 },
        );
      }
      throw error;
    }

    return NextResponse.json({ message: "Request withdrawn", outcome: "withdrawn" });
  } catch (error) {
    console.error(
      "Error withdrawing profile update request:",
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
