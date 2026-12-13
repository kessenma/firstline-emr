// app/api/admin/data-exchange/jobs/[id]/cancel/route.ts
// POST: cancel a job that hasn't started writing. Admin only.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { cancelJob } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    return NextResponse.json({ job: await cancelJob(id, actor) } satisfies JobResponse);
  });
}
