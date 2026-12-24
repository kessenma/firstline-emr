// app/api/admin/POST/clear-sign-in-limit/route.ts
//
// An administrator clears an account's wrong sign-in tries (lib/signInLimits.ts):
// after it, password and code tries no longer wait, and a locked account can
// sign in again. Body `{ userId }`. Kept in the account's change log.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userProfileLogs, users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { clearSignInLimit, signInLimitOf } from "@/lib/signInLimits";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  let userId: unknown;
  try {
    ({ userId } = await request.json());
  } catch {
    userId = undefined;
  }
  if (typeof userId !== "string" || !UUID.test(userId)) {
    return NextResponse.json({ error: "User ID is required" }, { status: 400 });
  }

  try {
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const before = await signInLimitOf(userId);
    await clearSignInLimit(userId);
    if (before.failures > 0 || before.locked || before.waitUntil) {
      await db.insert(userProfileLogs).values({
        userId,
        changedBy: session.userId,
        changes: [
          {
            field: "signInLimit",
            oldValue: before.locked ? "locked" : `${before.failures} wrong tries`,
            newValue: "cleared",
          },
        ],
        isAdminAction: true,
      });
    }
    return NextResponse.json({ cleared: true, signInLimit: await signInLimitOf(userId) });
  } catch (error) {
    console.error("Clear sign-in limit error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to clear the sign-in lock" }, { status: 500 });
  }
}
