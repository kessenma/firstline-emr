// app/api/patient/[id]/encounters/[encId]/route.ts
// PATCH edit a visit's fields or status. `entered_in_error` removes it together with its vitals
//       and lab results; a removed visit can't be edited (409).

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { validateUpdateEncounter, type EncounterResponse } from "@firstline/shared/visits";
import { checkPatientAccess, UUID_REGEX } from "@/lib/clinical/access";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { updateEncounter } from "@/lib/visits/service";
import { readJson, visitsErrorResponse } from "@/lib/visits/http";

type Params = { params: Promise<{ id: string; encId: string }> };

const notFound = () => NextResponse.json({ error: "Visit not found" }, { status: 404 });

export async function PATCH(request: NextRequest, props: Params) {
  try {
    const { id: patientId, encId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;
    if (!UUID_REGEX.test(encId)) return notFound();

    const parsed = validateUpdateEncounter(await readJson(request));
    if (!parsed.ok) {
      return NextResponse.json({ error: "Invalid request", details: parsed.errors }, { status: 400 });
    }

    const encounter = await updateEncounter(db, patientId, encId, parsed.value, access.user);
    if (!encounter) return notFound();

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ encounter } satisfies EncounterResponse);
  } catch (error) {
    return visitsErrorResponse(error, "encounter PATCH");
  }
}
