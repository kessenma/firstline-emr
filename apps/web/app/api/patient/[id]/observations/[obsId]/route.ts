// app/api/patient/[id]/observations/[obsId]/route.ts
// PATCH  edit a vital or lab result (numbers sent as text are accepted)
// DELETE remove it: status entered_in_error, never a hard delete

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { validateUpdateObservation, type ObservationResponse } from "@firstline/shared/visits";
import { checkPatientAccess, UUID_REGEX } from "@/lib/clinical/access";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { updateObservation } from "@/lib/visits/service";
import { normalizeObservationFields } from "@/lib/visits/rules";
import { readJson, visitsErrorResponse } from "@/lib/visits/http";

type Params = { params: Promise<{ id: string; obsId: string }> };

const notFound = () => NextResponse.json({ error: "Observation not found" }, { status: 404 });

export async function PATCH(request: NextRequest, props: Params) {
  try {
    const { id: patientId, obsId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;
    if (!UUID_REGEX.test(obsId)) return notFound();

    const parsed = validateUpdateObservation(normalizeObservationFields(await readJson(request)));
    if (!parsed.ok) {
      return NextResponse.json({ error: "Invalid request", details: parsed.errors }, { status: 400 });
    }

    const observation = await updateObservation(db, patientId, obsId, parsed.value, access.user);
    if (!observation) return notFound();

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ observation } satisfies ObservationResponse);
  } catch (error) {
    return visitsErrorResponse(error, "observation PATCH");
  }
}

export async function DELETE(request: NextRequest, props: Params) {
  try {
    const { id: patientId, obsId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;
    if (!UUID_REGEX.test(obsId)) return notFound();

    const observation = await updateObservation(
      db,
      patientId,
      obsId,
      { status: "entered_in_error" },
      access.user,
    );
    if (!observation) return notFound();

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ observation } satisfies ObservationResponse);
  } catch (error) {
    return visitsErrorResponse(error, "observation DELETE");
  }
}
