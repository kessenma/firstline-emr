// app/api/admin/data-exchange/jobs/[id]/cancel/route.ts
// POST: cancel a job that hasn't started writing. Admin only, or a command-line key with the job
// kind's scope. Dismisses the command line's hand-over notice, if any (CD16).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { requireJobScope, withAdmin } from "@/lib/fhir/jobs/http";
import { cancelJob, jobKindOf } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    if (actor.cli) requireJobScope(actor, await jobKindOf(id));
    return NextResponse.json({ job: await cancelJob(id, actor) } satisfies JobResponse);
  }, { cliScope: "any" });
}
