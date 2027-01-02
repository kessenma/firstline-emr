// app/api/admin/POST/setup-checklist/route.ts
//
// Tick or untick a manual checklist step, or hide or show the checklist.
// Body: { action: "tick" | "untick", step } or { action: "hide" | "show" }.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { checklistReader } from "@/lib/admin/setupChecklistReader";
import {
  applyChecklistAction,
  getSetupChecklist,
  parseChecklistAction,
} from "@/lib/admin/setupChecklist";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const action = parseChecklistAction(await request.json().catch(() => null));
  if (!action) return NextResponse.json({ message: "Unknown checklist action." }, { status: 400 });
  try {
    await applyChecklistAction(action, session.userId);
    return NextResponse.json(await getSetupChecklist(session.userId, await checklistReader()));
  } catch (error) {
    console.error("[admin][setup-checklist][POST]", error);
    return NextResponse.json({ message: "Could not save the checklist." }, { status: 500 });
  }
}
