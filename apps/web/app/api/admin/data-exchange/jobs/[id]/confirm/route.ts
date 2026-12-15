// app/api/admin/data-exchange/jobs/[id]/confirm/route.ts
// POST ConfirmImportRequest: confirm a previewed import; it moves to applying and the client
// keeps stepping. Admin only, or a command-line key with the job kind's scope (import; openemr
// for a pull). Dismisses the command line's hand-over notice, if any (CD16).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { JobResponse } from "@/lib/fhir/jobs/api";
import { requireJobScope, withAdmin } from "@/lib/fhir/jobs/http";
import { JobApiError, confirmImport, jobKindOf } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(request, async (actor) => {
    const { id } = await props.params;
    if (actor.cli) requireJobScope(actor, await jobKindOf(id));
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
  }, { cliScope: "any" });
}
