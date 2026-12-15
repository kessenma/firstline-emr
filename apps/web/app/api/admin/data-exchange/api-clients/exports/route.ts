// app/api/admin/data-exchange/api-clients/exports/route.ts
// GET ?limit=20 → ApiExportListResponse (lib/fhir/jobs/api.ts): the API clients' bulk exports,
// newest first, for their own list in the API clients panel (Kyle, 2026-12-15). Client, level,
// status, counts, start and finish only: no files, report or patient data. A read: no log row.
// Admin only, or a command-line key with `api-clients`.
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

export function GET(request: Request) {
  return handlers.exports(request, { cliScope: "api-clients" });
}
