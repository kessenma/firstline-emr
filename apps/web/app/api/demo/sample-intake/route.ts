// app/api/demo/sample-intake/route.ts
//
// POST: "Send sample Arabic intake" on the demo (Gxza Health demo, ORG24). A demo visitor's own
// account gets five made-up patients who write in Gaza Arabic, in their own space, as through
// the Telegram intake, and MedGemma is asked to read them at once. Signed in (cookie or Bearer);
// the body is ignored: the account is the session's.
//
//   200 { ok: true, patientIds, medgemmaAsked, message }
//   401 { error }                  nobody is signed in
//   403 demo's "not allowed" body  not a visitor's own account (the reviewer, seeded staff)
//   409 { error }                  sent three times already in this space
//   404                            not a demo server
//
// Logic and tests: lib/demo/sampleIntake.ts.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";
import { verifySessionFromRequest } from "@/lib/dal";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { sendSampleIntake, defaultSampleIntakeDeps } = await import("@/lib/demo/sampleIntake");
  const session = await verifySessionFromRequest(request);
  let outcome: Awaited<ReturnType<typeof sendSampleIntake>>;
  try {
    outcome = await sendSampleIntake({ userId: session?.userId ?? null, deps: await defaultSampleIntakeDeps() });
  } catch (error) {
    console.error("[demo] sample intake failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not send the sample intake" }, { status: 500 });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status });
}
