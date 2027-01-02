// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// app/api/anesthesia/mission-drugs/route.ts
// GET ?missionId=  what a mission's anesthesia records say was used, per drug and unit, and how
//                  many requests for unavailable medicines name each medicine.
//
// A read and nothing else: it stores nothing, sends nothing anywhere, converts no unit and adds
// nothing across units. The answer names no patient, no case and no person
// (lib/anesthesia/missionDrugsShape.ts).
//
// Who gets an answer: an admin, while the anesthesia record is on. The gate is the record's own
// (featureGate, lib/anesthesia/http.ts): not signed in is 401, the record switched off is 403 as
// on its other routes. Anyone who is not an admin is answered as if there were nothing here
// (404), whatever they sent, and so is a mission that does not exist. A demo visitor with admin
// rights reads the cases and patients of their own space only.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { isUuid } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { missions } from "@/db/schema";
import { NOT_FOUND, anesthesiaErrorResponse, badRequest, featureGate } from "@/lib/anesthesia/http";
import { askedForOnMission } from "@/lib/anesthesia/missionAskedFor";
import type { MissionDrugsResponse } from "@/lib/anesthesia/missionDrugsShape";
import { dripTotalsOnMission, usedOnMission } from "@/lib/anesthesia/missionUse";

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    // Admins only. Asked before anything the caller sent is read.
    if (gate.session.isAdmin !== true) return NOT_FOUND();
    const missionId = request.nextUrl.searchParams.get("missionId") ?? "";
    if (!isUuid(missionId)) return badRequest(["missionId must be a uuid."]);
    const [mission] = await db.select({ id: missions.id }).from(missions).where(eq(missions.id, missionId)).limit(1);
    if (!mission) return NOT_FOUND();
    const [used, dripTotals, askedFor] = await Promise.all([
      usedOnMission(missionId, gate.session),
      dripTotalsOnMission(missionId, gate.session),
      askedForOnMission(missionId, gate.session),
    ]);
    return NextResponse.json({ used, dripTotals, askedFor } satisfies MissionDrugsResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "mission-drugs GET");
  }
}
