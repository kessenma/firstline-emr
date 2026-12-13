// app/api/admin/data-exchange/connection/pull/route.ts
// POST (optional JSON { full?, missionId? }) → a `pull` job (201 { job }), stepped with the Phase 2
// job routes (/jobs/{id}/step, /confirm, /undo) like a file import. Admin only; createPullJob
// logs the start (D19), the guard logs a refusal.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { loadConnection } from "@/lib/fhir/remote/connection";
import { startPull, type PullOptions } from "../_lib/pull";
import { guard } from "../_lib/service";

export async function POST(request: Request) {
  return guard(request, "pull", async (actor) => {
    let body: { full?: unknown; missionId?: unknown } = {};
    const text = await request.text();
    if (text.trim()) {
      try {
        const parsed = JSON.parse(text) as unknown;
        body = parsed && typeof parsed === "object" ? (parsed as typeof body) : {};
      } catch {
        throw new JobApiError(400, "Send JSON { full?, missionId? } or nothing");
      }
    }
    if (body.full !== undefined && typeof body.full !== "boolean") throw new JobApiError(400, "full must be true or false");
    if (!(await loadConnection())) throw new JobApiError(409, "Connect an OpenEMR server first");
    const opts: PullOptions = { full: body.full as boolean | undefined, missionId: body.missionId };
    const job = await startPull(actor, opts);
    return NextResponse.json({ job } satisfies JobResponse, { status: 201 });
  });
}
