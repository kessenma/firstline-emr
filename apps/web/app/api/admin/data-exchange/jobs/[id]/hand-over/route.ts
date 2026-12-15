// app/api/admin/data-exchange/jobs/[id]/hand-over/route.ts
// POST → HandOverResponse (@firstline/shared/cli; Phase 8 → CD16): an unattended import or pull
// waiting on possible duplicates is handed to the admins with one notice. Admins, or a CLI key
// with the job kind's scope (P8-A checks the kind). P8-0 stub: signs in as any data-exchange
// route does, then answers 501 until P8-A builds it.
export const dynamic = "force-dynamic";

import { errorResponse, withAdmin } from "@/lib/fhir/jobs/http";
import { NOT_YET_MESSAGE } from "@/app/api/cli/_lib/notYet";

export async function POST(request: Request) {
  return withAdmin(request, async () => errorResponse(501, NOT_YET_MESSAGE), { cliScope: "any" });
}
