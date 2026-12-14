// app/api/patient/[id]/encounters/[encId]/restore/route.ts
// POST bring back a removed visit with the vitals and lab results removed with it (Q95): within
//      RESTORE_WINDOW_MINUTES of the removal, by whoever removed it or an admin. 403 for anyone
//      else, 409 with a plain reason after the window. A visit that isn't removed comes back
//      unchanged. Route shapes: packages/shared/src/visits/api.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import type { RestoreEncounterResponse } from "@firstline/shared/visits";
import { checkPatientAccess, UUID_REGEX } from "@/lib/clinical/access";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { restoreEncounter } from "@/lib/visits/service";
import { visitsErrorResponse } from "@/lib/visits/http";

type Params = { params: Promise<{ id: string; encId: string }> };

export async function POST(request: NextRequest, props: Params) {
  try {
    const { id: patientId, encId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;
    if (!UUID_REGEX.test(encId)) return NextResponse.json({ error: "Visit not found" }, { status: 404 });

    const result = await restoreEncounter(db, patientId, encId, {
      id: access.session.userId,
      isAdmin: access.session.isAdmin === true,
    });
    if (!result) return NextResponse.json({ error: "Visit not found" }, { status: 404 });

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json(result satisfies RestoreEncounterResponse);
  } catch (error) {
    return visitsErrorResponse(error, "encounter restore");
  }
}
