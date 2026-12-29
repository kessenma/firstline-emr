// app/api/admin/POST/re-approve-users/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { approveAccounts } from "@/lib/account/approveAccounts";
import { namesAnotherVisitor } from "@/lib/demo/visitorTargets";
import { isValidUuid } from "@/lib/validation";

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

    // Retrieve the userIds from the request body: every entry must be an account id. A list
    // with an empty or made-up entry is a client mistake, so nobody is approved.
    const { userIds } = await request.json();

    if (
      !Array.isArray(userIds) ||
      userIds.length === 0 ||
      !userIds.every((id) => typeof id === "string" && isValidUuid(id))
    ) {
      return NextResponse.json(
        { message: "User IDs are required" },
        { status: 400 },
      );
    }

    // A demo answers another visitor's own account like a missing one.
    if (await namesAnotherVisitor(session.userId, userIds)) {
      return NextResponse.json({ message: "No users found" }, { status: 404 });
    }

    // Re-approve: approved again, denial date cleared. Accounts denied within the last
    // DENIAL_RESTORE_DAYS get back the care teams and conversations the denial removed
    // (lib/account/approveAccounts.ts); sessions and push devices return with sign-in.
    const approval = await approveAccounts(userIds, session.userId);

    return NextResponse.json(
      {
        message: "Users re-approved successfully",
        restored: approval.restored,
        tooLateToRestore: approval.tooLate,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error(
      "Error during user re-approval:",
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json(
      { message: "Re-approval failed. Try again." },
      { status: 500 },
    );
  }
}
