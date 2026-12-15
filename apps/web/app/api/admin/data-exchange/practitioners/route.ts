// app/api/admin/data-exchange/practitioners/route.ts
// GET: doctors and nurses named in imported records (never user accounts). Admin only, or a
// command-line key (any scope; a read-only lookup).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import type { PractitionerListResponse } from "@/lib/fhir/jobs/api";
import { withAdmin } from "@/lib/fhir/jobs/http";
import { listPractitionerViews } from "@/lib/fhir/jobs/service";

export async function GET(request: Request) {
  return withAdmin(request, async () => {
    const practitioners = await listPractitionerViews();
    return NextResponse.json({ practitioners } satisfies PractitionerListResponse);
  }, { cliScope: "any" });
}
