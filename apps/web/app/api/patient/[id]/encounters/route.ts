// app/api/patient/[id]/encounters/route.ts
// GET  a patient's visits, newest first, with observation counts and note ids (`all=1` adds
//      removed ones)
// POST create a visit; a client-made `id` makes it safe to retry
// Route shapes: packages/shared/src/visits/api.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  validateCreateEncounter,
  type EncounterResponse,
  type EncountersResponse,
} from "@firstline/shared/visits";
import { checkPatientAccess } from "@/lib/clinical/access";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { createEncounter, listEncounters } from "@/lib/visits/service";
import { readJson, visitsErrorResponse } from "@/lib/visits/http";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, props: Params) {
  try {
    const { id: patientId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;

    const all = new URL(request.url).searchParams.get("all") === "1";
    const encounters = await listEncounters(db, patientId, { all });
    return NextResponse.json({ encounters } satisfies EncountersResponse);
  } catch (error) {
    return visitsErrorResponse(error, "encounters GET");
  }
}

export async function POST(request: NextRequest, props: Params) {
  try {
    const { id: patientId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;

    const parsed = validateCreateEncounter(await readJson(request));
    if (!parsed.ok) {
      return NextResponse.json({ error: "Invalid request", details: parsed.errors }, { status: 400 });
    }

    const encounter = await createEncounter(db, patientId, parsed.value, access.user, "clinician");

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ encounter } satisfies EncounterResponse, { status: 201 });
  } catch (error) {
    return visitsErrorResponse(error, "encounters POST");
  }
}
