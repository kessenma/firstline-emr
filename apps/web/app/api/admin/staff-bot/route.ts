// Docs: https://docs.firstline.care/admin/staff-bot/
// apps/web/app/api/admin/staff-bot/route.ts
// Admin: the staff bot's status, settings and coverage; change settings.
// The bot token is never readable or settable here (env only).
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import {
  getStaffBotAdminOverview,
  updateStaffBotSettings,
  validateSettingsUpdate,
} from "@/lib/staff-bot/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session?.isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  return NextResponse.json(await getStaffBotAdminOverview());
}

export async function PATCH(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session?.isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const allowed = ["enabled", "mode", "detailLevel", "quietHoursBehavior", "callsEnabled", "deleteOnRead", "signInApproval", "orgDisplayName"];
  const update = Object.fromEntries(Object.entries(body).filter(([k]) => allowed.includes(k)));
  const error = validateSettingsUpdate(update);
  if (error) return NextResponse.json({ error }, { status: 400 });

  await updateStaffBotSettings(update, session.userId);
  console.log(`[staff-bot] settings changed by ${session.userId}: ${Object.keys(update).join(", ")}`);
  return NextResponse.json(await getStaffBotAdminOverview());
}
