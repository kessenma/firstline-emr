// app/api/my-cases/roles/route.ts
// POST mark or unmark a planner or anesthesia lead on a mission (admins; D5)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok, readJson } from "@/lib/my-cases/http";
import { setRole, validateRoleInput } from "@/lib/my-cases/settings";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "roles POST", async (session) => {
    return ok(await setRole(validateRoleInput(await readJson(request)), session));
  });
}
