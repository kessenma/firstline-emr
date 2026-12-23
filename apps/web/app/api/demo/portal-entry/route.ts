// app/api/demo/portal-entry/route.ts
//
// The demo's "Open this patient's portal" (docs/features/patient-portal/phases/10-demo.md).
// Demo servers only: everywhere else both methods answer 404, before anything else is read.
//
//   POST {patientId}   200 {ok: true, url} + the portal cookie for that patient (device "Demo")
//   GET ?patientId=    200 {notice}: the patient's newest Telegram notice, as the demo recorded it
//   400 {error}        not a request this route takes
//   401 {error}        nobody is signed in
//   403                a POST from another site
//   404                not a demo server; a chart the caller can't open; a patient off the portal
//
// Logic and tests: lib/demo/portalEntry.ts.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { refuseForeignOrigin } = await import("@/lib/portal/session/requestChecks");
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  const { enterPatientPortal } = await import("@/lib/demo/portalEntry");
  const { setSessionCookie } = await import("@/lib/portal/session/cookie");
  const { errorSummary } = await import("@/lib/errorSummary");

  let outcome: Awaited<ReturnType<typeof enterPatientPortal>>;
  try {
    outcome = await enterPatientPortal(await request.text(), {}, request);
  } catch (error) {
    console.error("[demo] could not open a patient's portal:", errorSummary(error));
    return NextResponse.json({ error: "Could not open the portal" }, { status: 500, headers: NO_STORE });
  }
  if (outcome.status === 404) notFound();
  const response = NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE });
  if (outcome.status === 200) setSessionCookie(response, outcome.cookie.token, outcome.cookie.maxAgeSeconds);
  return response;
}

export async function GET(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { patientNoticeOnDemo } = await import("@/lib/demo/portalEntry");
  const { errorSummary } = await import("@/lib/errorSummary");

  let outcome: Awaited<ReturnType<typeof patientNoticeOnDemo>>;
  try {
    outcome = await patientNoticeOnDemo(request.nextUrl.searchParams.get("patientId"), {}, request);
  } catch (error) {
    console.error("[demo] could not read a patient's notice:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the notice" }, { status: 500, headers: NO_STORE });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE });
}
