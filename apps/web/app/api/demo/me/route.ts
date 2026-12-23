// app/api/demo/me/route.ts
//
// POST: a demo visitor gives or takes the admin rights of their own demo account. Signed in
// (cookie or Bearer token); the body is `{ adminRights: true | false }` and nothing else.
//
//   200 { ok: true, adminRights }   the signed-in visitor's own account now has them, or not
//   400 { error }                   not a request this route takes
//   401 { error }                   nobody is signed in
//   403 demo's "not allowed" body   the signed-in account is a seeded one: it stays as seeded
//   404                             not a demo server
//
// The account is the session's own. Nothing in the request names an account, so no other
// visitor's and no seeded account can be reached. Logic and tests: lib/demo/ownRights.ts.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";
import { verifySessionFromRequest } from "@/lib/dal";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { setOwnAdminRights } = await import("@/lib/demo/ownRights");
  const { setCopyAdminRights } = await import("@/lib/demo/visitors");
  const { db } = await import("@/db/connection");

  const session = await verifySessionFromRequest(request);
  let outcome: Awaited<ReturnType<typeof setOwnAdminRights>>;
  try {
    outcome = await setOwnAdminRights({
      bodyText: await request.text(),
      userId: session?.userId ?? null,
      setRights: (userId, on) => setCopyAdminRights(db, userId, on, new Date()),
    });
  } catch (error) {
    console.error("[demo] could not switch a visitor's admin rights:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Could not change the admin rights" }, { status: 500 });
  }
  if (outcome.status === 404) notFound();
  return NextResponse.json(outcome.body, { status: outcome.status });
}
