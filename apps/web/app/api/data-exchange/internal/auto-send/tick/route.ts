// app/api/data-exchange/internal/auto-send/tick/route.ts
// POST → TickAnswer (lib/fhir/autosend/api.ts): one tick of automatic sending, called by the
// telegram-bots container every 15 s or after the answer's `nextInMs` (Phase 6, AD3). Auth: the
// service key as a bearer token, compared in constant time; no session. The answer and the log
// carry counts only. Errors answer 500 with a fixed word; their text is never echoed or logged.
// After the tick, the command-line keys' expiry notices are checked, at most once a day per
// process (Phase 8 → CD15); that check never changes the tick's answer.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { serviceKeyMatches } from "@/lib/fhir/autosend/serviceKey";
import { maybeCheckExpiryAfterTick } from "@/lib/cli/notices";
import { runTick } from "@/lib/fhir/autosend/tick";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { demoBlockedResponse } from "@/lib/demo/http";

export async function POST(request: Request) {
  if (!serviceKeyMatches(request.headers.get("authorization"), process.env.FIRSTLINE_SERVICE_KEY)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const answer = await runTick({ from: "ticker", serverUrl: getServerBaseUrl() });
    return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const blocked = demoBlockedResponse(err);
    if (blocked) return blocked;
    console.error(`[auto-send] tick failed: ${(err as Error)?.name ?? "Error"}`);
    return NextResponse.json({ error: "Tick failed" }, { status: 500 });
  } finally {
    await maybeCheckExpiryAfterTick();
  }
}
