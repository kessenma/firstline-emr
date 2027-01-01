// app/api/admin/GET/modules/route.ts
//
// The organization modules with their switches, the preset and what a preset fills in, for the
// Modules admin section (docs/features/org-modules/README.md, Phase 1). Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import type { ModulesAdminResponse } from "@firstline/shared/modules";
import { listModules } from "@/lib/moduleSwitches";
import { errorSummary } from "@/lib/errorSummary";
import { requireAdmin } from "@/lib/org/http";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    return NextResponse.json((await listModules()) satisfies ModulesAdminResponse);
  } catch (error) {
    console.error("[admin][modules][GET]", errorSummary(error));
    return NextResponse.json({ message: "Could not load the modules." }, { status: 500 });
  }
}
