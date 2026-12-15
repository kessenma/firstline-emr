// app/api/admin/data-exchange/jobs/[id]/hand-over/route.ts
// POST → HandOverResponse (@firstline/shared/cli; Phase 8 → CD16): an import or pull waiting on
// possible duplicates is handed to the admins with one notice (claimed with
// fhir_jobs.admin_notice_at; repeating it is harmless). Called by an unattended command-line run
// (a key with the job kind's scope: import; openemr for a pull) or by a web admin's "Leave for
// another admin" (Kyle, 2026-12-15), who doesn't get the notice. 409 unless the job is awaiting
// confirmation.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { HandOverResponse } from "@firstline/shared/cli";
import type { JobView } from "@/lib/fhir/jobs/api";
import { requireJobScope, withAdmin } from "@/lib/fhir/jobs/http";
import { handOverToAdmins, jobKindOf } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(
    request,
    async (actor) => {
      const { id } = await props.params;
      if (actor.cli) requireJobScope(actor, await jobKindOf(id));
      const answer = await handOverToAdmins(id, actor);
      return NextResponse.json(answer satisfies HandOverResponse<JobView>);
    },
    { cliScope: "any" },
  );
}
