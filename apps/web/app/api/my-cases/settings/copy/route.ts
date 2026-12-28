// app/api/my-cases/settings/copy/route.ts
// GET  what copying one mission's case settings to another would change (admins)
// POST copy them: settings, the local staff list when asked, the patient portal's mission
//      settings; never planners or anesthesia leads (D11)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { isUuid } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { copyApply, copyPreview } from "@/lib/my-cases/settings";

function ids(from: unknown, to: unknown) {
  const details: string[] = [];
  if (!isUuid(from)) details.push("fromMissionId must be a mission id");
  if (!isUuid(to)) details.push("toMissionId must be a mission id");
  if (details.length) throw invalid(details);
  return { fromMissionId: from as string, toMissionId: to as string };
}

export async function GET(request: NextRequest) {
  return withMyCasesSession(request, "settings copy GET", async (session) => {
    const q = request.nextUrl.searchParams;
    const { fromMissionId, toMissionId } = ids(q.get("fromMissionId"), q.get("toMissionId"));
    return ok(await copyPreview(fromMissionId, toMissionId, session));
  });
}

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "settings copy POST", async (session) => {
    const body = ((await readJson(request)) ?? {}) as Record<string, unknown>;
    const pair = ids(body.fromMissionId, body.toMissionId);
    if (typeof body.includeLocalStaff !== "boolean") throw invalid(["includeLocalStaff must be true or false"]);
    return ok(await copyApply({ ...pair, includeLocalStaff: body.includeLocalStaff }, session));
  });
}
