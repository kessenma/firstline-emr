// app/api/admin/data-exchange/auto-send/route.ts
// GET: the automatic sending card's status. PUT: on, off or the scope (AutoSendSettingsRequest);
// turning on or widening needs the server's address typed back. Admin only, or a command-line key
// with `openemr` (firstline openemr auto-send; lib/fhir/autosend/api.ts).
export const dynamic = "force-dynamic";

import { handlers } from "./_lib/handlers";

export function GET(request: Request) {
  return handlers.status(request, { cliScope: "openemr" });
}

export function PUT(request: Request) {
  return handlers.update(request, { cliScope: "openemr" });
}
