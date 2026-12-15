// app/api/demo/intake/route.ts
//
// POST: "Open the patient form" on a demo's patient dashboard. Makes a fresh,
// not-yet-registered patient under a made-up chat id and answers where its
// form is (docs/features/demo-telegram-plan.md, Phase 2B;
// docs/features/demo-mode-contract.md, section 9). The form page and its own
// route are the product's.
//
//   200 { success: true, formPath, formUrl, patientId }
//   401 { error }   no signed-in session
//   404             not a demo server: like an address that doesn't exist
//   429 { error }   too many forms started from this address
//
// The proxy does not count the demo's own routes as a change
// (lib/demo/resetPlan.ts), so this one says so itself: the next reset then
// has something to undo.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import type { DemoIntakeStart } from "@firstline/shared/demo";
import { verifySessionFromRequest } from "@/lib/dal";
import { noteDemoWrite } from "@/lib/demo/activity";
import { isDemo } from "@/lib/demo/config";
import { getServerBaseUrl } from "@/lib/org/serverUrl";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Loaded only on a demo, like the rest of the demo's own code.
  const { demoClientAddress } = await import("@/lib/demo/session");
  const { startDemoIntake } = await import("@/lib/demo/intake");

  let started: Awaited<ReturnType<typeof startDemoIntake>>;
  try {
    started = await startDemoIntake(demoClientAddress(request.headers));
  } catch (error) {
    console.error(
      "[demo] could not open a patient form:",
      error instanceof Error ? error.message : String(error),
    );
    return NextResponse.json({ error: "The patient form could not be opened" }, { status: 500 });
  }
  if (!started.ok) {
    if (started.status === 404) notFound();
    return NextResponse.json({ error: started.error }, { status: started.status });
  }

  noteDemoWrite();
  const body: DemoIntakeStart = {
    success: true,
    formPath: started.formPath,
    formUrl: `${getServerBaseUrl()}${started.formPath}`,
    patientId: started.patientId,
  };
  return NextResponse.json(body);
}
