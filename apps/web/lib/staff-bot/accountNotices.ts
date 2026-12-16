// apps/web/lib/staff-bot/accountNotices.ts
// Tells a person in the staff Telegram bot that an administrator changed how
// they sign in: reset their two-factor sign-in, sent a password reset code,
// or made a password reset link (two-factor recovery plan, Q1). A reset they
// didn't ask for then doesn't go unnoticed.
//
// Only for an account linked to the running bot (staff_bot_links active).
// Nothing else happens when it isn't linked, and a failure here never fails
// the reset: every error is caught and logged without details.
import { staffBotText } from "@firstline/shared/staff-bot";
import { linkedUserIds } from "@/lib/delivery/staffBot";
import { enqueueStaffBotMessages, PRIORITY } from "./outbox";
import { getOrgDisplayName, getStaffBotSettings } from "./settings";

export type AccountNoticeKind =
  | "two_factor_reset"
  | "password_reset_email"
  | "password_reset_link";

export function accountNoticeText(kind: AccountNoticeKind, org: string | null): string {
  switch (kind) {
    case "two_factor_reset":
      return staffBotText.adminResetTwoFactor({ org });
    case "password_reset_email":
      return staffBotText.adminSentPasswordResetEmail({ org });
    case "password_reset_link":
      return staffBotText.adminMadePasswordResetLink({ org });
  }
}

export interface AccountNoticeDeps {
  getSettings: typeof getStaffBotSettings;
  linked: typeof linkedUserIds;
  orgName: () => Promise<string | null>;
  enqueue: typeof enqueueStaffBotMessages;
}

const realDeps: AccountNoticeDeps = {
  getSettings: getStaffBotSettings,
  linked: linkedUserIds,
  orgName: async () => (await getOrgDisplayName()) || null,
  enqueue: enqueueStaffBotMessages,
};

/**
 * Queue the notice for `userId` when their account is linked to the bot.
 * Returns true when a message was queued. Never throws.
 */
export async function sendAccountNotice(
  userId: string,
  kind: AccountNoticeKind,
  deps: AccountNoticeDeps = realDeps,
): Promise<boolean> {
  try {
    const settings = await deps.getSettings();
    if (!settings?.enabled) return false;
    const linked = await deps.linked([userId], settings);
    if (!linked.has(userId)) return false;
    const org = await deps.orgName().catch(() => null);
    await deps.enqueue([
      {
        userId,
        kind: "account_notice",
        text: accountNoticeText(kind, org),
        priority: PRIORITY.call,
      },
    ]);
    return true;
  } catch (error) {
    console.error(
      "[staff-bot] account notice failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return false;
  }
}
