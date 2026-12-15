// app/api/admin/POST/sign-out-phones/route.ts
//
// An admin ends every phone session of one account: the account's token
// version goes up, so each phone's session token is refused at its next
// request and the phone asks to sign in again. Web sessions are not changed.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userProfileLogs, users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { nextTokenVersion } from "@/lib/sessionTokenAccount";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ message: "Sign in first" }, { status: 401 });
  }
  if (!session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  let userId: unknown;
  try {
    ({ userId } = await request.json());
  } catch {
    userId = undefined;
  }
  if (typeof userId !== "string" || !UUID.test(userId)) {
    return NextResponse.json({ message: "A user id is required" }, { status: 400 });
  }

  try {
    const updated = await db
      .update(users)
      .set({ tokenVersion: nextTokenVersion(), updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (updated.length === 0) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    await db.insert(userProfileLogs).values({
      userId,
      changedBy: session.userId,
      changes: [{ field: "phoneSessions", oldValue: null, newValue: "signed out by an admin" }],
      isAdminAction: true,
    });

    console.log(
      `[admin] phone sessions ended for user ${userId} by admin ${session.userId}`,
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[admin] ending phone sessions failed:", error);
    return NextResponse.json(
      { message: "Could not sign this user out of their phones" },
      { status: 500 },
    );
  }
}
