// app/api/admin/data-exchange/jobs/[id]/step/route.ts
// POST: run one step of the job (within the time budget) when it can be stepped. A job another
// caller is stepping answers 200 with its current state and a Retry-After header. Admin only.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { stepJobForUser } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    const { job, retryAfter } = await stepJobForUser(id, actor);
    const headers: Record<string, string> = {};
    if (retryAfter) headers["Retry-After"] = String(retryAfter);
    return NextResponse.json({ job } satisfies JobResponse, { headers });
  });
}
