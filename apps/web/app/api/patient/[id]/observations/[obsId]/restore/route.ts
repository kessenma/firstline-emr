// app/api/patient/[id]/observations/[obsId]/restore/route.ts
// POST bring back a single vital or lab result that was removed on its own (Q108): within
//      RESTORE_WINDOW_MINUTES of the removal, by whoever removed it or an admin. 200 with the
//      reading; 403 for anyone else; 409 with a plain reason after the window, when it isn't
//      removed, or when its visit is removed; 404 when not found. Shapes: packages/shared/src/visits/api.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import type { ObservationResponse } from "@firstline/shared/visits";
import { checkPatientAccess, UUID_REGEX } from "@/lib/clinical/access";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";
import { restoreObservation } from "@/lib/visits/service";
import { visitsErrorResponse } from "@/lib/visits/http";

type Params = { params: Promise<{ id: string; obsId: string }> };

const notFound = () => NextResponse.json({ error: "Observation not found" }, { status: 404 });

export async function POST(request: NextRequest, props: Params) {
  try {
    const { id: patientId, obsId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;
    if (!UUID_REGEX.test(obsId)) return notFound();

    const observation = await restoreObservation(db, patientId, obsId, {
      id: access.session.userId,
      isAdmin: access.session.isAdmin === true,
    });
    if (!observation) return notFound();

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ observation } satisfies ObservationResponse);
  } catch (error) {
    return visitsErrorResponse(error, "observation restore");
  }
}
