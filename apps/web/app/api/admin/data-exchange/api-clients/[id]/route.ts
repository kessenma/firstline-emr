// app/api/admin/data-exchange/api-clients/[id]/route.ts
// PUT: change a client's name, contact, record types, patients, bulk export or key. Admin only, or a
// command-line key with `api-clients` (firstline api-clients edit).
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

type Params = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  return handlers.update(request, id, { cliScope: "api-clients" });
}
