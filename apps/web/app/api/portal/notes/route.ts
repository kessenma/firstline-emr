// apps/web/app/api/portal/notes/route.ts
//
// GET: the notes the care team shared with the signed-in patient (patient portal Phase 14):
// {notes: [{id, kind, author, writtenAt, sharedAt}]}, newest first, that patient's only
// (lib/portal/noteShares.ts). Empty while the organization has sharing switched off. 401
// {code: "signed_out", reason?} without a live session.

import { NextResponse, type NextRequest } from "next/server";
import { errorSummary } from "@/lib/errorSummary";
import { listPortalNotes } from "@/lib/portal/noteShares";
import type { PortalNotesAnswer } from "@/lib/portal/noteSharingRules";
import { requirePortalSession } from "@/lib/portal/session/read";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    return NextResponse.json<PortalNotesAnswer>(
      { notes: await listPortalNotes(auth.session.patientId) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[portal notes] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the notes" }, { status: 500 });
  }
}
