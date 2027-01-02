// apps/web/app/api/admin/GET/server-report/route.ts
// Admin: the plain-text diagnostic report for a support request. Names,
// states and versions only; no values, secrets or patient data.
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { serverConfigStatus } from "@firstline/shared/server-config";
import { runServerChecks } from "@/lib/server-config/checks";
import { getVersionInfo } from "@/lib/server-config/version";
import { collectRuntime } from "@/lib/server-config/runtime";
import { buildReport } from "@/lib/server-config/report";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const [checks, version, runtime] = await Promise.all([runServerChecks(host), getVersionInfo(), collectRuntime()]);
  const text = buildReport({ features: serverConfigStatus(process.env), checks, version, runtime });
  return NextResponse.json({ text }, { headers: { "Cache-Control": "no-store" } });
}
