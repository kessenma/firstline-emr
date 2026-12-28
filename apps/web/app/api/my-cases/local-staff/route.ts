// app/api/my-cases/local-staff/route.ts
// POST add a name to a mission's local staff list, or change one (admins, planners; D13)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok, readJson } from "@/lib/my-cases/http";
import { saveLocalStaff, validateLocalStaffInput } from "@/lib/my-cases/settings";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "local-staff POST", async (session) => {
    return ok(await saveLocalStaff(validateLocalStaffInput(await readJson(request)), session));
  });
}
