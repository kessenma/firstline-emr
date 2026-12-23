// apps/web/app/api/portal/notes/[id]/route.ts
//
// GET: one note the care team shared with the signed-in patient, as it was shared (patient
// portal Phase 14): {id, kind, author, writtenAt, sharedAt, sections}. A note of another patient,
// an unshared, draft or deleted note, junk, or any note while sharing is switched off: the same
// 404 {code: "not_found"}. 401 without a live session.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { getPortalNote } from "@/lib/portal/noteShares";
import { requirePortalSession } from "@/lib/portal/session/read";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const { id } = await context.params;
    const note = await getPortalNote(auth.session.patientId, id);
    if (!note) {
      return NextResponse.json<PortalErrorBody>(
        { code: "not_found" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(note, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal note] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the note" }, { status: 500 });
  }
}
