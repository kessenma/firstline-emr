// app/api/demo/reset/route.ts
//
// POST: put the demo back to its seed, or make an empty database a demo
// (docs/features/demo-mode-contract.md, section 5). Called by the server's
// nightly scheduled task with "Authorization: Bearer <FIRSTLINE_SERVICE_KEY>".
// Clients never call it.
//
//   200 { ok: true, reset: true }                    reset, or first seed (a reset also says
//                                                    visitorsKept: visitors' own accounts kept)
//   200 { ok: true, reset: false, reason: "locked" } another reset is running
//   200 { ok: true, reset: false, reason: "clean" }  nothing to undo: nothing written
//   401                                              wrong or missing key
//   404                                              DEMO_MODE is not on
//   409 { ok: false, error }                         data present and no marker
//
// Without DEMO_MODE the route answers 404 before it looks at anything.

export const dynamic = "force-dynamic";
// A reset hashes a password per seeded account inside its transaction.
export const maxDuration = 60;

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { demoEnvOn } from "@/lib/demo/config";
import { serviceKeyMatches } from "@/lib/demo/serviceKey";

export async function POST(request: NextRequest) {
  if (!demoEnvOn()) notFound();
  if (!serviceKeyMatches(request.headers.get("authorization"))) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Loaded only when the switch is on: it brings the seed data with it.
  const { resetDemo } = await import("@/lib/demo/reset");
  try {
    const result = await resetDemo();
    switch (result.outcome) {
      case "reset":
        console.log(
          result.bootstrapped
            ? "[demo] empty database seeded; this server is now a demo"
            : "[demo] data reset to the seed",
        );
        return NextResponse.json({
          ok: true,
          reset: true,
          ...(result.visitorsKept !== undefined ? { visitorsKept: result.visitorsKept } : {}),
        });
      case "locked":
        return NextResponse.json({ ok: true, reset: false, reason: "locked" });
      case "clean":
        // Nothing to undo since the last reset: nothing was written.
        return NextResponse.json({ ok: true, reset: false, reason: "clean" });
      case "refused":
        console.warn(`[demo] ${result.message}`);
        return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
      default:
        return NextResponse.json({ ok: true, reset: false });
    }
  } catch (error) {
    // The transaction rolled back: the data is as it was.
    console.error("[demo] reset failed, nothing was changed:", error);
    return NextResponse.json(
      { ok: false, error: "The reset failed and nothing was changed" },
      { status: 500 },
    );
  }
}
