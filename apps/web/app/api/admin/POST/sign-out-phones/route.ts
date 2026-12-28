// app/api/admin/POST/sign-out-phones/route.ts
//
// An admin ends one account's sessions: its phones, its browsers, or both
// (sessions plan, Phase 1). Each ended staff session (lib/sessions/) is
// refused at its next request: a phone asks to sign in again, a browser goes
// to the sign-in page. The admin's own other sessions are left alone unless
// they end their own account's.
//
// Body: { userId, kind?: "phone" | "web" | "both" }. Without `kind` it ends the
// phones only, as this route always has.
//
// The account's version numbers are not raised here: the sessions themselves
// end, so ending the phones leaves the browser's own API token working (and
// the other way round). Each kind ended is written to the account's record
// (user_profile_logs) with the admin's id.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userProfileLogs, users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { endStaffSessionsOf, type StaffSessionKind } from "@/lib/sessions";
import { errorSummary } from "@/lib/errorSummary";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What each choice ends. */
const KINDS: Record<string, StaffSessionKind[]> = {
  phone: ["phone"],
  web: ["web"],
  both: ["web", "phone"],
};

/** The record's field for each kind. */
const LOG_FIELD: Record<StaffSessionKind, string> = {
  phone: "phoneSessions",
  web: "webSessions",
  cli: "commandLineSessions",
};

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ message: "Sign in first" }, { status: 401 });
  }
  if (!session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }

  let userId: unknown;
  let kind: unknown;
  try {
    ({ userId, kind } = await request.json());
  } catch {
    userId = undefined;
  }
  if (typeof userId !== "string" || !UUID.test(userId)) {
    return NextResponse.json({ message: "A user id is required" }, { status: 400 });
  }
  const choice = kind === undefined ? "phone" : kind;
  const kinds =
    typeof choice === "string" && Object.prototype.hasOwnProperty.call(KINDS, choice)
      ? KINDS[choice]
      : null;
  if (!kinds) {
    return NextResponse.json(
      { message: 'kind must be "phone", "web" or "both"' },
      { status: 400 },
    );
  }

  try {
    const found = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true },
    });
    if (!found) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    const ended: Partial<Record<StaffSessionKind, number>> = {};
    for (const k of kinds) {
      ended[k] = await endStaffSessionsOf(userId, { kinds: [k], reason: "ended_by_admin" });
    }

    await db.insert(userProfileLogs).values({
      userId,
      changedBy: session.userId,
      changes: kinds.map((k) => ({
        field: LOG_FIELD[k],
        oldValue: null,
        newValue: "signed out by an admin",
      })),
      isAdminAction: true,
    });

    console.log(
      `[admin] ${kinds.join(" and ")} sessions ended for user ${userId} by admin ${session.userId}`,
    );
    return NextResponse.json({ ok: true, ended });
  } catch (error) {
    console.error("[admin] ending sessions failed:", errorSummary(error));
    return NextResponse.json(
      { message: "Could not sign this user out. Try again." },
      { status: 500 },
    );
  }
}
