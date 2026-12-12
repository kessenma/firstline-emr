// app/api/admin/GET/server-links/route.ts
//
// Admin: links into Coolify for the Open Coolify button (web dashboard and the
// app's admin screen). Null when FIRSTLINE_COOLIFY_URL isn't set.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { coolifyLinks } from "@firstline/shared/server-config";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const coolify = coolifyLinks({
    FIRSTLINE_COOLIFY_URL: process.env.FIRSTLINE_COOLIFY_URL,
    FIRSTLINE_COOLIFY_RESOURCE_PATH: process.env.FIRSTLINE_COOLIFY_RESOURCE_PATH,
  });
  return NextResponse.json({ coolify }, { headers: { "Cache-Control": "no-store" } });
}
