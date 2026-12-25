// app/api/admin/data-exchange/auto-send/tick/route.ts
// POST: one tick from an open admin page while the telegram-bots container is silent (AD3). Admin only.
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

export function POST(request: Request) {
  return handlers.tick(request);
}
