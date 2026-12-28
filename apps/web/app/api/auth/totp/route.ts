// apps/web/app/api/auth/totp/route.ts
// DELETE: remove the authenticator app from the signed-in account (web profile
// and the phone's profile sheet). Rules: lib/authenticatorRemoval.ts.
//
// Body: `{ code }` (a current code from the authenticator) or `{ password }`.
// Wrong codes and passwords count on the account's one limit on tries
// (lib/signInLimits.ts); a code that worked is used up.
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { totpCredentials, userProfileLogs, users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { activeAuthenticatorOf } from "@/lib/authenticatorSetup";
import {
  NO_AUTHENTICATOR_TO_REMOVE,
  NO_PASSWORD_FOR_REMOVAL,
  REMOVE_AUTHENTICATOR_PROOF_NEEDED,
  WRONG_REMOVAL_CODE,
  WRONG_REMOVAL_PASSWORD,
  authenticatorRemovalProblem,
  removalProofFrom,
} from "@/lib/authenticatorRemoval";
import { loadSecondStepFacts, secondStepEnforced } from "@/lib/signInSecondStep";
import { telegramSignInAvailable } from "@/lib/confirmations/signIn";
import {
  authenticatorCodeAccepted,
  noteSignIn,
  startSignInTry,
  tooManyTriesMessage,
} from "@/lib/signInLimits";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function DELETE(request: NextRequest) {
  const session = await verifySessionFromRequest(request, { allowPending: true });
  if (!session) return refuse("Sign in first", 401);
  const userId = session.userId;

  try {
    const proof = removalProofFrom(await request.json().catch(() => null));
    if (proof.kind === "missing") return refuse(REMOVE_AUTHENTICATOR_PROOF_NEEDED, 400);

    const credential = await activeAuthenticatorOf(userId);
    if (!credential) return refuse(NO_AUTHENTICATOR_TO_REMOVE, 404);

    // The second steps the account keeps afterwards
    const facts = await loadSecondStepFacts(userId, { telegram: telegramSignInAvailable });
    const problem = authenticatorRemovalProblem({
      enforced: secondStepEnforced(),
      others: { hasPasskey: facts.hasPasskey, hasTelegram: facts.hasTelegram },
    });
    if (problem) return refuse(problem, 409);

    // Codes and passwords count on the account's one limit on tries
    // (lib/signInLimits.ts).
    const attempt = await startSignInTry({ account: userId });
    if (proof.kind === "code") {
      if (!attempt.allowed) return refuse(tooManyTriesMessage(attempt, "codes"), 429);
      const valid = await authenticatorCodeAccepted(userId, credential, proof.code);
      if (!valid) {
        await noteSignIn(attempt, "failure", { path: "account", factor: "authenticator" });
        return refuse(WRONG_REMOVAL_CODE, 400);
      }
      await noteSignIn(attempt, "success", { path: "account", factor: "authenticator" });
    } else {
      if (!attempt.allowed) return refuse(tooManyTriesMessage(attempt, "passwords"), 429);
      const user = await db.query.users.findFirst({
        where: eq(users.id, userId),
        columns: { id: true, password: true },
      });
      if (!user || !user.password) {
        await noteSignIn(attempt, "not-checked", { path: "account", factor: "password" });
        if (!user) return refuse("Sign in first", 401);
        return refuse(NO_PASSWORD_FOR_REMOVAL, 400);
      }
      if (!(await bcrypt.compare(proof.password, user.password))) {
        await noteSignIn(attempt, "failure", { path: "account", factor: "password" });
        return refuse(WRONG_REMOVAL_PASSWORD, 400);
      }
      await noteSignIn(attempt, "success", { path: "account", factor: "password" });
    }

    await db
      .update(totpCredentials)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(totpCredentials.userId, userId));

    // Nothing left: if the server starts requiring the second step later, the
    // account gets a setup period again instead of counting as set up.
    if (!facts.hasPasskey && !facts.hasTelegram) {
      await db
        .update(users)
        .set({ twoFactorStatus: null, twoFactorGraceDeadline: null, updatedAt: new Date() })
        .where(eq(users.id, userId));
    }

    await db.insert(userProfileLogs).values({
      userId,
      changedBy: userId,
      changes: [{ field: "authenticator", oldValue: "set up", newValue: "removed" }],
      isAdminAction: false,
    });

    console.log(`[account] authenticator removed for user ${userId} (${proof.kind})`);
    return NextResponse.json({ removed: true });
  } catch (error) {
    console.error(
      "[account] authenticator removal failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return refuse("Could not remove the authenticator app. Try again.", 500);
  }
}
