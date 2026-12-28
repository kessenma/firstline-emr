// app/api/my-cases/settings/route.ts
// GET  a mission's case-list settings, markers and local staff (any approved account)
// PUT  change the settings (admins)
// Shapes and rules: packages/shared/src/my-cases/api.ts, docs/features/my-cases/contract.md

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { missionIdOf, validateSettingsInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { getSettings, putSettings } from "@/lib/my-cases/settings";
import { readMissionId } from "@/lib/my-cases/query";

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "settings GET", async (session) => {
    const missionId = readMissionId(request.nextUrl.searchParams.get("missionId"));
    return ok(await getSettings(missionId, session));
  });
}

export async function PUT(request: NextRequest) {
  return withMyCasesSession(request, "settings PUT", async (session) => {
    const v = validateSettingsInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await putSettings({ ...v.value, missionId: missionIdOf(v.value.missionId) }, session));
  });
}
