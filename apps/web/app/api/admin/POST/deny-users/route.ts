// app/api/admin/POST/deny-users/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { and, inArray, isNull } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { denyAccounts } from "@/lib/account/denyAccounts";
import { isDemo } from "@/lib/demo/config";
import { demoBlocked } from "@/lib/demo/http";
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

    // Parse request body to get user IDs
    const { userIds } = await request.json();

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return NextResponse.json(
        { message: "Invalid or missing user IDs" },
        { status: 400 },
      );
    }

    // A demo answers another visitor's own account like a missing one.
    if (await namesAnotherVisitor(session.userId, userIds)) {
      return NextResponse.json({ message: "No users found" }, { status: 404 });
    }

    // On a demo only people still waiting for approval can be denied, so a
    // visitor can't lock the demo's own accounts. Any other target refuses
    // the whole request. Everywhere else this check doesn't run.
    if (await isDemo()) {
      const wanted = new Set<string>(userIds.map((id: unknown) => String(id)));
      const waiting = await db
        .select({ id: users.id })
        .from(users)
        .where(and(inArray(users.id, [...wanted]), isNull(users.authorized)));
      if (waiting.length !== wanted.size) return demoBlocked();
    }

    // Not approved any more; phone and web sessions, push devices, care teams,
    // conversations and the staff-bot link end with it (lib/account/denyAccounts.ts).
    await denyAccounts(userIds, session.userId);

    return NextResponse.json({
      message: "Users denied successfully",
      updatedCount: userIds.length,
    });
  } catch (error) {
    console.error("Error denying users:", error);
    return NextResponse.json(
      { message: "Failed to deny users" },
      { status: 500 },
    );
  }
}
