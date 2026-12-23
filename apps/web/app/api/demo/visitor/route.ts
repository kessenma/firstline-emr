// app/api/demo/visitor/route.ts
//
// POST: "is this visitor known?" (docs/features/specialties-and-demo-entry, D15). Public, like
// entering. The phone sends `{ visitor }`, the random id it kept; the web sends nothing and the
// browser's fl_demo_visitor cookie is read instead.
//
//   200 { known: false }                                          no id, or one that finds no account
//   200 { known: true, label, field, specialty, adminRights, lastUsed }   the caller's own account
//   400 { error }                                                 not a request this route takes
//   429 { error }                                                 too many tries from this address
//   404                                                           not a demo server
//
// The id is the only thing that finds an account, and only the visitor holds it. The answer
// names no account. Logic and tests: lib/demo/visitorCheck.ts.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { checkVisitor } = await import("@/lib/demo/visitorCheck");
  const { demoClientAddress } = await import("@/lib/demo/session");
  const { lastCopyFacts } = await import("@/lib/demo/visitors");

  let outcome: Awaited<ReturnType<typeof checkVisitor>>;
  try {
    outcome = await checkVisitor({
      bodyText: await request.text(),
      cookieHeader: request.headers.get("cookie"),
      address: demoClientAddress(request.headers),
      lookUp: lastCopyFacts,
    });
  } catch (error) {
    console.error("[demo] could not look a visitor up:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not look the visitor up" }, { status: 500 });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status });
}
