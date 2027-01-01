// apps/web/lib/org/http.ts
import { NextResponse } from "next/server";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";

/** The answer to a request with no session, or one that has ended (expired, signed out). */
export const SIGNED_OUT_MESSAGE = "Your session has ended. Sign in again.";
/** The answer to a signed-in person who isn't an admin. */
export const ADMINS_ONLY_MESSAGE = "Only an admin can do this.";

/**
 * The one admin check for API routes (plan D6): the admin session, or a response to return
 * as-is. 401 when there is no session or it has ended, so the web asks the person to sign in
 * again and the phone asks the server about its session; 403 when someone is signed in but
 * isn't an admin. Both bodies carry `error` and `message`, which the two clients read.
 * `app/api/admin/adminChecks.test.ts` holds every admin route to it.
 */
export async function requireAdmin(request: Request): Promise<UserSession | NextResponse> {
  const session = await verifySessionFromRequest(request);
  if (!session) return refusal(401, SIGNED_OUT_MESSAGE);
  if (!session.isAdmin) return refusal(403, ADMINS_ONLY_MESSAGE);
  return session;
}

function refusal(status: 401 | 403, text: string): NextResponse {
  return NextResponse.json(
    { error: text, message: text },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
