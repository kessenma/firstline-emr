// app/api/user-profile-logs/[userId]/route.ts
//
// One person's profile log, newest first. The person reads their own log; an admin reads
// anyone's (cookie or Bearer token).
//
// Pages: `?limit=&cursor=` answers `{ logs, nextCursor }` (cursor = the last entry's id; the
// next page starts after it, by time then id, so entries made meanwhile never shift a page).
// `?page=` (older clients) still answers `{ logs, pagination }`.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { userProfileLogs, users } from "@/db/schema";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { profileLogLimit } from "@firstline/shared/user";
import { isAnotherVisitorsAccount } from "@/lib/demo/visitorTargets";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  const { userId } = await context.params;

  // Support both NextAuth sessions (web) and JWT tokens (mobile)
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Own log, or an admin.
  const isOwner = session.userId === userId;
  const isAdmin = session.isAdmin === true;
  if (!isOwner && !isAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  // A demo answers another visitor's own account like a missing one.
  if (!UUID.test(userId) || (!isOwner && (await isAnotherVisitorsAccount(session.userId, userId)))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const limit = profileLogLimit(searchParams.get("limit"));
    const cursor = searchParams.get("cursor");
    const pageParam = searchParams.get("page");

    const columns = {
      id: userProfileLogs.id,
      userId: userProfileLogs.userId,
      changedBy: userProfileLogs.changedBy,
      changedAt: userProfileLogs.changedAt,
      changes: userProfileLogs.changes,
      isAdminAction: userProfileLogs.isAdminAction,
      createdAt: userProfileLogs.createdAt,
      changedByFirstName: users.firstName,
      changedByLastName: users.lastName,
    };
    type Row = { changedByFirstName: string | null; changedByLastName: string | null; id: string };
    const shape = <R extends Row>(rows: R[]) =>
      rows.map(({ changedByFirstName, changedByLastName, ...row }) => ({
        ...row,
        changedByName: `${changedByFirstName ?? ""} ${changedByLastName ?? ""}`.trim() || null,
      }));

    if (pageParam && !cursor) {
      const page = Math.max(1, Number.parseInt(pageParam, 10) || 1);
      const totalResult = await db
        .select({ count: count() })
        .from(userProfileLogs)
        .where(eq(userProfileLogs.userId, userId));
      const total = Number(totalResult[0]?.count ?? 0);
      const rows = await db
        .select(columns)
        .from(userProfileLogs)
        .leftJoin(users, eq(userProfileLogs.changedBy, users.id))
        .where(eq(userProfileLogs.userId, userId))
        .orderBy(desc(userProfileLogs.changedAt), desc(userProfileLogs.id))
        .limit(limit)
        .offset((page - 1) * limit);
      return NextResponse.json({
        logs: shape(rows),
        pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
      });
    }

    if (cursor && !UUID.test(cursor)) {
      return NextResponse.json({ error: "Invalid cursor" }, { status: 400 });
    }
    // After the cursor entry: older, or the same time and a smaller id.
    const after = cursor
      ? sql`(${userProfileLogs.changedAt}, ${userProfileLogs.id}) < (select l.changed_at, l.id from user_profile_logs l where l.id = ${cursor} and l.user_id = ${userId})`
      : undefined;

    const rows = await db
      .select(columns)
      .from(userProfileLogs)
      .leftJoin(users, eq(userProfileLogs.changedBy, users.id))
      .where(after ? and(eq(userProfileLogs.userId, userId), after) : eq(userProfileLogs.userId, userId))
      .orderBy(desc(userProfileLogs.changedAt), desc(userProfileLogs.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? page[page.length - 1].id : null;
    return NextResponse.json({ logs: shape(page), nextCursor });
  } catch (error) {
    console.error(
      "Error fetching user profile logs:",
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json({ error: "Failed to fetch profile logs" }, { status: 500 });
  }
}
