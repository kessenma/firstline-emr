// app/api/admin/data-exchange/connection/pull/route.ts
// POST → a `pull` job (201 { job }), stepped with the Phase 2 job routes (/jobs/{id}/step,
// /confirm, /undo) like a file import. Admin only; logged (D19).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { loadConnection } from "@/lib/fhir/remote/connection";
import { startPull } from "../_lib/pull";
import { guard, logConnection } from "../_lib/service";

export async function POST(request: Request) {
  return guard(request, "pull", async (actor) => {
    const row = await loadConnection();
    if (!row) throw new JobApiError(409, "Connect an OpenEMR server first");
    if (!row.pullClientId || !row.pullPrivateKeyEnc) throw new JobApiError(409, "Pulling isn't set up for this connection; connect again");
    const job = await startPull(actor);
    await logConnection(actor, { action: "pull", outcome: "started", connectionId: row.id, jobId: job.id });
    return NextResponse.json({ job } satisfies JobResponse, { status: 201 });
  });
}
