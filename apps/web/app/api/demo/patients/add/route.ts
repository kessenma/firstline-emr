// app/api/demo/patients/add/route.ts
//
// "Add demo patients" on the demo (Kyle's DP1-DP5; docs/features/demo-mode-contract.md, section 9).
// Signed in (cookie or Bearer), a demo visitor's own account only; the account and its space are
// the session's, nothing in the request names them.
//
//   GET                             200 { kind, language, remaining, total }: what a tap would do
//   POST { language?, count? }      200 { ok: true, patientIds, medgemmaAsked, message, kind,
//                                         language, remaining, total }
//     language: "ar", "en" (a language of the pool) or "mix"; left out: the visitor's last
//     choice. count: 1 to 5, left out: 5.
//   400 { error }                  not a request this route takes
//   401 { error }                  nobody is signed in
//   403 demo's "not allowed" body  not a visitor's own account (the reviewer, seeded staff)
//   409 { error, remaining: 0 }    the visitor has drawn every case of the pool
//   404                            not a demo server
//
// Logic and tests: lib/demo/addPatients.ts.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";
import { verifySessionFromRequest } from "@/lib/dal";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { demoPatientsState, defaultAddPatientsDeps } = await import("@/lib/demo/addPatients");
  const session = await verifySessionFromRequest(request);
  let outcome: Awaited<ReturnType<typeof demoPatientsState>>;
  try {
    outcome = await demoPatientsState({ userId: session?.userId ?? null, deps: await defaultAddPatientsDeps() });
  } catch (error) {
    console.error("[demo] could not read the demo patient pool:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not read the demo patients" }, { status: 500, headers: NO_STORE });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { addDemoPatients, defaultAddPatientsDeps } = await import("@/lib/demo/addPatients");
  const session = await verifySessionFromRequest(request);
  const body = await request.json().catch(() => null);
  let outcome: Awaited<ReturnType<typeof addDemoPatients>>;
  try {
    outcome = await addDemoPatients({ userId: session?.userId ?? null, body, deps: await defaultAddPatientsDeps() });
  } catch (error) {
    console.error("[demo] could not add demo patients:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "The demo patients could not be added" }, { status: 500, headers: NO_STORE });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE });
}
