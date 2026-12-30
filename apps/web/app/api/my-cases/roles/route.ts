// app/api/my-cases/roles/route.ts
// POST mark or unmark a planner or anesthesia lead on a mission (admins; D5)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok, readJson } from "@/lib/my-cases/http";
import { setRole, validateRoleInput } from "@/lib/my-cases/settings";
import { tellLeadMarked } from "@/lib/anesthesia/leadNotice";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "roles POST", async (session) => {
    const input = validateRoleInput(await readJson(request));
    const answer = await setRole(input, session);
    // A newly marked anesthesia lead is told once (anesthesia round 2, D5). Never fails the marking.
    await tellLeadMarked(input, session);
    return ok(answer);
  });
}
