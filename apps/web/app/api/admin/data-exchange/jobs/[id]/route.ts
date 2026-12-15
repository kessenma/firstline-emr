// app/api/admin/data-exchange/jobs/[id]/route.ts
// GET one job. Admin only, or a command-line key (any scope).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { getJobView } from "@/lib/fhir/jobs/service";

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async () => {
    const { id } = await props.params;
    return NextResponse.json({ job: await getJobView(id) } satisfies JobResponse);
  }, { cliScope: "any" });
}
