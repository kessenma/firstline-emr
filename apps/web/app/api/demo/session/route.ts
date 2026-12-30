// app/api/demo/session/route.ts
//
// POST: enter the demo without an account. Public. Answers exactly what
// POST /api/auth/mobile-login answers after a password sign-in, for the
// seeded account of the role asked for (docs/features/demo-mode-contract.md,
// section 2). The phone app calls it; the web signs in through the NextAuth
// "demo" provider instead (lib/auth.ts).
//
// The body may carry `role`, one word from the list the server offers
// (DEMO_ROLES: "admin", the default, or "doctor"), and `visitor`, the random
// id the phone keeps. The role picks which seeded account a visitor's copy is
// made from; the id finds that visitor's own copy again, never anyone else's
// account and never a seeded one. No user id, e-mail or account type is read.
// Any other role answers 400. The answer adds `visitor`: the id to keep (the
// one sent, or a new one).
//
// The entry's choices go in the same body (lib/demo/entryChoice.ts): `role` as
// a kind of account the server offers, `adminRights` true or false, and for a
// kind with specialties one `specialty` from its list; or `resume: true` with
// `visitor`, to enter the account that id used last (410 when it has none).
// A field that is not one of these five, a value outside the server's lists or
// a body over the size limit answers 400 and nobody is signed in.
//
// The body may also carry `dataShape`, the app's data shape number
// (lib/dataShape.ts). Lower than the server's: 426 with the code APP_TOO_OLD.
//
// On a server that isn't a demo this route answers 404, like an address that
// doesn't exist.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";
import { phoneSessionNotStarted, startPhoneSession } from "@/lib/mobileSession";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  // Loaded only on a demo: it brings the seed data with it.
  const { enterDemoFromBody } = await import("@/lib/demo/session");

  let entry: Awaited<ReturnType<typeof enterDemoFromBody>>;
  try {
    entry = await enterDemoFromBody(await request.text(), request.headers);
  } catch (error) {
    console.error("[demo] could not enter the demo:", error);
    return NextResponse.json({ error: "Could not enter the demo" }, { status: 500 });
  }
  if (!entry.ok) {
    if (entry.status === 404) notFound();
    return NextResponse.json(
      { error: entry.error, ...(entry.code ? { code: entry.code } : {}) },
      { status: entry.status },
    );
  }
  const signedIn = await startPhoneSession(entry.user, request);
  if (!signedIn) return phoneSessionNotStarted();
  return NextResponse.json({ ...signedIn, visitor: entry.visitor });
}
