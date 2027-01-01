// app/api/anesthesia/mission-settings/route.ts
// A mission's Anesthesia settings (docs/features/anesthesia/round-2/contract.md).
//
// GET ?missionId=  the settings in force (the stored row's, or the defaults) and whether the
//                  caller may change them. `missionId` left out or `org`: the organization's own.
//                  For the mission's current members and admins; anyone else gets the answer of
//                  a mission that does not exist. With the Beta feature off: the defaults.
// PUT              change them: `missionId` (or `org`) and any of the five settings. An admin,
//                  or that mission's anesthesia lead (the named marker, a current member, a
//                  mission that is not completed), with the Beta feature on.
//
// Nothing here is a dose, a rate or a limit: any other field in the body is refused.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import {
  camelKeys,
  isUuid,
  validateMissionAnesthesiaSettings,
  type MissionAnesthesiaSettingsResponse,
} from "@firstline/shared/anesthesia";
import { missionIdOf } from "@firstline/shared/my-cases";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import {
  NOT_FOUND,
  anesthesiaErrorResponse,
  badRequest,
  featureGate,
  readGate,
  readJson,
  refuse,
} from "@/lib/anesthesia/http";
import {
  SETTINGS_REFUSED_MESSAGE,
  readMissionSettings,
  saveMissionSettings,
  settingsWhileOff,
} from "@/lib/anesthesia/missionSettings";

/** The mission a request names: null for the organization's own, undefined for an id that is none. */
function missionOf(value: unknown): string | null | undefined {
  const id = missionIdOf(value);
  if (id === null) return null;
  return isUuid(id) ? id.toLowerCase() : undefined;
}

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    const missionId = missionOf(request.nextUrl.searchParams.get("missionId"));
    if (missionId === undefined) return NOT_FOUND();
    const found = await readMissionSettings(missionId, gate.session);
    if (!found) return NOT_FOUND();
    const on = await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE);
    return NextResponse.json((on ? found : settingsWhileOff()) satisfies MissionAnesthesiaSettingsResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "mission-settings GET");
  }
}

export async function PUT(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const body = await readJson(request);
    const parsed = validateMissionAnesthesiaSettings(body);
    if (!parsed.ok) return badRequest(parsed.errors);
    const missionId = missionOf(camelKeys(body)?.missionId);
    if (missionId === undefined) return NOT_FOUND();
    const saved = await saveMissionSettings(missionId, parsed.value, gate.session, gate.actor.name ?? "Someone");
    if (!saved.ok) return saved.why === "not_found" ? NOT_FOUND() : refuse("not_allowed", SETTINGS_REFUSED_MESSAGE);
    return NextResponse.json(saved.response satisfies MissionAnesthesiaSettingsResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "mission-settings PUT");
  }
}
