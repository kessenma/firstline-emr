// app/api/admin/data-exchange/auto-send/start/route.ts
// POST: the answer to "send the existing patients now?" after turning it on (Q112). Admin only.
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

export function POST(request: Request) {
  return handlers.start(request);
}
