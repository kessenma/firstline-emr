// app/api/admin/POST/code-list-notices/route.ts
//
// Closes the code list notices reminder (Q107) for this admin's account, on every device
// (Q124). Admins only. Answers { dismissed: true }; repeating it is harmless.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { dismissCodeListNotices } from "@/lib/org/codeListNoticesDismissal";
import { requireAdmin } from "@/lib/org/http";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    await dismissCodeListNotices(session.userId);
    return NextResponse.json({ dismissed: true });
  } catch (error) {
    console.error("[admin][code-list-notices][POST]", error instanceof Error ? error.message : error);
    return NextResponse.json({ message: "Could not save that." }, { status: 500 });
  }
}
