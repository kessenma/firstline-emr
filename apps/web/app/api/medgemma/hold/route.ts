// Docs: https://docs.firstline.care/admin/medgemma/
// app/api/medgemma/hold/route.ts
//
// The update's hold on MedGemma suggestions (docs/features/medgemma/README.md, Builds and the
// model). A deploy calls it with "Authorization: Bearer <MEDGEMMA_HOLD_TOKEN>" before it builds,
// so no batch runs during the build:
//
//   POST   { minutes?, reason? }  start (or move) the hold, 30 minutes at most
//   DELETE                        end it
//   GET                           held or not, and whether the model is idle (asleep)
//
// Without MEDGEMMA_HOLD_TOKEN every method answers 404. Wrong tokens are limited per address.
// No patient data goes in or out. Answers and rules: lib/medgemma/holdRoute.ts.
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { holdTokenConfigured } from "@/lib/medgemma/hold";
import { answerHold, type HoldCall } from "@/lib/medgemma/holdRoute";
import { clientKey } from "@/lib/setup/setupCode";

async function handle(request: NextRequest, method: HoldCall["method"]) {
  if (!holdTokenConfigured()) notFound();
  let body: unknown = null;
  if (method === "POST") {
    const text = await request.text();
    if (text.trim() !== "") {
      try {
        body = JSON.parse(text);
      } catch {
        return NextResponse.json({ error: "Send JSON" }, { status: 400 });
      }
    }
  }
  const { endHold, holdStatus, startHold } = await import("@/lib/medgemma/holdStore");
  try {
    const answer = await answerHold(
      { method, authorization: request.headers.get("authorization"), client: clientKey(request), body },
      {
        configured: process.env.MEDGEMMA_HOLD_TOKEN,
        now: () => new Date(),
        start: (req) => startHold(req),
        end: () => endHold("the deploy ended it"),
        status: () => holdStatus(),
      },
    );
    if (answer.status === 404) notFound();
    return NextResponse.json(answer.body, { status: answer.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[medgemma] hold failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Hold failed" }, { status: 500 });
  }
}

export const GET = (request: NextRequest) => handle(request, "GET");
export const POST = (request: NextRequest) => handle(request, "POST");
export const DELETE = (request: NextRequest) => handle(request, "DELETE");
