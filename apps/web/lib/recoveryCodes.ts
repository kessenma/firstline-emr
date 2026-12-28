// apps/web/lib/recoveryCodes.ts
// Recovery codes for the second sign-in step (docs/features/two-factor-recovery-plan.md).
//
// - Backup codes: the person makes a set of ten in their profile (password
//   asked again) and can use each once instead of an authenticator code.
// - Temporary code: an administrator, after confirming who the person is,
//   resets the account's second step. That removes the authenticator app,
//   passkeys and unused codes, signs the account out everywhere, and gives
//   the administrator one code (24 hours) to read out to the person. The
//   person signs in with password + that code and then sets up a new
//   authenticator.
//
// Only bcrypt hashes are stored. Wrong codes count on the account's one limit
// on tries (lib/signInLimits.ts); the routes apply it.
import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, count, desc, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db/connection";
import {
  passkeyCredentials,
  totpCredentials,
  twoFactorRecoveryCodes,
  userProfileLogs,
  users,
} from "@/db/schema";
import {
  ADMIN_RESET_CODE_HOURS,
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_LENGTH,
  formatRecoveryCode,
  looksLikeRecoveryCode,
  normalizeRecoveryCode,
  type AdminTwoFactorResetResult,
  type RecoveryCodeSignIn,
  type RecoveryCodesCreated,
  type RecoveryCodesStatus,
} from "@firstline/shared/2fa";
import { askForSetupNow, setUpAgainAfterBackupCode } from "@/lib/setUpAgain";
import { nextTokenVersion } from "@/lib/sessionTokenAccount";
import { nextWebSessionVersion } from "@/lib/webSessions";
import { endStaffSessionsAfter } from "@/lib/sessions";

const BCRYPT_ROUNDS = 10;

/** A new random code, not formatted ("ABCDEFGHJK"). */
export function generateRecoveryCode(): string {
  let code = "";
  for (let i = 0; i < RECOVERY_CODE_LENGTH; i++) {
    code += RECOVERY_CODE_ALPHABET[randomInt(RECOVERY_CODE_ALPHABET.length)];
  }
  return code;
}

async function hashCode(code: string): Promise<string> {
  return bcrypt.hash(normalizeRecoveryCode(code), BCRYPT_ROUNDS);
}

/** Codes that can still be used: unused backup codes, unexpired temporary codes. */
function usableFor(userId: string, now: Date) {
  return and(
    eq(twoFactorRecoveryCodes.userId, userId),
    isNull(twoFactorRecoveryCodes.usedAt),
    or(
      eq(twoFactorRecoveryCodes.kind, "backup"),
      and(
        eq(twoFactorRecoveryCodes.kind, "admin_reset"),
        gt(twoFactorRecoveryCodes.expiresAt, now),
      ),
    ),
  );
}

function pendingResetFor(userId: string, now: Date) {
  return and(
    eq(twoFactorRecoveryCodes.userId, userId),
    eq(twoFactorRecoveryCodes.kind, "admin_reset"),
    isNull(twoFactorRecoveryCodes.usedAt),
    gt(twoFactorRecoveryCodes.expiresAt, now),
  );
}

export interface RecoveryFacts {
  /** Any code that can still be used (backup or temporary). */
  hasRecoveryCode: boolean;
  /** An administrator's temporary code is waiting to be used. */
  hasPendingReset: boolean;
}

/** For the sign-in second step (lib/signInSecondStep.ts). */
export async function loadRecoveryFacts(
  userId: string,
  now: Date = new Date(),
): Promise<RecoveryFacts> {
  const [usable] = await db
    .select({ count: count() })
    .from(twoFactorRecoveryCodes)
    .where(usableFor(userId, now));
  const [pending] = await db
    .select({ count: count() })
    .from(twoFactorRecoveryCodes)
    .where(pendingResetFor(userId, now));
  return {
    hasRecoveryCode: (usable?.count ?? 0) > 0,
    hasPendingReset: (pending?.count ?? 0) > 0,
  };
}

export async function backupCodesStatus(userId: string): Promise<RecoveryCodesStatus> {
  const rows = await db
    .select({
      usedAt: twoFactorRecoveryCodes.usedAt,
      createdAt: twoFactorRecoveryCodes.createdAt,
    })
    .from(twoFactorRecoveryCodes)
    .where(
      and(
        eq(twoFactorRecoveryCodes.userId, userId),
        eq(twoFactorRecoveryCodes.kind, "backup"),
      ),
    );
  const remaining = rows.filter((r) => !r.usedAt).length;
  const createdAt = rows.reduce<Date | null>(
    (latest, r) => (!latest || r.createdAt > latest ? r.createdAt : latest),
    null,
  );
  return {
    remaining,
    createdAt: remaining > 0 && createdAt ? createdAt.toISOString() : null,
  };
}

/** Replace the account's backup codes with a new set. The codes are returned once. */
export async function createBackupCodes(userId: string): Promise<RecoveryCodesCreated> {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
  const hashes = await Promise.all(codes.map(hashCode));
  const createdAt = new Date();
  await db.transaction(async (tx) => {
    await tx
      .delete(twoFactorRecoveryCodes)
      .where(
        and(
          eq(twoFactorRecoveryCodes.userId, userId),
          eq(twoFactorRecoveryCodes.kind, "backup"),
        ),
      );
    await tx.insert(twoFactorRecoveryCodes).values(
      hashes.map((codeHash) => ({
        userId,
        kind: "backup" as const,
        codeHash,
        createdAt,
      })),
    );
  });
  return { codes: codes.map(formatRecoveryCode), createdAt: createdAt.toISOString() };
}

/**
 * Use a code at sign-in. Returns null when it doesn't match a usable code
 * (wrong, used, expired). A code is used at most once, also when two
 * requests race.
 */
export async function redeemRecoveryCode(
  userId: string,
  typed: string,
  now: Date = new Date(),
): Promise<RecoveryCodeSignIn | null> {
  if (!looksLikeRecoveryCode(typed)) return null;
  const code = normalizeRecoveryCode(typed);

  const candidates = await db
    .select({
      id: twoFactorRecoveryCodes.id,
      kind: twoFactorRecoveryCodes.kind,
      codeHash: twoFactorRecoveryCodes.codeHash,
    })
    .from(twoFactorRecoveryCodes)
    .where(usableFor(userId, now));

  let match: (typeof candidates)[number] | undefined;
  for (const row of candidates) {
    if (await bcrypt.compare(code, row.codeHash)) {
      match = row;
      break;
    }
  }
  if (!match) return null;

  const claimed = await db
    .update(twoFactorRecoveryCodes)
    .set({ usedAt: now })
    .where(
      and(eq(twoFactorRecoveryCodes.id, match.id), isNull(twoFactorRecoveryCodes.usedAt)),
    )
    .returning({ id: twoFactorRecoveryCodes.id });
  if (claimed.length === 0) return null;

  const temporary = match.kind === "admin_reset";
  // A temporary code: set up a new second step now (D5). A backup code: within
  // SET_UP_AGAIN_DAYS, or now when those days are already over (D10).
  let again: { setUpAgain: boolean; setUpBy: string | null };
  if (temporary) {
    await askForSetupNow(userId, now);
    again = { setUpAgain: true, setUpBy: null };
  } else {
    again = await setUpAgainAfterBackupCode(userId, now);
  }

  await db.insert(userProfileLogs).values({
    userId,
    changedBy: userId,
    isAdminAction: false,
    changes: [
      {
        field: "twoFactor",
        oldValue: null,
        newValue: temporary
          ? "Signed in with an administrator's temporary code"
          : "Signed in with a backup code",
      },
    ],
  });

  const status = await backupCodesStatus(userId);
  return { kind: match.kind, remaining: status.remaining, ...again };
}

export interface AdminResetSummaryFacts {
  hasAuthenticator: boolean;
  passkeyCount: number;
  backupCodesLeft: number;
  pendingReset: { expiresAt: string; createdAt: string } | null;
}

export async function loadAdminResetFacts(
  userId: string,
  now: Date = new Date(),
): Promise<AdminResetSummaryFacts> {
  const [totp] = await db
    .select({ count: count() })
    .from(totpCredentials)
    .where(
      and(
        eq(totpCredentials.userId, userId),
        eq(totpCredentials.isActive, true),
        eq(totpCredentials.isVerified, true),
      ),
    );
  const [passkeys] = await db
    .select({ count: count() })
    .from(passkeyCredentials)
    .where(and(eq(passkeyCredentials.userId, userId), eq(passkeyCredentials.isActive, true)));
  const status = await backupCodesStatus(userId);
  const [pending] = await db
    .select({
      expiresAt: twoFactorRecoveryCodes.expiresAt,
      createdAt: twoFactorRecoveryCodes.createdAt,
    })
    .from(twoFactorRecoveryCodes)
    .where(pendingResetFor(userId, now))
    .orderBy(desc(twoFactorRecoveryCodes.createdAt))
    .limit(1);
  return {
    hasAuthenticator: (totp?.count ?? 0) > 0,
    passkeyCount: passkeys?.count ?? 0,
    backupCodesLeft: status.remaining,
    pendingReset:
      pending && pending.expiresAt
        ? {
            expiresAt: pending.expiresAt.toISOString(),
            createdAt: pending.createdAt.toISOString(),
          }
        : null,
  };
}

/**
 * An administrator resets another account's second step. Everything happens
 * in one transaction; the temporary code is returned once.
 */
export async function adminResetTwoFactor(input: {
  adminId: string;
  userId: string;
  now?: Date;
}): Promise<AdminTwoFactorResetResult> {
  const now = input.now ?? new Date();
  const before = await loadAdminResetFacts(input.userId, now);
  const code = generateRecoveryCode();
  const codeHash = await hashCode(code);
  const expiresAt = new Date(now.getTime() + ADMIN_RESET_CODE_HOURS * 60 * 60 * 1000);

  await db.transaction(async (tx) => {
    await tx
      .update(totpCredentials)
      .set({ isActive: false, updatedAt: now })
      .where(and(eq(totpCredentials.userId, input.userId), eq(totpCredentials.isActive, true)));
    await tx
      .update(passkeyCredentials)
      .set({ isActive: false, updatedAt: now })
      .where(
        and(eq(passkeyCredentials.userId, input.userId), eq(passkeyCredentials.isActive, true)),
      );
    // Unused backup codes and older temporary codes stop working; used
    // codes stay as a record.
    await tx
      .delete(twoFactorRecoveryCodes)
      .where(
        and(
          eq(twoFactorRecoveryCodes.userId, input.userId),
          isNull(twoFactorRecoveryCodes.usedAt),
        ),
      );
    await tx.insert(twoFactorRecoveryCodes).values({
      userId: input.userId,
      kind: "admin_reset",
      codeHash,
      createdBy: input.adminId,
      expiresAt,
      createdAt: now,
    });
    // The lost phone may still be signed in: end every phone and web session.
    await tx
      .update(users)
      .set({
        tokenVersion: nextTokenVersion(),
        webSessionVersion: nextWebSessionVersion(),
        updatedAt: now,
      })
      .where(eq(users.id, input.userId));
    await tx.insert(userProfileLogs).values({
      userId: input.userId,
      changedBy: input.adminId,
      isAdminAction: true,
      changes: [
        {
          field: "twoFactor",
          oldValue: {
            authenticator: before.hasAuthenticator,
            passkeys: before.passkeyCount,
            backupCodes: before.backupCodesLeft,
          },
          newValue: `Reset by an administrator; temporary code until ${expiresAt.toISOString()}`,
        },
      ],
    });
  });

  // And its staff sessions end (lib/sessions/), after the commit. The version
  // numbers already refuse every token; a failure here is logged.
  await endStaffSessionsAfter(input.userId, { reason: "ended_by_admin", now });

  return {
    code: formatRecoveryCode(code),
    expiresAt: expiresAt.toISOString(),
    removed: {
      authenticator: before.hasAuthenticator,
      passkeys: before.passkeyCount,
      backupCodes: before.backupCodesLeft,
    },
  };
}
