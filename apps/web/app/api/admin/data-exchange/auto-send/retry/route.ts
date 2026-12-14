// app/api/admin/data-exchange/auto-send/retry/route.ts
// POST: send one patient's row again, or every failed and needs-attention row. Admin only.
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

export function POST(request: Request) {
  return handlers.retry(request);
}
