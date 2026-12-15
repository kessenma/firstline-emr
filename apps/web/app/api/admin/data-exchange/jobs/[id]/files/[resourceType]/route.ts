// app/api/admin/data-exchange/jobs/[id]/files/[resourceType]/route.ts
// GET: 302 to a signed link (1 hour) for one NDJSON file of a finished export. Admin only, or a
// command-line key that may export.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { exportFileLink } from "@/lib/fhir/jobs/service";

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string; resourceType: string }> },
) {
  return withAdmin(request, async (actor) => {
    const { id, resourceType } = await props.params;
    const url = await exportFileLink(id, resourceType, actor);
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
  }, { cliScope: "export" });
}
