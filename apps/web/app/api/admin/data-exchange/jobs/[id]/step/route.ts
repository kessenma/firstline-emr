// app/api/admin/data-exchange/jobs/[id]/step/route.ts
// POST: run one step of the job (within the time budget) when it can be stepped. A job another
// caller is stepping answers 200 with its current state and a Retry-After header. Admin only, or
// a command-line key with the job kind's scope (export, import, or openemr for pulls and sends).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { requireJobScope, withAdmin } from "@/lib/fhir/jobs/http";
import { jobKindOf, stepJobForUser } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    if (actor.cli) requireJobScope(actor, await jobKindOf(id));
    const { job, retryAfter } = await stepJobForUser(id, actor);
    const headers: Record<string, string> = {};
    if (retryAfter) headers["Retry-After"] = String(retryAfter);
    return NextResponse.json({ job } satisfies JobResponse, { headers });
  }, { cliScope: "any" });
}
