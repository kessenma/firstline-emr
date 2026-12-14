// app/api/patient/[id]/observations/route.ts
// GET  a patient's vitals and lab results (`category=`, `encounter=`, `all=1` adds removed ones)
// POST create one or many (`items: []`); client-made ids make it safe to retry. Items without
//      `encounterId` go into the patient's open visit of `localDate`, else a new in-person one;
//      an optional `utcOffsetMinutes` (minutes east of UTC) makes "the day" exact.
//      Numbers sent as text (the phone's PowerSync uploads) are accepted.
// Route shapes: packages/shared/src/visits/api.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  OBSERVATION_CATEGORIES,
  isUuid,
  validateCreateObservations,
  type CreateObservationsResponse,
  type ObservationCategory,
  type ObservationsResponse,
} from "@firstline/shared/visits";
import { checkPatientAccess } from "@/lib/clinical/access";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { createObservations, listObservations } from "@/lib/visits/service";
import { normalizeCreateObservationsBody, readUtcOffsetMinutes } from "@/lib/visits/rules";
import { readJson, visitsErrorResponse } from "@/lib/visits/http";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, props: Params) {
  try {
    const { id: patientId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;

    const sp = new URL(request.url).searchParams;
    const category = sp.get("category") || null;
    const encounter = sp.get("encounter") || null;
    if (category !== null && !(OBSERVATION_CATEGORIES as readonly string[]).includes(category)) {
      return NextResponse.json({ error: "Unknown category" }, { status: 400 });
    }
    if (encounter !== null && !isUuid(encounter)) {
      return NextResponse.json({ error: "encounter must be a uuid" }, { status: 400 });
    }

    const observations = await listObservations(db, patientId, {
      category: (category as ObservationCategory | null) ?? undefined,
      encounterId: encounter ?? undefined,
      all: sp.get("all") === "1",
    });
    return NextResponse.json({ observations } satisfies ObservationsResponse);
  } catch (error) {
    return visitsErrorResponse(error, "observations GET");
  }
}

export async function POST(request: NextRequest, props: Params) {
  try {
    const { id: patientId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;

    const body = normalizeCreateObservationsBody(await readJson(request));
    const parsed = validateCreateObservations(body);
    if (!parsed.ok) {
      return NextResponse.json({ error: "Invalid request", details: parsed.errors }, { status: 400 });
    }

    // Optional and outside the shared validator: the client's offset makes "the day" exact.
    const utcOffsetMinutes = readUtcOffsetMinutes(body);
    if (utcOffsetMinutes === null) {
      return NextResponse.json(
        { error: "Invalid request", details: ["utcOffsetMinutes must be whole minutes from -720 to 840"] },
        { status: 400 },
      );
    }

    const result = await createObservations(
      db,
      patientId,
      { ...parsed.value, utcOffsetMinutes },
      access.user,
      "clinician",
    );

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json(
      { observations: result.observations, encounters: result.encounters } satisfies CreateObservationsResponse,
      { status: 201 },
    );
  } catch (error) {
    return visitsErrorResponse(error, "observations POST");
  }
}
