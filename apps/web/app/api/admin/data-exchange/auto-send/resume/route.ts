// app/api/admin/data-exchange/auto-send/resume/route.ts
// POST: resume after an admin's pause or a restore. Admin only.
export const dynamic = "force-dynamic";

import { handlers } from "../_lib/handlers";

export function POST(request: Request) {
  return handlers.resume(request);
}
