// app/api/admin/data-exchange/jobs/[id]/undo/route.ts
// POST: undo a finished import (removes what it created and nobody edited since). Admin only.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { undoImportJob } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    return NextResponse.json({ job: await undoImportJob(id, actor) } satisfies JobResponse);
  });
}
