// apps/web/lib/setUpAgain.ts
// Setting up the authenticator again after a sign-in with a backup code (D10
// in docs/features/two-factor-recovery-plan.md; rule in
// @firstline/shared/2fa setUpAgain.ts). No column of its own: the window is
// worked out from two_factor_recovery_codes.used_at and the credentials'
// created_at / last_used_at on every read.
//
// - Sign-in with a backup code (lib/recoveryCodes.ts redeemRecoveryCode):
//   answers `setUpAgain` and `setUpBy`; when the window is already over, the
//   account gets the same treatment as after an administrator's temporary
//   code (D5): set up first.
// - GET /api/user/recovery-codes: `setUpAgain` for the web banner and the
//   phone's home notice, and the reminder below.
// - The reminder (in the app, push, staff bot if linked) is sent at most once
//   per window, in its last SET_UP_AGAIN_REMINDER_HOURS. There is no job runner
//   in the web app, so it goes out on the first status read in that time
//   (both clients read it after sign-in and when the app opens).
import { noticeLinks } from "@firstline/shared/notifications";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db/connection";
import {
  notifications,
  passkeyCredentials,
  totpCredentials,
  twoFactorRecoveryCodes,
  users,
} from "@/db/schema";
import {
  SET_UP_AGAIN_REMINDER_TITLE,
  setUpAgainReminderText,
  setUpAgainStatusOf,
  setUpAgainWindow,
  type SetUpAgainStatus,
  type SetUpAgainWindow,
} from "@firstline/shared/2fa";

/** Where the reminder and the banner lead on the web (UserProfileView opens its 2FA part). */
export const SET_UP_AGAIN_PROFILE_PATH = noticeLinks.myProfileTwoFactorAgain();

/** The account's window, if one is open or over. */
export async function loadSetUpAgainWindow(
  userId: string,
  now: Date = new Date(),
): Promise<SetUpAgainWindow | null> {
  const used = await db
    .select({
      id: twoFactorRecoveryCodes.id,
      kind: twoFactorRecoveryCodes.kind,
      usedAt: twoFactorRecoveryCodes.usedAt,
    })
    .from(twoFactorRecoveryCodes)
    .where(
      and(eq(twoFactorRecoveryCodes.userId, userId), isNotNull(twoFactorRecoveryCodes.usedAt)),
    );
  const backupCodeUses = used.flatMap((r) =>
    r.kind === "backup" && r.usedAt ? [{ id: r.id, usedAt: r.usedAt }] : [],
  );
  if (backupCodeUses.length === 0) return null;

  const totp = await db
    .select({ createdAt: totpCredentials.createdAt, lastUsedAt: totpCredentials.lastUsedAt })
    .from(totpCredentials)
    .where(
      and(
        eq(totpCredentials.userId, userId),
        eq(totpCredentials.isActive, true),
        eq(totpCredentials.isVerified, true),
      ),
    );
  const passkeys = await db
    .select({ createdAt: passkeyCredentials.createdAt, lastUsedAt: passkeyCredentials.lastUsedAt })
    .from(passkeyCredentials)
    .where(and(eq(passkeyCredentials.userId, userId), eq(passkeyCredentials.isActive, true)));

  return setUpAgainWindow(
    {
      backupCodeUses,
      clearedAt: [
        ...used.flatMap((r) => (r.kind === "admin_reset" ? [r.usedAt] : [])),
        ...totp.flatMap((c) => [c.createdAt, c.lastUsedAt]),
        ...passkeys.flatMap((c) => [c.createdAt, c.lastUsedAt]),
      ],
    },
    now,
  );
}

export async function loadSetUpAgainStatus(
  userId: string,
  now: Date = new Date(),
): Promise<SetUpAgainStatus | null> {
  return setUpAgainStatusOf(await loadSetUpAgainWindow(userId, now));
}

/**
 * Ask for a new second step now (D5): under REQUIRE_2FA_LOGIN the setup
 * period is already over, so a password-only sign-in goes to setup.
 */
export async function askForSetupNow(userId: string, now: Date = new Date()): Promise<void> {
  await db
    .update(users)
    .set({ twoFactorStatus: "setup_pending", twoFactorGraceDeadline: now, updatedAt: now })
    .where(eq(users.id, userId));
}

/** What a sign-in with a backup code answers (the code was just used). */
export async function setUpAgainAfterBackupCode(
  userId: string,
  now: Date = new Date(),
): Promise<{ setUpAgain: boolean; setUpBy: string | null }> {
  const window = await loadSetUpAgainWindow(userId, now);
  if (!window) return { setUpAgain: false, setUpBy: null };
  if (window.overdue) {
    await askForSetupNow(userId, now);
    return { setUpAgain: true, setUpBy: null };
  }
  return { setUpAgain: true, setUpBy: window.setUpBy.toISOString() };
}

export interface ReminderNotice {
  userId: string;
  /** The window's first backup code: one reminder per window. */
  sourceId: string;
  title: string;
  message: string;
  redirectTo: string;
}

type SendReminder = (notice: ReminderNotice) => Promise<void>;

async function sendThroughNotifications(notice: ReminderNotice): Promise<void> {
  // Loaded here so reading the status doesn't pull in the delivery code.
  const { notificationService } = await import("@/lib/NotificationService");
  await notificationService.send({
    type: "system_notification",
    title: notice.title,
    message: notice.message,
    recipientIds: [notice.userId],
    sourceId: notice.sourceId,
    redirectTo: notice.redirectTo,
    // Nobody caused it; the staff bot names no sender.
    senderId: null,
  });
}

// Two reads at once in this process send one reminder.
const sending = new Map<string, Promise<boolean>>();

/**
 * Send the reminder if the window is in its last day and it hasn't gone out
 * yet (a `notifications` row with the window's first code as source). Returns
 * whether it was sent now. Never throws.
 */
export async function remindToSetUpAgain(
  userId: string,
  window: SetUpAgainWindow | null,
  options: { now?: Date; send?: SendReminder } = {},
): Promise<boolean> {
  if (!window?.remindNow) return false;
  const key = window.startedBy;
  const running = sending.get(key);
  if (running) {
    await running;
    return false;
  }
  const job = (async () => {
    const [already] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.sourceId, key), eq(notifications.type, "system_notification")))
      .limit(1);
    if (already) return false;
    await (options.send ?? sendThroughNotifications)({
      userId,
      sourceId: key,
      title: SET_UP_AGAIN_REMINDER_TITLE,
      message: setUpAgainReminderText(window.setUpBy, options.now ?? new Date()),
      redirectTo: SET_UP_AGAIN_PROFILE_PATH,
    });
    return true;
  })();
  sending.set(key, job);
  try {
    return await job;
  } catch (error) {
    console.error(
      "Set-up-again reminder failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return false;
  } finally {
    sending.delete(key);
  }
}
