// app/api/auth/sign-out/route.ts
//
// A phone signs out: the staff session its Bearer session token names ends
// (sessions plan, Phase 1; the phone calls this from Phase 3 of the plan, and
// builds before that clear their tokens without asking the server). Every
// token of that session, the phone's sync token refresh included, is refused
// from then on. Browsers sign out through NextAuth (`events.signOut` in
// lib/auth.ts).
//
// Answers 200 `{ ok: true }` when the session ended; 401 with the reason's
// code when the token opens no session (already ended, never named one, the
// account's version moved on, ...), so the phone can go on with its own
// sign-out either way.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { bearerToken } from "@/lib/sessionToken";
import { checkSessionToken } from "@/lib/sessionTokenAccount";
import { endStaffSession } from "@/lib/sessions";
import { errorSummary } from "@/lib/errorSummary";
import { sessionEndCode } from "@firstline/shared/user";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  try {
    // Pending accounts sign out too (the waiting room has a sign-out button).
    const check = await checkSessionToken(bearerToken(request.headers.get("authorization")), {
      allowPending: true,
    });
    if (!check.ok) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized", code: sessionEndCode(check.reason) },
        { status: 401, headers: NO_STORE },
      );
    }
    await endStaffSession(check.claims.sessionId, "signed_out");
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error("[auth] phone sign-out failed:", errorSummary(error));
    return NextResponse.json(
      { ok: false, error: "Could not sign out on the server. Try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}
