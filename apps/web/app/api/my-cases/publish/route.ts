// app/api/my-cases/publish/route.ts
// POST publish one day or a range: apply each day's draft after the conflict check, tell each
//      affected person once (D4, D17)

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { validatePublishInput } from "@firstline/shared/my-cases";
import { withMyCasesSession, invalid, ok, readJson } from "@/lib/my-cases/http";
import { publish } from "@/lib/my-cases/drafts";

export async function POST(request: NextRequest) {
  return withMyCasesSession(request, "publish", async (session) => {
    const v = validatePublishInput(await readJson(request));
    if (!v.ok) throw invalid(v.details);
    return ok(await publish(v.value, session));
  });
}
