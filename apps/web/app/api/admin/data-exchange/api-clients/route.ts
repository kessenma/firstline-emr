// app/api/admin/data-exchange/api-clients/route.ts
// GET: the registered FHIR API clients with usage counts. POST: register one (ApiClientRequest).
// Admin only, or a command-line key with `api-clients` (firstline api-clients; lib/fhir/api/api.ts
// → Admin; work in lib/fhir/api/admin.ts).
export const dynamic = "force-dynamic";

import { handlers } from "./_lib/handlers";

export function GET(request: Request) {
  return handlers.list(request, { cliScope: "api-clients" });
}

export function POST(request: Request) {
  return handlers.create(request, { cliScope: "api-clients" });
}
