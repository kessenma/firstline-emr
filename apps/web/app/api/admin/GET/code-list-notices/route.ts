// app/api/admin/GET/code-list-notices/route.ts
//
// Whether the Admin Dashboard shows the one-time reminder to add the code list notices to the
// organization's own staff terms (Q107; lib/org/codeListNotices.ts). Admins only. Dismissing
// the reminder is kept in the admin's browser (CodeListNoticesReminderView), not here.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getCodeListNoticesReminder } from "@/lib/org/legal";
import { requireAdmin } from "@/lib/org/http";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    return NextResponse.json(await getCodeListNoticesReminder());
  } catch (error) {
    console.error("[admin][code-list-notices][GET]", error);
    return NextResponse.json({ message: "Could not check the staff terms." }, { status: 500 });
  }
}
