// app/api/admin/data-exchange/connection/sign-in/route.ts
// GET → 302 to OpenEMR's sign-in (authorization code + PKCE). The state and verifier go into a
// short-lived, encrypted, httpOnly cookie scoped to the callback path. Opened by the browser
// (a link or a pop-up), so failures go back to the section as ?signInError=<code>.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { errorClass } from "../_lib/guard";
import { SIGN_IN_COOKIE, publicBaseUrl, sealSignIn, sectionUrl, signInCookieOptions } from "../_lib/rules";
import { beginSignIn, guard, logConnection } from "../_lib/service";

export async function GET(request: Request) {
  return guard(request, "sign_in", async (actor) => {
    const base = publicBaseUrl({ PUBLIC_URL: process.env.PUBLIC_URL, NEXTAUTH_URL: process.env.NEXTAUTH_URL });
    if (!base) throw new JobApiError(400, "This server's own address isn't set (NEXTAUTH_URL)");
    let signIn: Awaited<ReturnType<typeof beginSignIn>>;
    try {
      signIn = await beginSignIn(actor);
    } catch (err) {
      await logConnection(actor, { action: "sign_in", outcome: "failed", detail: errorClass(err) });
      const code = err instanceof JobApiError && err.status === 404 ? "not_connected" : "server";
      return NextResponse.redirect(sectionUrl(base, { signInError: code }), 302);
    }
    const res = NextResponse.redirect(signIn.url, 302);
    res.cookies.set(
      SIGN_IN_COOKIE,
      sealSignIn({ state: signIn.state, verifier: signIn.verifier, userId: actor.userId, now: new Date() }),
      signInCookieOptions(process.env.NODE_ENV === "production"),
    );
    res.headers.set("Cache-Control", "no-store");
    return res;
  });
}
