// apps/web/app/api/user/check-authorization/route.ts
// Lightweight endpoint to check if user has been approved
// Called by WaitingRoom when app returns to foreground

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { accountFromSessionToken } from "@/lib/sessionTokenAccount";

export async function GET(request: NextRequest) {
  try {
    // Get token from Authorization header
    const authHeader = request.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.substring(7);

    // Session token for this account (signature, purpose, token version).
    // Pending accounts are the point of this endpoint.
    const found = await accountFromSessionToken(token, { allowPending: true });
    if (!found) {
      return NextResponse.json(
        { error: "Invalid or expired token" },
        { status: 401 },
      );
    }
    const decoded = { id: found.claims.id };

    // Check user's authorization status in database
    const user = await db.query.users.findFirst({
      where: eq(users.id, decoded.id),
      columns: {
        id: true,
        authorized: true,
        approvalDate: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({
      authorized: !!user.authorized,
      approvalDate: user.approvalDate,
    });
  } catch (error) {
    console.error("Error checking authorization:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
