// app/api/admin/data-exchange/jobs/[id]/confirm/route.ts
// POST ConfirmImportRequest: confirm a previewed import; it moves to applying and the client
// keeps stepping. Admin only.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { JobApiError, confirmImport } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    const text = await request.text();
    let body: unknown = null;
    if (text.trim()) {
      try {
        body = JSON.parse(text);
      } catch {
        throw new JobApiError(400, "Invalid JSON");
      }
    }
    return NextResponse.json({ job: await confirmImport(id, actor, body) } satisfies JobResponse);
  });
}
