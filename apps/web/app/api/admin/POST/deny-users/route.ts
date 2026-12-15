// app/api/admin/POST/deny-users/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { and, inArray, isNull } from "drizzle-orm";
import { verifySessionFromRequest } from "@/lib/dal";
import { disconnectStaffBot } from "@/lib/staff-bot/linking";
import { nextTokenVersion } from "@/lib/sessionTokenAccount";
import { isDemo } from "@/lib/demo/config";
import { demoBlocked } from "@/lib/demo/http";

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

    // Update users to set authorized to false and add denialDate
    const result = await db
      .update(users)
      .set({
        authorized: false,
        // Ends the account's phone sessions, also if it is approved again later.
        tokenVersion: nextTokenVersion(),
        denialDate: new Date(),
        updatedAt: new Date(),
      })
      .where(inArray(users.id, userIds));

    // A denied account keeps no Telegram connection. Nothing more is sent to
    // it (the notifications server also checks the account at send time).
    await disconnectStaffBot(userIds);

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
