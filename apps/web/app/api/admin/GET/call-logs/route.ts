// app/api/admin/GET/call-logs/route.ts
// Global staff-call log for admins.
//
// Distinct from /api/calls/user/[userId], which is one person's history through
// getCallHistory(). This is every call on the system, so it is paginated by
// offset (admins jump around pages) rather than by the cursor the Recents list
// uses, and it hydrates *all* participants rather than "everyone except me".
// The query is lib/admin/callLog.ts (on a demo, a visitor sees the seeded clinic's
// calls and their own only).
//
// Not an extension of userProfileLogs: that table is a field-level diff and
// cannot represent a call. Read from `calls` instead.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { readCallLog } from "@/lib/admin/callLog";

export const dynamic = "force-dynamic";

const MAX_LIMIT = 200;

export async function GET(req: NextRequest) {
  const session = await verifySessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);

  const rawPage = Number(searchParams.get("page") ?? 1);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.trunc(rawPage) : 1;

  const rawLimit = Number(searchParams.get("limit") ?? 50);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 1), MAX_LIMIT)
    : 50;

  const status = searchParams.get("status");
  const days = Number(searchParams.get("days") ?? 0);

  try {
    return NextResponse.json(await readCallLog(session.userId, { page, limit, status, days }));
  } catch (error) {
    console.error("Error fetching admin call logs:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
