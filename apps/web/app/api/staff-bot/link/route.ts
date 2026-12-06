// apps/web/app/api/staff-bot/link/route.ts
// PATCH { paused } pauses or resumes Telegram notices; DELETE disconnects.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { setPaused, unlinkUser } from "@/lib/staff-bot/linking";
import { staffBotErrorResponse, unauthorized } from "../_shared";

export async function PATCH(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return unauthorized();
  const body = await request.json().catch(() => null);
  if (!body || typeof body.paused !== "boolean") {
    return NextResponse.json({ error: "paused is required" }, { status: 400 });
  }
  try {
    const ok = await setPaused(session.userId, body.paused);
    if (!ok) {
      return NextResponse.json({ error: "Telegram isn't connected" }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return staffBotErrorResponse(error, "pause");
  }
}

export async function DELETE(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return unauthorized();
  try {
    await unlinkUser(session.userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return staffBotErrorResponse(error, "unlink");
  }
}
