// app/api/admin/data-exchange/auto-send/patients/route.ts
// GET ?state=&cursor=: one page of a queue list (names and record numbers only). A read: no
// exchange log row. Admin only.
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

export function GET(request: Request) {
  return handlers.list(request);
}
