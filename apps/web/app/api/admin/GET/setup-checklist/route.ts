// app/api/admin/GET/setup-checklist/route.ts
//
// The admin dashboard's setup checklist: each step after install, worked out
// from real state, plus the steps admins tick by hand.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { checklistReader } from "@/lib/admin/setupChecklistReader";
import { getSetupChecklist } from "@/lib/admin/setupChecklist";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    const checklist = await getSetupChecklist(session.userId, await checklistReader());
    return NextResponse.json(checklist, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin][setup-checklist][GET]", error);
    return NextResponse.json({ message: "Could not load the setup checklist." }, { status: 500 });
  }
}
