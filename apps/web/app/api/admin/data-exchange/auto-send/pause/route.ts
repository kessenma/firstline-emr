// app/api/admin/data-exchange/auto-send/pause/route.ts
// POST: pause automatic sending (changes are still collected). Admin only.
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

export function POST(request: Request) {
  return handlers.pause(request);
}
