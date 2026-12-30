// Docs: https://docs.firstline.care/clinicians/telegram-notices/
// apps/web/lib/staff-bot/linking.ts
// Connecting a staff account to Telegram (D6 in docs/features/staff-bot-plan.md):
//
//   1. The signed-in user asks for a link: a one-time token (in a t.me link)
//      and an 8-digit code. Only hashes are stored.
//   2. They press Start in Telegram (or send the code). The bot passes the
//      token and their Telegram identity here (claimLinkToken).
//   3. The app shows "Connect @name?" and they confirm (resolveLinkToken).
//
// Step 3 is the point: a forwarded or leaked link can't attach someone else's
// Telegram, because only the signed-in owner can confirm.
import { noticeLink } from "@firstline/shared/notifications";
import { createHash } from "node:crypto";
import { randomDigits, randomToken } from "@/lib/randomCodes";
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { notificationDeliveries, staffBotLinks, staffBotLinkTokens } from "@/db/schema";
import { notificationService } from "@/lib/NotificationService";
import {
  STAFF_BOT_LINK_TTL_MINUTES,
  staffBotText,
  type StaffBotMe,
  type StaffBotLinkTokenResponse,
} from "@firstline/shared/staff-bot";
import {
  getOrgDisplayName,
  getStaffBotSettings,
  isStaffBotAvailable,
} from "./settings";
import { enqueueStaffBotMessages, PRIORITY } from "./outbox";

/** A claimed link must be confirmed within this long of being created. */
const CONFIRM_WINDOW_MS = 30 * 60 * 1000;
const MAX_TOKENS_PER_HOUR = 10;

export const hashSecret = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export class StaffBotError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function newCode(): string {
  return randomDigits(8);
}

/** For display: "1234 5678". */
export function formatCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

export async function getMyStaffBot(userId: string): Promise<StaffBotMe> {
  const settings = await getStaffBotSettings();
  const available = isStaffBotAvailable(settings);

  const [link] = await db
    .select()
    .from(staffBotLinks)
    .where(eq(staffBotLinks.userId, userId))
    .limit(1);

  const [pending] = await db
    .select()
    .from(staffBotLinkTokens)
    .where(
      and(
        eq(staffBotLinkTokens.userId, userId),
        isNull(staffBotLinkTokens.resolvedAt),
        gt(
          staffBotLinkTokens.createdAt,
          new Date(Date.now() - CONFIRM_WINDOW_MS),
        ),
      ),
    )
    .orderBy(desc(staffBotLinkTokens.createdAt))
    .limit(1);

  const pendingUsable =
    pending && (pending.claimedAt || pending.expiresAt > new Date());

  return {
    available,
    botUsername: settings?.botUsername ?? null,
    signInApproval:
      available && (settings?.signInApproval ?? true) && link?.status === "active",
    link: link
      ? {
          status: link.status as NonNullable<StaffBotMe["link"]>["status"],
          telegramUsername: link.telegramUsername,
          telegramFirstName: link.telegramFirstName,
          confirmedAt: link.confirmedAt.toISOString(),
          lastError: link.lastError,
        }
      : null,
    pending: pendingUsable
      ? {
          tokenId: pending.id,
          expiresAt: pending.expiresAt.toISOString(),
          claimedBy: pending.claimedAt
            ? {
                telegramUsername: pending.telegramUsername,
                telegramFirstName: pending.telegramFirstName,
              }
            : null,
        }
      : null,
  };
}

/** Step 1: a new link for the signed-in user. Earlier unfinished ones stop working. */
export async function createLinkToken(
  userId: string,
): Promise<StaffBotLinkTokenResponse> {
  const settings = await getStaffBotSettings();
  if (!isStaffBotAvailable(settings) || !settings?.botUsername) {
    throw new StaffBotError("Telegram notices aren't available right now.", 409);
  }

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(staffBotLinkTokens)
    .where(
      and(
        eq(staffBotLinkTokens.userId, userId),
        gt(staffBotLinkTokens.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    );
  if (count >= MAX_TOKENS_PER_HOUR) {
    throw new StaffBotError("Too many attempts. Try again in an hour.", 429);
  }

  await db
    .update(staffBotLinkTokens)
    .set({ resolvedAt: new Date() })
    .where(
      and(
        eq(staffBotLinkTokens.userId, userId),
        isNull(staffBotLinkTokens.resolvedAt),
      ),
    );

  // t.me start parameters allow A-Z, a-z, 0-9, _ and -, up to 64 characters.
  const token = randomToken(24);
  const expiresAt = new Date(Date.now() + STAFF_BOT_LINK_TTL_MINUTES * 60 * 1000);

  // Codes are 8 digits; make sure no other live code is the same.
  let code = newCode();
  for (let i = 0; i < 5; i++) {
    const [clash] = await db
      .select({ id: staffBotLinkTokens.id })
      .from(staffBotLinkTokens)
      .where(
        and(
          eq(staffBotLinkTokens.codeHash, hashSecret(code)),
          isNull(staffBotLinkTokens.claimedAt),
          gt(staffBotLinkTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!clash) break;
    code = newCode();
  }

  const [row] = await db
    .insert(staffBotLinkTokens)
    .values({
      userId,
      tokenHash: hashSecret(token),
      codeHash: hashSecret(code),
      expiresAt,
    })
    .returning({ id: staffBotLinkTokens.id });

  return {
    tokenId: row.id,
    deepLink: `https://t.me/${settings.botUsername}?start=${token}`,
    code,
    expiresAt: expiresAt.toISOString(),
  };
}

export interface ClaimInput {
  token?: string;
  code?: string;
  telegramUserId: number;
  chatId: number;
  telegramUsername?: string;
  telegramFirstName?: string;
  botId: number;
}

/** Step 2, called by the telegram-bots container. Returns the bot's reply. */
export async function claimLinkToken(input: ClaimInput): Promise<string> {
  const settings = await getStaffBotSettings();
  if (!settings?.enabled) return staffBotText.notAvailable();

  const byHash = input.token
    ? eq(staffBotLinkTokens.tokenHash, hashSecret(input.token))
    : input.code
      ? eq(staffBotLinkTokens.codeHash, hashSecret(input.code))
      : null;
  if (!byHash) return staffBotText.expired();

  const [token] = await db
    .select()
    .from(staffBotLinkTokens)
    .where(
      and(
        byHash,
        isNull(staffBotLinkTokens.claimedAt),
        isNull(staffBotLinkTokens.resolvedAt),
        gt(staffBotLinkTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!token) {
    return input.code ? staffBotText.badCode() : staffBotText.expired();
  }

  // One staff account per Telegram account.
  const [elsewhere] = await db
    .select({ id: staffBotLinks.id })
    .from(staffBotLinks)
    .where(
      and(
        eq(staffBotLinks.telegramUserId, input.telegramUserId),
        ne(staffBotLinks.userId, token.userId),
      ),
    )
    .limit(1);
  if (elsewhere) return staffBotText.linkedElsewhere();

  const claimed = await db
    .update(staffBotLinkTokens)
    .set({
      claimedAt: new Date(),
      telegramUserId: input.telegramUserId,
      chatId: input.chatId,
      telegramUsername: input.telegramUsername?.slice(0, 64) || null,
      telegramFirstName: input.telegramFirstName?.slice(0, 128) || null,
      botId: input.botId,
    })
    .where(
      and(eq(staffBotLinkTokens.id, token.id), isNull(staffBotLinkTokens.claimedAt)),
    )
    .returning({ id: staffBotLinkTokens.id });

  return claimed.length > 0 ? staffBotText.claimed() : staffBotText.expired();
}

/** Step 3: the signed-in user confirms ("that's me") or rejects ("not me"). */
export async function resolveLinkToken(
  userId: string,
  tokenId: string,
  accept: boolean,
): Promise<void> {
  const [token] = await db
    .select()
    .from(staffBotLinkTokens)
    .where(
      and(
        eq(staffBotLinkTokens.id, tokenId),
        eq(staffBotLinkTokens.userId, userId),
        isNull(staffBotLinkTokens.resolvedAt),
      ),
    )
    .limit(1);
  if (!token || !token.claimedAt || !token.telegramUserId || !token.chatId || !token.botId) {
    throw new StaffBotError("This link request isn't waiting for confirmation.", 409);
  }
  if (Date.now() - token.createdAt.getTime() > CONFIRM_WINDOW_MS) {
    throw new StaffBotError("This link request has expired. Start again.", 410);
  }

  if (!accept) {
    await db
      .update(staffBotLinkTokens)
      .set({ resolvedAt: new Date() })
      .where(eq(staffBotLinkTokens.id, token.id));
    await enqueueStaffBotMessages([
      {
        userId,
        kind: "link_event",
        text: staffBotText.rejected(),
        chatId: token.chatId,
        priority: PRIORITY.call,
      },
    ]);
    return;
  }

  await db.transaction(async (tx) => {
    const [elsewhere] = await tx
      .select({ id: staffBotLinks.id })
      .from(staffBotLinks)
      .where(
        and(
          eq(staffBotLinks.telegramUserId, token.telegramUserId!),
          ne(staffBotLinks.userId, userId),
        ),
      )
      .limit(1);
    if (elsewhere) {
      throw new StaffBotError(
        "That Telegram account is already connected to another account.",
        409,
      );
    }
    // Replaces any earlier link for this user (a different Telegram account).
    await tx.delete(staffBotLinks).where(eq(staffBotLinks.userId, userId));
    await tx.insert(staffBotLinks).values({
      userId,
      telegramUserId: token.telegramUserId!,
      chatId: token.chatId!,
      telegramUsername: token.telegramUsername,
      telegramFirstName: token.telegramFirstName,
      botId: token.botId!,
      status: "active",
    });
    await tx
      .update(staffBotLinkTokens)
      .set({ resolvedAt: new Date() })
      .where(eq(staffBotLinkTokens.userId, userId));
  });

  const org = await getOrgDisplayName();
  await enqueueStaffBotMessages([
    {
      userId,
      kind: "link_event",
      text: staffBotText.welcome({ org }),
      chatId: token.chatId,
      priority: PRIORITY.call,
    },
  ]);
  await recordInApp(
    userId,
    `Telegram connected${token.telegramUsername ? ` (@${token.telegramUsername})` : ""}. Notices can now reach you there.`,
    "account.telegram_connected",
  );
}

/** Disconnect, from the app. */
/** "@username" or first name of the Telegram account linked to this user, if any. */
export async function describeLinkedTelegram(userId: string): Promise<string | null> {
  try {
    const [l] = await db
      .select({ username: staffBotLinks.telegramUsername, firstName: staffBotLinks.telegramFirstName })
      .from(staffBotLinks)
      .where(eq(staffBotLinks.userId, userId))
      .limit(1);
    if (!l) return null;
    return l.username ? `@${l.username}` : l.firstName || "(no username)";
  } catch {
    return null;
  }
}

export async function unlinkUser(userId: string): Promise<boolean> {
  const removed = await db
    .delete(staffBotLinks)
    .where(eq(staffBotLinks.userId, userId))
    .returning({ chatId: staffBotLinks.chatId });
  if (removed.length === 0) return false;
  await enqueueStaffBotMessages([
    {
      userId,
      kind: "link_event",
      text: staffBotText.disconnected(),
      chatId: removed[0].chatId,
      priority: PRIORITY.call,
    },
  ]);
  return true;
}

/** Remove links and open link requests for these accounts, silently (denials). */
export async function disconnectStaffBot(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  try {
    await db.delete(staffBotLinks).where(inArray(staffBotLinks.userId, userIds));
    await db.delete(staffBotLinkTokens).where(inArray(staffBotLinkTokens.userId, userIds));
  } catch (error) {
    console.error("[staff-bot] disconnect on denial failed:", error);
  }
}

/** Disconnect, from Telegram (/stop). Returns the bot's reply. */
export async function unlinkTelegramUser(telegramUserId: number): Promise<string> {
  const removed = await db
    .delete(staffBotLinks)
    .where(eq(staffBotLinks.telegramUserId, telegramUserId))
    .returning({ userId: staffBotLinks.userId });
  if (removed.length === 0) return staffBotText.notLinked();
  await recordInApp(
    removed[0].userId,
    "Telegram was disconnected (/stop was sent in Telegram). You can reconnect in your notification settings.",
    "account.telegram_disconnected",
  );
  return staffBotText.disconnected();
}

export async function setPaused(userId: string, paused: boolean): Promise<boolean> {
  const updated = await db
    .update(staffBotLinks)
    .set({ status: paused ? "paused" : "active", updatedAt: new Date() })
    .where(
      and(
        eq(staffBotLinks.userId, userId),
        sql`${staffBotLinks.status} IN ('active', 'paused')`,
      ),
    )
    .returning({ id: staffBotLinks.id });
  return updated.length > 0;
}

/** A test message to the user's own Telegram. At most one every 10 seconds. */
export async function sendTestMessage(userId: string): Promise<void> {
  const [link] = await db
    .select({ id: staffBotLinks.id })
    .from(staffBotLinks)
    .where(eq(staffBotLinks.userId, userId))
    .limit(1);
  if (!link) throw new StaffBotError("Telegram isn't connected.", 409);

  const [recent] = await db
    .select({ id: notificationDeliveries.id })
    .from(notificationDeliveries)
    .where(
      and(
        eq(notificationDeliveries.userId, userId),
        eq(notificationDeliveries.kind, "test"),
        gt(notificationDeliveries.createdAt, new Date(Date.now() - 10_000)),
      ),
    )
    .limit(1);
  if (recent) {
    throw new StaffBotError("A test was just sent. Wait a few seconds.", 429);
  }
  const org = await getOrgDisplayName();
  await enqueueStaffBotMessages([
    { userId, kind: "test", text: staffBotText.test({ org }), priority: PRIORITY.call },
  ]);
}

/** A record in the user's notification list, without sending it anywhere. */
/** The account notices recorded this way (catalog kinds, @firstline/shared/notifications). */
export type InAppRecordKind = "account.telegram_connected" | "account.telegram_disconnected" | "account.sign_in_denied";

export async function recordInApp(userId: string, message: string, kind: InAppRecordKind): Promise<void> {
  try {
    await notificationService.send({
      type: "system_notification",
      message,
      recipientIds: [userId],
      subject: "Telegram",
      redirectTo: noticeLink(kind),
      external: false,
    });
  } catch (error) {
    console.error("[staff-bot] in-app record failed:", error);
  }
}
