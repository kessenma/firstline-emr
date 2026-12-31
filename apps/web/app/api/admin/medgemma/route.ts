// apps/web/app/api/admin/medgemma/route.ts
// Admin: MedGemma's status, settings and record (GET); change the settings (PATCH).
// The address, key and model name are never readable or settable here (env only).
import { NextRequest, NextResponse } from "next/server";
import { readMedGemmaSettingsPatch } from "@firstline/shared/medgemma";
import { requireAdmin } from "@/lib/org/http";
import { getMedGemmaAdminOverview } from "@/lib/medgemma/admin";
import { updateMedGemmaSettings } from "@/lib/medgemma/settings";
import { countWaitingForSuggestion } from "@/lib/medgemma/triageSpecialty";
import { errorSummary } from "@/lib/errorSummary";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    return NextResponse.json(await getMedGemmaAdminOverview({ countWaiting: countWaitingForSuggestion }), { headers: NO_STORE });
  } catch (error) {
    console.error("[medgemma] could not read the overview:", errorSummary(error));
    return NextResponse.json({ error: "Could not read MedGemma's settings" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const patch = readMedGemmaSettingsPatch(await request.json().catch(() => null));
  if (!patch.ok) return NextResponse.json({ error: patch.error }, { status: 400 });
  try {
    await updateMedGemmaSettings(patch.value, session.userId);
    console.log(`[medgemma] settings changed by ${session.userId}: ${Object.keys(patch.value).join(", ")}`);
    return NextResponse.json(await getMedGemmaAdminOverview({ countWaiting: countWaitingForSuggestion }), { headers: NO_STORE });
  } catch (error) {
    console.error("[medgemma] could not save the settings:", errorSummary(error));
    return NextResponse.json({ error: "Could not save MedGemma's settings" }, { status: 500 });
  }
}
