// app/api/demo/session/route.ts
//
// POST: enter the demo without an account. Public. Answers exactly what
// POST /api/auth/mobile-login answers after a password sign-in, for the
// seeded account of the role asked for (docs/features/demo-mode-contract.md,
// section 2). The phone app calls it; the web signs in through the NextAuth
// "demo" provider instead (lib/auth.ts).
//
// The body may carry `role`, one word from the list the server offers
// (DEMO_ROLES: "admin", the default, or "doctor"). Nothing else in the request
// chooses the account: no id, no e-mail, no account type. Any other role
// answers 400.
//
// On a server that isn't a demo this route answers 404, like an address that
// doesn't exist.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";
import { mobileSessionBody } from "@/lib/mobileSession";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  // Loaded only on a demo: it brings the seed data with it.
  const { demoClientAddress, enterDemo, parseDemoRole } = await import("@/lib/demo/session");

  let body: { role?: unknown } | null = null;
  try {
    const text = await request.text();
    body = text.trim() === "" ? {} : JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "The request body is not valid JSON" }, { status: 400 });
  }
  const role = parseDemoRole(body?.role);
  if (!role) {
    return NextResponse.json({ error: "That role is not offered in the demo" }, { status: 400 });
  }

  let entry: Awaited<ReturnType<typeof enterDemo>>;
  try {
    entry = await enterDemo(role, demoClientAddress(request.headers));
  } catch (error) {
    console.error("[demo] could not enter the demo:", error);
    return NextResponse.json({ error: "Could not enter the demo" }, { status: 500 });
  }
  if (!entry.ok) {
    if (entry.status === 404) notFound();
    return NextResponse.json({ error: entry.error }, { status: entry.status });
  }
  return NextResponse.json(mobileSessionBody(entry.user));
}
