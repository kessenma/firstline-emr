// app/api/admin/data-exchange/lookup/route.ts
// GET ?patient=<id or record no.>&mission=<id or exact name> (both repeatable) → LookupResponse
// (@firstline/shared/cli). Turns what an admin types on the command line into ids (Phase 8).
// Admins, or a command-line key with any scope. A read: no data_exchange_log row; answers ids
// and mission names only.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { lookup } from "@/lib/fhir/jobs/lookup";

export async function GET(request: Request) {
  return withAdmin(
    request,
    async () => {
      const params = new URL(request.url).searchParams;
      const answer = await lookup({ patients: params.getAll("patient"), missions: params.getAll("mission") });
      return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
    },
    { cliScope: "any" },
  );
}
