// app/api/demo/setup/route.ts
//
// POST: a demo visitor switches their own demo between surgical missions and telehealth
// (org-modules D14; the banner's switch). Signed in (cookie or Bearer token); the body is
// `{ setup: "surgical" | "telehealth" }` and nothing else.
//
//   200 { ok: true, setup }        the visitor's own demo now shows that
//   400 { error }                  not a request this route takes
//   401 { error }                  nobody is signed in
//   403 demo's "not allowed" body  the signed-in account is not a visitor's own
//   404                            not a demo server
//
// The account is the session's own; nothing in the request names an account or a space.
// Logic and tests: lib/demo/ownSetup.ts, lib/demo/visitorSetup.ts.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";
import { verifySessionFromRequest } from "@/lib/dal";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { setOwnSetup } = await import("@/lib/demo/ownSetup");
  const { writeVisitorSetup } = await import("@/lib/demo/visitorSetup");

  const session = await verifySessionFromRequest(request);
  let outcome: Awaited<ReturnType<typeof setOwnSetup>>;
  try {
    outcome = await setOwnSetup({ bodyText: await request.text(), userId: session?.userId ?? null, write: writeVisitorSetup });
  } catch (error) {
    console.error("[demo] could not switch a visitor's setup:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not switch the demo" }, { status: 500 });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status });
}
