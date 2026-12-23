// Docs: https://docs.firstline.care/self-hosting/security-checklist/
// apps/web/lib/signInSecondStep.ts
// Which accounts get the second sign-in step (code, passkey or Telegram
// approval) after the password, on web, phone and admin sign-in.
//
// - An account with an authenticator app set up is always asked, whatever
//   REQUIRE_2FA_LOGIN, SKIP_2FA_IN_DEV or the account's role say.
// - Other second steps (passkey, Telegram approval) are asked for when the
//   sign-in path enforces the second step (REQUIRE_2FA_LOGIN on web and phone,
//   always on admin sign-in), unless SKIP_2FA_IN_DEV is on.
// - An account with an administrator's temporary code waiting (the
//   administrator reset its second step, lib/recoveryCodes.ts) is always
//   asked too, so the password alone can't sign in until the code is used.
// - "recovery" is offered when the account has a usable backup code or
//   temporary code.
import { and, count, eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { db } from "@/db/connection";
import { passkeyCredentials, totpCredentials, users } from "@/db/schema";
import { loadRecoveryFacts } from "@/lib/recoveryCodes";

export type SecondStepMethod = "telegram" | "totp" | "passkey" | "recovery";

export interface SecondStepFacts {
  hasTotp: boolean;
  hasPasskey: boolean;
  hasTelegram: boolean;
  /** A usable backup code or temporary code. */
  hasRecoveryCode?: boolean;
  /** An administrator's temporary code is waiting to be used. */
  hasPendingReset?: boolean;
}

/**
 * Web and phone sign-in ask for every second step the account has:
 * REQUIRE_2FA_LOGIN is on and SKIP_2FA_IN_DEV is off (same rule as
 * lib/featureFlags.ts, read per request).
 */
export function secondStepEnforced(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.REQUIRE_2FA_LOGIN === "true" && !secondStepSkippedInDev(env);
}

/** SKIP_2FA_IN_DEV is in effect (read per request). */
export function secondStepSkippedInDev(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.SKIP_2FA_IN_DEV === "true" ||
    (env.NODE_ENV === "development" && env.SKIP_2FA_IN_DEV !== "false")
  );
}

/**
 * @param enforced the sign-in path asks for any second step the account has
 *   (already false when SKIP_2FA_IN_DEV is on).
 */
export function secondStepRequired(
  facts: SecondStepFacts,
  enforced: boolean,
): boolean {
  if (facts.hasTotp || facts.hasPendingReset) return true;
  return enforced && (facts.hasPasskey || facts.hasTelegram);
}

/** The methods offered on the second step, in the order the clients show them. */
export function secondStepMethods(facts: SecondStepFacts): SecondStepMethod[] {
  const methods: SecondStepMethod[] = [];
  if (facts.hasTelegram) methods.push("telegram");
  if (facts.hasTotp) methods.push("totp");
  if (facts.hasPasskey) methods.push("passkey");
  if (facts.hasRecoveryCode || facts.hasPendingReset) methods.push("recovery");
  return methods;
}

/** Read which second steps an account has set up. */
export async function loadSecondStepFacts(
  userId: string,
  options: { telegram?: (userId: string) => Promise<boolean> } = {},
): Promise<SecondStepFacts> {
  const [passkeyCount] = await db
    .select({ count: count() })
    .from(passkeyCredentials)
    .where(
      and(
        eq(passkeyCredentials.userId, userId),
        eq(passkeyCredentials.isActive, true),
      ),
    );
  const [totpCount] = await db
    .select({ count: count() })
    .from(totpCredentials)
    .where(
      and(
        eq(totpCredentials.userId, userId),
        eq(totpCredentials.isActive, true),
        eq(totpCredentials.isVerified, true),
      ),
    );
  const hasTelegram = options.telegram ? await options.telegram(userId) : false;
  const recovery = await loadRecoveryFacts(userId);
  return {
    hasTotp: (totpCount?.count ?? 0) > 0,
    hasPasskey: (passkeyCount?.count ?? 0) > 0,
    hasTelegram,
    hasRecoveryCode: recovery.hasRecoveryCode,
    hasPendingReset: recovery.hasPendingReset,
  };
}

export type PasswordSecondStep =
  /** Ask for the second step: the client sends `loginToken` with the code. */
  | { kind: "ask"; loginToken: string; methods: SecondStepMethod[] }
  /** Second steps are required and the account's setup period has ended. */
  | { kind: "setup-required" }
  /** Sign in with the password alone. */
  | { kind: "none" };

export interface PasswordSignInAccount {
  id: string;
  email: string;
  twoFactorStatus: string | null;
  twoFactorGraceDeadline: Date | null;
}

/**
 * What a correct password leads to on web and phone sign-in. Starts the
 * setup period of an account that has no second step when one is required.
 */
export async function passwordSignInSecondStep(
  user: PasswordSignInAccount,
  options: {
    secret: string;
    telegram?: (userId: string) => Promise<boolean>;
    gracePeriodDays: number;
    env?: NodeJS.ProcessEnv;
  },
): Promise<PasswordSecondStep> {
  const enforced = secondStepEnforced(options.env);
  const facts = await loadSecondStepFacts(user.id, { telegram: options.telegram });

  if (secondStepRequired(facts, enforced)) {
    const loginToken = jwt.sign(
      { userId: user.id, email: user.email, purpose: "2fa_login" },
      options.secret,
      { expiresIn: "5m" },
    );
    return { kind: "ask", loginToken, methods: secondStepMethods(facts) };
  }

  if (enforced) {
    if (!user.twoFactorStatus) {
      const graceDeadline = new Date();
      graceDeadline.setDate(graceDeadline.getDate() + options.gracePeriodDays);
      await db
        .update(users)
        .set({
          twoFactorStatus: "setup_pending",
          twoFactorGraceDeadline: graceDeadline,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));
    } else if (
      user.twoFactorStatus === "setup_pending" &&
      user.twoFactorGraceDeadline &&
      new Date() > user.twoFactorGraceDeadline
    ) {
      return { kind: "setup-required" };
    }
  }
  return { kind: "none" };
}
