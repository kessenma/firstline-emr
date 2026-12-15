// app/api/admin/data-exchange/api-clients/[id]/revoke/route.ts
// POST: revoke a client at once (tokens deleted, its exports cancelled and their files deleted).
// Admin only, or a command-line key with `api-clients` (firstline api-clients revoke). A revoked
// client can't be turned back on.
export const dynamic = "force-dynamic";

import { handlers } from "../../_lib/handlers";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  return handlers.revoke(request, id, { cliScope: "api-clients" });
}
