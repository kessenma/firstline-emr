// app/api/admin/POST/reset-two-factor/route.ts
//
// An administrator resets another account's second sign-in step, after
// confirming who the person is (they lost or replaced their phone). See
// lib/recoveryCodes.ts adminResetTwoFactor: the authenticator app, passkeys
// and unused backup codes stop working, every session of the account ends,
// and the answer holds one temporary code (24 hours) for the administrator to
// give the person. The code is shown once and never stored in plain text.
//
// An administrator can't reset their own account here: another administrator
// has to confirm them. The person is told by email when mail is set up, and
// in the staff bot when linked.
//
// Only under the organization setting "any_admin" (lib/twoFactorResetPolicy.ts).
// "two_admins" goes through /api/admin/POST/two-factor-reset-requests; "off"
// is refused.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { adminResetTwoFactor } from "@/lib/recoveryCodes";
import { getTwoFactorResetPolicy, tellPersonOfReset } from "@/lib/twoFactorResetPolicy";
import { TWO_FACTOR_RESETS_OFF, TWO_FACTOR_RESET_NEEDS_SECOND_ADMIN } from "@firstline/shared/2fa";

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
  if (userId === session.userId) {
    return NextResponse.json(
      { error: "You can't reset your own two-factor sign-in. Ask another administrator." },
      { status: 400 },
    );
  }

  try {
    const policy = await getTwoFactorResetPolicy();
    if (policy === "off") {
      return NextResponse.json({ error: TWO_FACTOR_RESETS_OFF, policy }, { status: 403 });
    }
    if (policy === "two_admins") {
      return NextResponse.json({ error: TWO_FACTOR_RESET_NEEDS_SECOND_ADMIN, policy }, { status: 403 });
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { id: true, email: true },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    const result = await adminResetTwoFactor({ adminId: session.userId, userId });

    // Best effort: the reset stands whether or not the email or Telegram notice goes out.
    await tellPersonOfReset(user.id, user.email);

    return NextResponse.json(result);
  } catch (error) {
    console.error("Two-factor reset error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Failed to reset two-factor sign-in" }, { status: 500 });
  }
}
