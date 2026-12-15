// app/api/admin/data-exchange/jobs/[id]/hand-over/route.ts
// POST → HandOverResponse (@firstline/shared/cli; Phase 8 → CD16): an unattended import or pull
// waiting on possible duplicates is handed to the admins with one notice (claimed with
// fhir_jobs.admin_notice_at; repeating it is harmless). A command-line key with the job kind's
// scope (import; openemr for a pull) only; 409 unless the job is awaiting confirmation.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { HandOverResponse } from "@firstline/shared/cli";
import type { JobView } from "@/lib/fhir/jobs/api";
import { requireJobScope, withAdmin } from "@/lib/fhir/jobs/http";
import { handOverForCli, jobKindOf } from "@/lib/fhir/jobs/service";

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  return withAdmin(
    request,
    async (actor) => {
      const { id } = await props.params;
      if (actor.cli) requireJobScope(actor, await jobKindOf(id));
      const answer = await handOverForCli(id, actor);
      return NextResponse.json(answer satisfies HandOverResponse<JobView>);
    },
    { cliScope: "any" },
  );
}
