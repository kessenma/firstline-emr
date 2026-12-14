// app/api/admin/data-exchange/connection/callback/route.ts
// GET ?code&state from OpenEMR's sign-in → stores the refresh token encrypted (completeSignIn),
// then 302 back to the section with ?signedIn=1 or ?signInError=<code>. The state must match the
// encrypted cookie the sign-in route set for this admin within the last 10 minutes.
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { clearAutoSendPause } from "@/lib/fhir/autosend/pauses";
import { errorClass } from "../_lib/guard";
import {
  SIGN_IN_COOKIE,
  openSignIn,
  publicBaseUrl,
  sectionUrl,
  signInCookieOptions,
  type SignInErrorCode,
} from "../_lib/rules";
import { finishSignIn, guard, logConnection } from "../_lib/service";

export async function GET(request: NextRequest) {
  return guard(request, "sign_in", async (actor) => {
    const base = publicBaseUrl({ PUBLIC_URL: process.env.PUBLIC_URL, NEXTAUTH_URL: process.env.NEXTAUTH_URL });
    if (!base) throw new JobApiError(400, "This server's own address isn't set (NEXTAUTH_URL)");
    const done = (result: { signedIn: true } | { signInError: SignInErrorCode }) => {
      const res = NextResponse.redirect(sectionUrl(base, result), 302);
      res.cookies.set(SIGN_IN_COOKIE, "", { ...signInCookieOptions(process.env.NODE_ENV === "production"), maxAge: 0 });
      res.headers.set("Cache-Control", "no-store");
      return res;
    };
    const fail = async (code: SignInErrorCode, detail: string) => {
      await logConnection(actor, { action: "sign_in", outcome: "failed", detail });
      return done({ signInError: code });
    };

    const params = request.nextUrl.searchParams;
    // OpenEMR's own error words are not echoed back.
    if (params.get("error")) return fail("denied", "denied in OpenEMR");
    const code = params.get("code");
    const verifier = openSignIn(request.cookies.get(SIGN_IN_COOKIE)?.value, {
      state: params.get("state"),
      userId: actor.userId,
      now: new Date(),
    });
    if (!code || !verifier) return fail("state", "state mismatch or expired");
    try {
      await finishSignIn(actor, { code, verifier });
    } catch (err) {
      const notConnected = err instanceof JobApiError && err.status === 404;
      return fail(notConnected ? "not_connected" : "exchange", errorClass(err));
    }
    // A new sign-in lifts automatic sending's "sign in again" pause (Phase 6, AD8).
    await clearAutoSendPause("signed_in", { actor }).catch(() => {
      console.error("[auto-send] could not lift the sign-in pause");
    });
    return done({ signedIn: true });
  });
}
