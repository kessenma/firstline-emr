// app/api/admin/GET/server-links/route.ts
//
// Admin: links for the admin dashboards (web and the app's admin screen):
// - coolify: into Coolify, for the Open Coolify button. Null when FIRSTLINE_COOLIFY_URL isn't set.
// - analytics: the analytics console's address (NEXT_PUBLIC_ANALYTICS_URL), so the app no
//   longer carries a fixed one. Null when it isn't set. Only the address: the console's
//   passphrase stays on the server and the web admin page (admin-parity D8).

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { analyticsLink, coolifyLinks, type ServerLinksAnswer } from "@firstline/shared/server-config";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const answer: ServerLinksAnswer = {
    coolify: coolifyLinks({
      FIRSTLINE_COOLIFY_URL: process.env.FIRSTLINE_COOLIFY_URL,
      FIRSTLINE_COOLIFY_RESOURCE_PATH: process.env.FIRSTLINE_COOLIFY_RESOURCE_PATH,
    }),
    analytics: analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: process.env.NEXT_PUBLIC_ANALYTICS_URL }),
  };
  return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
}
