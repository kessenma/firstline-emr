// apps/web/app/api/admin/GET/server-setup/route.ts
// Admin: every setting the server uses (set or missing, secrets as hints only)
// live checks of the database, storage and telegram-bots container, and the
// running version with any newer commits on its branch.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { serverConfigStatus } from "@firstline/shared/server-config";
import { runServerChecks } from "@/lib/server-config/checks";
import { getVersionInfo } from "@/lib/server-config/version";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session?.isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const [checks, version] = await Promise.all([runServerChecks(host), getVersionInfo()]);
  return NextResponse.json(
    { features: serverConfigStatus(process.env), checks, version },
    { headers: { "Cache-Control": "no-store" } },
  );
}
