// apps/web/lib/twoFactorResetPolicy.ts
// The organization setting for two-factor resets and the two-administrator
// requests (D12 in docs/features/two-factor-recovery-plan.md). The reset itself
// is adminResetTwoFactor in lib/recoveryCodes.ts; this file decides who may
// start it.
//
// - any_admin: POST /api/admin/POST/reset-two-factor resets at once.
// - two_admins: administrator A confirms who the person is and asks
//   (askForReset). Every other administrator is told in the app and, when
//   linked, in the staff bot. Administrator B approves (the reset happens then:
//   old second steps removed, sessions ended, a temporary code waits) or
//   declines. A or B then makes the temporary code within a day
//   (makeResetCode), which replaces the waiting one; it is shown once.
// - off: nobody resets it in the app; the server operator can run
//   `pnpm 2fa:reset <email>` (scripts/reset-two-factor.ts).
//
// Neither administrator may be the person, and A can't approve their own
// request. Every step is logged in user_profile_logs.
import { noticeLink, noticeLinks, noticePushType } from "@firstline/shared/notifications";
import bcrypt from "bcryptjs";
import { and, desc, eq, gt, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { db } from "@/db/connection";
import {
  admins,
  organizationProfile,
  twoFactorRecoveryCodes,
  twoFactorResetRequests,
  userProfileLogs,
  users,
  type TwoFactorResetRequest,
} from "@/db/schema";
import {
  TWO_FACTOR_RESETS_OFF,
  TWO_FACTOR_RESET_POLICY_LABELS,
  TWO_FACTOR_RESET_REQUEST_HOURS,
  canDecideRequest,
  canMakeResetCode,
  effectiveRequestStatus,
  formatRecoveryCode,
  isOpenRequest,
  normalizeRecoveryCode,
  twoFactorResetPolicyOrDefault,
  type TwoFactorResetCodeResult,
  type TwoFactorResetPerson,
  type TwoFactorResetPolicy,
  type TwoFactorResetRequestListItem,
  type TwoFactorResetRequestView,
} from "@firstline/shared/2fa";
import { adminResetTwoFactor, generateRecoveryCode } from "@/lib/recoveryCodes";
import { PROFILE_ID } from "@/lib/org/profileWrite";

const HOUR_MS = 60 * 60 * 1000;
const REQUEST_MS = TWO_FACTOR_RESET_REQUEST_HOURS * HOUR_MS;
const BCRYPT_ROUNDS = 10;

/** The admin section for a person, for notification links (web and phone). */
export function resetSectionPath(email: string): string {
  return noticeLinks.adminSection("password-reset", { email });
}

/** The setting, read fresh from the database (not the 60 s profile cache). */
export async function getTwoFactorResetPolicy(): Promise<TwoFactorResetPolicy> {
  const [row] = await db
    .select({ policy: organizationProfile.twoFactorResetPolicy })
    .from(organizationProfile)
    .where(eq(organizationProfile.id, PROFILE_ID))
    .limit(1);
  return twoFactorResetPolicyOrDefault(row?.policy);
}

export type PolicyResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

/** Thrown inside makeResetCode's transaction to undo it when no code is waiting. */
class NothingWaiting extends Error {}

const fail = (status: number, error: string): { ok: false; status: number; error: string } => ({
  ok: false,
  status,
  error,
});

// ---- Reading ---------------------------------------------------------------

async function names(ids: (string | null)[]): Promise<Map<string, TwoFactorResetPerson>> {
  const wanted = Array.from(new Set(ids.filter((id): id is string => !!id)));
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(inArray(users.id, wanted));
  return new Map(
    rows.map((u) => [
      u.id,
      { id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email },
    ]),
  );
}

function toView(
  row: TwoFactorResetRequest,
  viewerId: string,
  people: Map<string, TwoFactorResetPerson>,
  now: Date,
): TwoFactorResetRequestView {
  const decider = row.approvedBy ?? row.declinedBy;
  return {
    id: row.id,
    status: effectiveRequestStatus(row, now),
    requestedBy: row.requestedBy ? (people.get(row.requestedBy) ?? null) : null,
    decidedBy: decider ? (people.get(decider) ?? null) : null,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt.toISOString(),
    canDecide: canDecideRequest(row, viewerId, now),
    canMakeCode: canMakeResetCode(row, viewerId, now),
  };
}

/**
 * The person's latest request, if it is still open or ended within the last
 * day (so the card can say "declined by ..." or "expired"). Null otherwise.
 */
export async function latestRequestView(
  userId: string,
  viewerId: string,
  now: Date = new Date(),
): Promise<TwoFactorResetRequestView | null> {
  const [row] = await db
    .select()
    .from(twoFactorResetRequests)
    .where(eq(twoFactorResetRequests.userId, userId))
    .orderBy(desc(twoFactorResetRequests.createdAt))
    .limit(1);
  if (!row) return null;
  const endedAt =
    (row.status === "declined" || row.status === "used") && row.decidedAt
      ? row.decidedAt
      : row.expiresAt;
  if (!isOpenRequest(row, now) && now.getTime() - endedAt.getTime() > REQUEST_MS) return null;
  const people = await names([row.requestedBy, row.approvedBy, row.declinedBy]);
  return toView(row, viewerId, people, now);
}

/** Open requests (waiting, or approved and the code not made), newest first. */
export async function openRequests(
  viewerId: string,
  now: Date = new Date(),
): Promise<TwoFactorResetRequestListItem[]> {
  const rows = await db
    .select({
      request: twoFactorResetRequests,
      email: users.email,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(twoFactorResetRequests)
    .innerJoin(users, eq(users.id, twoFactorResetRequests.userId))
    .where(
      and(
        inArray(twoFactorResetRequests.status, ["pending", "approved"]),
        gt(twoFactorResetRequests.expiresAt, now),
      ),
    )
    .orderBy(desc(twoFactorResetRequests.createdAt))
    .limit(50);
  const people = await names(
    rows.flatMap((r) => [r.request.requestedBy, r.request.approvedBy, r.request.declinedBy]),
  );
  return rows.map((r) => ({
    ...toView(r.request, viewerId, people, now),
    user: {
      id: r.request.userId,
      name: [r.firstName, r.lastName].filter(Boolean).join(" ").trim() || r.email,
      email: r.email,
    },
  }));
}

// ---- Logging and telling people ---------------------------------------------

async function log(userId: string, changedBy: string, newValue: string, oldValue: unknown = null) {
  await db.insert(userProfileLogs).values({
    userId,
    changedBy,
    isAdminAction: true,
    changes: [{ field: "twoFactorReset", oldValue, newValue }],
  });
}

/** Administrators who can act: approved accounts, without `except`. */
export async function otherAdminIds(except: string[]): Promise<string[]> {
  const rows = await db
    .select({ userId: admins.userId })
    .from(admins)
    .innerJoin(users, eq(users.id, admins.userId))
    .where(eq(users.authorized, true));
  const skip = new Set(except);
  return Array.from(new Set(rows.map((r) => r.userId))).filter((id) => !skip.has(id));
}

/** In the app, and by push or staff bot when set up. Best effort. */
async function notify(input: {
  recipientIds: string[];
  title: string;
  message: string;
  kind: "two_factor_reset_request" | "two_factor_reset_decided";
  senderId: string;
  personEmail: string;
}): Promise<number> {
  if (input.recipientIds.length === 0) return 0;
  const kind = input.kind === "two_factor_reset_request" ? "admin.two_factor_reset_request" : "admin.two_factor_reset_decided";
  try {
    const { notificationService } = await import("@/lib/NotificationService");
    const result = await notificationService.send({
      type: "system_notification",
      title: input.title,
      subject: input.title,
      message: input.message,
      recipientIds: input.recipientIds,
      redirectTo: noticeLink(kind, { email: input.personEmail }),
      senderId: input.senderId,
      pushData: { type: noticePushType(kind) },
    });
    return result.totalCount;
  } catch (error) {
    console.error(
      "[2fa-reset] notice failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return 0;
  }
}

/** Tell the person (email, staff bot) that their two-factor sign-in was reset. Never throws. */
export async function tellPersonOfReset(userId: string, email: string): Promise<void> {
  try {
    const { sendTwoFactorResetEmail } = await import("@/utils/emails/two-factor-reset");
    await sendTwoFactorResetEmail(email).catch(() => undefined);
  } catch {
    // mail module unavailable: nothing to send
  }
  const { sendAccountNotice } = await import("@/lib/staff-bot/accountNotices");
  await sendAccountNotice(userId, "two_factor_reset");
}

async function personFor(userId: string) {
  const [person] = await db
    .select({ id: users.id, email: users.email, firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!person) return null;
  return {
    ...person,
    name: [person.firstName, person.lastName].filter(Boolean).join(" ").trim() || person.email,
  };
}

/** Requests past their time are marked expired, so "one open request" stays true. */
async function expireOld(userId: string, now: Date) {
  await db
    .update(twoFactorResetRequests)
    .set({ status: "expired" })
    .where(
      and(
        eq(twoFactorResetRequests.userId, userId),
        inArray(twoFactorResetRequests.status, ["pending", "approved"]),
        lte(twoFactorResetRequests.expiresAt, now),
      ),
    );
}

// ---- Steps -----------------------------------------------------------------

/** Administrator A asks for a reset (two_admins). */
export async function askForReset(input: {
  adminId: string;
  userId: string;
  now?: Date;
}): Promise<PolicyResult<{ request: TwoFactorResetRequestView; notified: number }>> {
  const now = input.now ?? new Date();
  const policy = await getTwoFactorResetPolicy();
  if (policy === "off") return fail(403, TWO_FACTOR_RESETS_OFF);
  if (policy !== "two_admins") {
    return fail(409, "This organization doesn't need a second administrator. Reset it directly.");
  }
  if (input.adminId === input.userId) {
    return fail(400, "You can't reset your own two-factor sign-in. Ask another administrator.");
  }
  const person = await personFor(input.userId);
  if (!person) return fail(404, "User not found");

  await expireOld(input.userId, now);
  const [open] = await db
    .select({ id: twoFactorResetRequests.id })
    .from(twoFactorResetRequests)
    .where(
      and(
        eq(twoFactorResetRequests.userId, input.userId),
        inArray(twoFactorResetRequests.status, ["pending", "approved"]),
      ),
    )
    .limit(1);
  if (open) return fail(409, "A reset for this person is already waiting.");

  const [row] = await db
    .insert(twoFactorResetRequests)
    .values({
      userId: input.userId,
      requestedBy: input.adminId,
      status: "pending",
      createdAt: now,
      expiresAt: new Date(now.getTime() + REQUEST_MS),
    })
    .returning();
  await log(
    input.userId,
    input.adminId,
    "Asked for a two-factor reset after confirming who the person is; waiting for a second administrator",
  );

  const asker = await personFor(input.adminId);
  const notified = await notify({
    recipientIds: await otherAdminIds([input.adminId, input.userId]),
    title: "A two-factor reset needs your approval",
    message:
      `${asker?.name ?? "An administrator"} asked to reset the two-factor sign-in of ${person.name}. ` +
      "Open Password & 2FA Reset to approve or decline.",
    kind: "two_factor_reset_request",
    senderId: input.adminId,
    personEmail: person.email,
  });

  const people = await names([row.requestedBy]);
  return { ok: true, value: { request: toView(row, input.adminId, people, now), notified } };
}

/**
 * Administrator B approves or declines. On approval the reset happens now:
 * old second steps stop working, every session ends, and a temporary code
 * waits (nobody knows it yet; makeResetCode replaces it with one to give out).
 */
export async function decideRequest(input: {
  adminId: string;
  requestId: string;
  approve: boolean;
  now?: Date;
}): Promise<PolicyResult<TwoFactorResetRequestView>> {
  const now = input.now ?? new Date();
  const policy = await getTwoFactorResetPolicy();
  if (policy === "off") return fail(403, TWO_FACTOR_RESETS_OFF);
  if (policy !== "two_admins") return fail(409, "The organization setting changed. Reset it directly.");

  const [row] = await db
    .select()
    .from(twoFactorResetRequests)
    .where(eq(twoFactorResetRequests.id, input.requestId))
    .limit(1);
  if (!row) return fail(404, "Request not found");
  if (input.adminId === row.userId) {
    return fail(403, "You can't approve a reset of your own two-factor sign-in.");
  }
  if (input.adminId === row.requestedBy) {
    return fail(403, "Another administrator has to approve your request.");
  }
  if (!canDecideRequest(row, input.adminId, now)) {
    return fail(409, "This request is no longer waiting.");
  }

  // Claim it, so two administrators deciding at once can't both act.
  const [claimed] = await db
    .update(twoFactorResetRequests)
    .set(
      input.approve
        ? {
            status: "approved",
            approvedBy: input.adminId,
            decidedAt: now,
            expiresAt: new Date(now.getTime() + REQUEST_MS),
          }
        : { status: "declined", declinedBy: input.adminId, decidedAt: now },
    )
    .where(
      and(
        eq(twoFactorResetRequests.id, row.id),
        eq(twoFactorResetRequests.status, "pending"),
        gt(twoFactorResetRequests.expiresAt, now),
        ne(twoFactorResetRequests.userId, input.adminId),
        or(isNull(twoFactorResetRequests.requestedBy), ne(twoFactorResetRequests.requestedBy, input.adminId)),
      ),
    )
    .returning();
  if (!claimed) return fail(409, "This request is no longer waiting.");

  const person = await personFor(row.userId);
  if (input.approve) {
    try {
      // The code made here is never shown; makeResetCode replaces it.
      await adminResetTwoFactor({ adminId: input.adminId, userId: row.userId, now });
    } catch (error) {
      await db
        .update(twoFactorResetRequests)
        .set({ status: "pending", approvedBy: null, decidedAt: null, expiresAt: row.expiresAt })
        .where(eq(twoFactorResetRequests.id, row.id));
      throw error;
    }
    await log(row.userId, input.adminId, "Approved the two-factor reset another administrator asked for");
    if (person) await tellPersonOfReset(person.id, person.email);
  } else {
    await log(row.userId, input.adminId, "Declined the two-factor reset another administrator asked for");
  }

  if (row.requestedBy && person) {
    const decider = await personFor(input.adminId);
    await notify({
      recipientIds: [row.requestedBy],
      title: input.approve ? "Your two-factor reset request was approved" : "Your two-factor reset request was declined",
      message: input.approve
        ? `${decider?.name ?? "An administrator"} approved the two-factor reset of ${person.name}. ` +
          `Make the temporary code in Password & 2FA Reset within ${TWO_FACTOR_RESET_REQUEST_HOURS} hours.`
        : `${decider?.name ?? "An administrator"} declined the two-factor reset of ${person.name}.`,
      kind: "two_factor_reset_decided",
      senderId: input.adminId,
      personEmail: person.email,
    });
  }

  const people = await names([claimed.requestedBy, claimed.approvedBy, claimed.declinedBy]);
  return { ok: true, value: toView(claimed, input.adminId, people, now) };
}

/**
 * A or B makes the temporary code after approval. It replaces the code the
 * approval left waiting and keeps its expiry; it is returned once.
 */
export async function makeResetCode(input: {
  adminId: string;
  requestId: string;
  now?: Date;
}): Promise<PolicyResult<TwoFactorResetCodeResult>> {
  const now = input.now ?? new Date();
  const policy = await getTwoFactorResetPolicy();
  if (policy === "off") return fail(403, TWO_FACTOR_RESETS_OFF);
  if (policy !== "two_admins") return fail(409, "The organization setting changed. Reset it directly.");

  const [row] = await db
    .select()
    .from(twoFactorResetRequests)
    .where(eq(twoFactorResetRequests.id, input.requestId))
    .limit(1);
  if (!row) return fail(404, "Request not found");
  if (!canMakeResetCode(row, input.adminId, now)) {
    return effectiveRequestStatus(row, now) === "approved"
      ? fail(403, "Only the administrator who asked or the one who approved can make the code.")
      : fail(409, "This request has no code to make. Ask again if it is still needed.");
  }

  const code = generateRecoveryCode();
  const codeHash = await bcrypt.hash(normalizeRecoveryCode(code), BCRYPT_ROUNDS);

  const expiresAt = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(twoFactorResetRequests)
      .set({ status: "used" })
      .where(
        and(
          eq(twoFactorResetRequests.id, row.id),
          eq(twoFactorResetRequests.status, "approved"),
          gt(twoFactorResetRequests.expiresAt, now),
        ),
      )
      .returning({ id: twoFactorResetRequests.id });
    if (!claimed) return null;
    const [waiting] = await tx
      .select({ id: twoFactorRecoveryCodes.id, expiresAt: twoFactorRecoveryCodes.expiresAt })
      .from(twoFactorRecoveryCodes)
      .where(
        and(
          eq(twoFactorRecoveryCodes.userId, row.userId),
          eq(twoFactorRecoveryCodes.kind, "admin_reset"),
          isNull(twoFactorRecoveryCodes.usedAt),
          gt(twoFactorRecoveryCodes.expiresAt, now),
        ),
      )
      .orderBy(desc(twoFactorRecoveryCodes.createdAt))
      .limit(1);
    // Nothing waiting (it expired): undo the claim.
    if (!waiting?.expiresAt) throw new NothingWaiting();
    await tx
      .update(twoFactorRecoveryCodes)
      .set({ codeHash, createdBy: input.adminId })
      .where(eq(twoFactorRecoveryCodes.id, waiting.id));
    await tx.insert(userProfileLogs).values({
      userId: row.userId,
      changedBy: input.adminId,
      isAdminAction: true,
      changes: [
        {
          field: "twoFactorReset",
          oldValue: null,
          newValue:
            "Made the temporary code after a second administrator approved; " +
            `works until ${waiting.expiresAt.toISOString()}`,
        },
      ],
    });
    return waiting.expiresAt;
  }).catch((error: unknown) => {
    if (error instanceof NothingWaiting) return null;
    throw error;
  });

  if (!expiresAt) return fail(409, "This request has no code to make. Ask again if it is still needed.");
  return { ok: true, value: { code: formatRecoveryCode(code), expiresAt: expiresAt.toISOString() } };
}

// ---- The setting itself ------------------------------------------------------

/**
 * Log a change of the setting on the administrator's own record, and tell
 * the other administrators. Best effort; never throws.
 */
export async function recordPolicyChange(input: {
  adminId: string;
  from: TwoFactorResetPolicy;
  to: TwoFactorResetPolicy;
}): Promise<void> {
  if (input.from === input.to) return;
  try {
    await db.insert(userProfileLogs).values({
      userId: input.adminId,
      changedBy: input.adminId,
      isAdminAction: true,
      changes: [{ field: "twoFactorResetPolicy", oldValue: input.from, newValue: input.to }],
    });
    const changer = await personFor(input.adminId);
    const { notificationService } = await import("@/lib/NotificationService");
    await notificationService.send({
      type: "system_notification",
      title: "Two-factor reset setting changed",
      subject: "Two-factor reset setting changed",
      message:
        `${changer?.name ?? "An administrator"} changed who may reset two-factor sign-in to: ` +
        `${TWO_FACTOR_RESET_POLICY_LABELS[input.to]}.`,
      recipientIds: await otherAdminIds([input.adminId]),
      redirectTo: noticeLink("admin.two_factor_policy_changed"),
      senderId: input.adminId,
    });
  } catch (error) {
    console.error(
      "[2fa-reset] policy change record failed:",
      error instanceof Error ? error.name : "unknown",
    );
  }
}

/**
 * After a reset made another way (the operator script), requests still open
 * for the person have nothing left to do: mark them expired. Returns how many.
 */
export async function closeOpenRequests(userId: string, now: Date = new Date()): Promise<number> {
  const closed = await db
    .update(twoFactorResetRequests)
    .set({ status: "expired", decidedAt: now })
    .where(
      and(
        eq(twoFactorResetRequests.userId, userId),
        inArray(twoFactorResetRequests.status, ["pending", "approved"]),
      ),
    )
    .returning({ id: twoFactorResetRequests.id });
  return closed.length;
}
