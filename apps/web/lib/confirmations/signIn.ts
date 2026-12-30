// apps/web/lib/confirmations/signIn.ts
//
// Approving a sign-in in the staff Telegram bot (organization sign-in plan,
// D6 and D7). The web app creates and decides every confirmation; the
// telegram-bots container sends the message and relays taps.

import { createHash, randomUUID } from "node:crypto";
import { and, count, eq, gt } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { db } from "@/db";
import { staffBotLinks, staffConfirmations, type StaffConfirmation } from "@/db/schema";
import { staffBotText } from "@firstline/shared/staff-bot";
import { enqueueStaffBotMessages, PRIORITY } from "@/lib/staff-bot/outbox";
import { getOrgDisplayName, getStaffBotSettings, isStaffBotOnline } from "@/lib/staff-bot/settings";
import { recordInApp } from "@/lib/staff-bot/linking";
import { getServerBaseUrl, serverHostLabel } from "@/lib/org/serverUrl";
import {
  callbackData,
  decide,
  deviceLabel,
  newMatchNumber,
  parseCallbackData,
  pickChoices,
  SIGN_IN_RATE_LIMIT,
  SIGN_IN_TTL_MS,
  type ConfirmationStatus,
  type SignInPlatform,
} from "./rules";

const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

export class ConfirmationError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/**
 * Whether this person can approve sign-ins in Telegram right now: the bot is
 * on and running, the admin allows it, and their link is active.
 */
export async function telegramSignInAvailable(userId: string): Promise<boolean> {
  try {
    const s = await getStaffBotSettings();
    if (!s?.enabled || !s.signInApproval || !isStaffBotOnline(s)) return false;
    const [link] = await db
      .select({ status: staffBotLinks.status })
      .from(staffBotLinks)
      .where(eq(staffBotLinks.userId, userId))
      .limit(1);
    return link?.status === "active";
  } catch (error) {
    console.error("[confirmations] availability check failed:", error);
    return false;
  }
}

/** Edit a confirmation's Telegram message (removes its buttons). */
async function editMessage(row: Pick<StaffConfirmation, "userId" | "deliveryId">, text: string) {
  if (!row.deliveryId) return;
  try {
    await enqueueStaffBotMessages([
      {
        userId: row.userId,
        kind: "sign_in",
        text,
        action: "edit",
        targetDeliveryId: row.deliveryId,
        priority: PRIORITY.call,
        ttlMs: 60 * 60 * 1000,
      },
    ]);
  } catch (error) {
    console.error("[confirmations] edit enqueue failed:", error);
  }
}

export interface StartedConfirmation {
  confirmationId: string;
  matchNumber: number;
  expiresAt: string;
}

export async function startSignInConfirmation(input: {
  userId: string;
  loginToken: string;
  platform: SignInPlatform;
}): Promise<StartedConfirmation> {
  const { userId, loginToken, platform } = input;
  if (!(await telegramSignInAvailable(userId))) {
    throw new ConfirmationError("Approving in Telegram isn't available right now.", 409);
  }

  const since = new Date(Date.now() - SIGN_IN_RATE_LIMIT.windowMs);
  const [recent] = await db
    .select({ n: count() })
    .from(staffConfirmations)
    .where(
      and(
        eq(staffConfirmations.userId, userId),
        eq(staffConfirmations.kind, "sign_in"),
        gt(staffConfirmations.createdAt, since),
      ),
    );
  if ((recent?.n ?? 0) >= SIGN_IN_RATE_LIMIT.max) {
    throw new ConfirmationError(
      "Too many sign-in requests. Wait a few minutes, or use your authenticator app.",
      429,
    );
  }

  // A new request replaces any open one.
  const replaced = await db
    .update(staffConfirmations)
    .set({ status: "cancelled", decidedAt: new Date(), decidedVia: "cancelled" })
    .where(
      and(
        eq(staffConfirmations.userId, userId),
        eq(staffConfirmations.kind, "sign_in"),
        eq(staffConfirmations.status, "pending"),
      ),
    )
    .returning({ userId: staffConfirmations.userId, deliveryId: staffConfirmations.deliveryId });
  for (const r of replaced) await editMessage(r, staffBotText.signInReplaced());

  const id = randomUUID();
  const deliveryId = randomUUID();
  const matchNumber = newMatchNumber();
  const choices = pickChoices(matchNumber);
  const expiresAt = new Date(Date.now() + SIGN_IN_TTL_MS);
  const host = serverHostLabel(getServerBaseUrl());
  const device = deviceLabel(platform);

  await db.insert(staffConfirmations).values({
    id,
    userId,
    kind: "sign_in",
    matchNumber,
    choices,
    context: { platform, device, serverHost: host },
    loginTokenHash: hashToken(loginToken),
    deliveryId,
    expiresAt,
  });

  const org = await getOrgDisplayName();
  await enqueueStaffBotMessages([
    {
      id: deliveryId,
      userId,
      kind: "sign_in",
      text: staffBotText.signInRequest({ org, device, host }),
      priority: PRIORITY.call,
      ttlMs: SIGN_IN_TTL_MS,
      callbackButtons: [
        choices.map((n) => ({ text: String(n), data: callbackData(id, n) })),
        [{ text: staffBotText.signInNotMe(), data: callbackData(id, "no") }],
      ],
    },
  ]);

  return { confirmationId: id, matchNumber, expiresAt: expiresAt.toISOString() };
}

export interface ConfirmationStatusResult {
  status: ConfirmationStatus;
  reason?: string | null;
  /** Set once, when an approval is collected: finishes sign-in like a passkey token. */
  token?: string;
}

/**
 * The state of a sign-in confirmation, for the device that started it (the
 * same loginToken). An approval is handed out once, as a short-lived token.
 */
export async function signInConfirmationStatus(input: {
  confirmationId: string;
  loginToken: string;
  user: { id: string; email: string };
}): Promise<ConfirmationStatusResult> {
  const [row] = await db
    .select()
    .from(staffConfirmations)
    .where(
      and(
        eq(staffConfirmations.id, input.confirmationId),
        eq(staffConfirmations.userId, input.user.id),
        eq(staffConfirmations.kind, "sign_in"),
      ),
    )
    .limit(1);
  if (!row || row.loginTokenHash !== hashToken(input.loginToken)) {
    throw new ConfirmationError("Unknown sign-in request.", 404);
  }

  if (row.status === "pending" && row.expiresAt.getTime() <= Date.now()) {
    const expired = await db
      .update(staffConfirmations)
      .set({ status: "expired", decidedAt: new Date(), decidedVia: "expired" })
      .where(and(eq(staffConfirmations.id, row.id), eq(staffConfirmations.status, "pending")))
      .returning({ id: staffConfirmations.id });
    if (expired.length > 0) await editMessage(row, staffBotText.signInExpired());
    return { status: "expired" };
  }

  if (row.status === "approved") {
    const used = await db
      .update(staffConfirmations)
      .set({ status: "used" })
      .where(and(eq(staffConfirmations.id, row.id), eq(staffConfirmations.status, "approved")))
      .returning({ id: staffConfirmations.id });
    if (used.length === 0) return { status: "used" };
    const token = jwt.sign(
      {
        userId: input.user.id,
        email: input.user.email,
        credentialId: `telegram:${row.id}`,
        authMethod: "telegram",
      },
      JWT_SECRET,
      { expiresIn: "5m" },
    );
    return { status: "approved", token };
  }

  return { status: row.status as ConfirmationStatus, reason: row.reason };
}

export interface TelegramAnswer {
  /** Pop-up text for the tap. */
  answer: string;
  /** New message text (buttons removed), or null to leave it. */
  editText: string | null;
}

function closedText(status: ConfirmationStatus): string | null {
  if (status === "expired") return staffBotText.signInExpired();
  if (status === "cancelled") return staffBotText.signInReplaced();
  return null;
}

/** A tap on a confirmation button, relayed by the telegram-bots container. */
export async function decideFromTelegram(input: {
  data: string;
  telegramUserId: number;
}): Promise<TelegramAnswer> {
  const closed: TelegramAnswer = { answer: staffBotText.answerExpired(), editText: null };
  const parsed = parseCallbackData(input.data);
  if (!parsed) return closed;

  const [row] = await db
    .select()
    .from(staffConfirmations)
    .where(eq(staffConfirmations.id, parsed.id))
    .limit(1);
  if (!row) return closed;

  // Only the Telegram account linked to this person can answer.
  const [link] = await db
    .select({ telegramUserId: staffBotLinks.telegramUserId, status: staffBotLinks.status })
    .from(staffBotLinks)
    .where(eq(staffBotLinks.userId, row.userId))
    .limit(1);
  if (!link || link.telegramUserId !== input.telegramUserId || link.status !== "active") {
    return closed;
  }

  const d = decide(
    {
      status: row.status as ConfirmationStatus,
      expiresAt: row.expiresAt,
      matchNumber: row.matchNumber,
      choices: row.choices,
    },
    parsed.choice,
  );
  const device = row.context?.device ?? "a device";

  if (d.outcome === "closed") return { answer: staffBotText.answerExpired(), editText: closedText(d.status) };

  const next =
    d.outcome === "approved"
      ? { status: "approved", reason: null }
      : d.outcome === "expired"
        ? { status: "expired", reason: null }
        : { status: "denied", reason: d.reason };
  const updated = await db
    .update(staffConfirmations)
    .set({
      status: next.status,
      reason: next.reason,
      decidedAt: new Date(),
      decidedVia: d.outcome === "expired" ? "expired" : "telegram",
    })
    .where(and(eq(staffConfirmations.id, row.id), eq(staffConfirmations.status, "pending")))
    .returning({ id: staffConfirmations.id });
  if (updated.length === 0) return closed; // decided by a tap a moment earlier

  if (d.outcome === "approved") {
    return { answer: staffBotText.answerApproved(), editText: staffBotText.signInApproved({ device }) };
  }
  if (d.outcome === "expired") {
    return { answer: staffBotText.answerExpired(), editText: staffBotText.signInExpired() };
  }
  if (d.reason === "not_me") {
    await recordInApp(
      row.userId,
      `A sign-in on ${device} was denied in Telegram (Not me). If it wasn't you, change your password.`,
      "account.sign_in_denied",
    );
    return { answer: staffBotText.answerDenied(), editText: staffBotText.signInDeniedNotMe() };
  }
  return { answer: staffBotText.answerDenied(), editText: staffBotText.signInWrongNumber() };
}

/** Cancel open sign-in requests, e.g. when an admin switches the method off. */
export async function cancelOpenSignInConfirmations(): Promise<number> {
  const rows = await db
    .update(staffConfirmations)
    .set({ status: "cancelled", decidedAt: new Date(), decidedVia: "cancelled" })
    .where(and(eq(staffConfirmations.kind, "sign_in"), eq(staffConfirmations.status, "pending")))
    .returning({ userId: staffConfirmations.userId, deliveryId: staffConfirmations.deliveryId });
  for (const r of rows) await editMessage(r, staffBotText.signInCancelled());
  return rows.length;
}
