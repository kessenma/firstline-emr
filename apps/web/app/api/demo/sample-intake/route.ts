// app/api/demo/sample-intake/route.ts
//
// POST: the old "Send sample Arabic intake" on the demo (the telehealth demo, ORG24), kept for phone
// builds released with that strip. Today's clients use "Add demo patients"
// (/api/demo/patients/add); this route does the same with Arabic and 5 patients, and answers in
// the old shape. Signed in (cookie or Bearer); the body is ignored: the account is the session's.
//
//   200 { ok: true, patientIds, medgemmaAsked, message }
//   401 { error }                  nobody is signed in
//   403 demo's "not allowed" body  not a visitor's own account (the reviewer, seeded staff)
//   409 { error }                  the visitor has drawn every case of the pool
//   404                            not a demo server
//
// Logic and tests: lib/demo/addPatients.ts (sendSampleIntake).

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";
import { verifySessionFromRequest } from "@/lib/dal";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { sendSampleIntake, defaultAddPatientsDeps } = await import("@/lib/demo/addPatients");
  const session = await verifySessionFromRequest(request);
  let outcome: Awaited<ReturnType<typeof sendSampleIntake>>;
  try {
    outcome = await sendSampleIntake({ userId: session?.userId ?? null, deps: await defaultAddPatientsDeps() });
  } catch (error) {
    console.error("[demo] sample intake failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not send the sample intake" }, { status: 500 });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status });
}
