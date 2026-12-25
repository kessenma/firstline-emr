// apps/web/lib/staff-bot/calls.ts
// Staff calls and the Telegram bot (Phase 6 in docs/features/staff-bot-plan.md).
//
// Telegram can't ring a phone, and incoming calls in the app need Apple VoIP
// push. So for someone the app can't ring, the bot says "Incoming call from …"
// straight away, and once the call ends edits that message to what happened
// ("Missed call from …"), so there's one message per call, not two.
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { notificationDeliveries } from "@/db/schema";
import {
  renderStaffBotNotice,
  STAFF_BOT_BUTTON_LABEL,
  type StaffBotDetailLevel,
  type StaffBotMode,
} from "@firstline/shared/staff-bot";
import { displayName, linkedUserIds, publicBaseUrl } from "@/lib/delivery/staffBot";
import { effectiveModeNow, getStaffBotSettings, isStaffBotAvailable } from "./settings";
import { DEFAULT_TTL_MS, enqueueStaffBotMessages, PRIORITY } from "./outbox";
import { randomUUID } from "crypto";
export { callNoticeTargets, calleeDelivery, type CalleeDelivery } from "./callRouting";

/** Linked callees, when calls go to Telegram at all on this server. */
export async function callBotLinked(calleeIds: string[]): Promise<{
  mode: StaffBotMode;
  linked: Set<string>;
} | null> {
  try {
    const s = await getStaffBotSettings();
    if (!s || !isStaffBotAvailable(s) || !s.callsEnabled) return null;
    return { mode: await effectiveModeNow(s), linked: await linkedUserIds(calleeIds, s) };
  } catch (error) {
    console.error("[staff-bot] call lookup failed:", error);
    return null;
  }
}

const CALL_FOOTER = "Open the app to call back.";

/** Calls involve no patient, so "full" says the same as "standard". */
function callLevel(level: string | null | undefined): StaffBotDetailLevel {
  return level === "standard" || level === "full" ? "standard" : "minimal";
}

/** Queue "Incoming call from …" for `userIds`. Never throws. */
export async function sendCallInvites(opts: {
  callId: string;
  callerId: string;
  userIds: string[];
}): Promise<void> {
  if (opts.userIds.length === 0) return;
  try {
    const s = await getStaffBotSettings();
    if (!s) return;
    const text = renderStaffBotNotice({
      key: "call",
      level: callLevel(s.detailLevel),
      title: "Incoming call",
      body: "",
      senderName: await displayName(opts.callerId),
    });
    const base = publicBaseUrl();
    await enqueueStaffBotMessages(
      opts.userIds.map((userId) => {
        const id = randomUUID();
        return {
          id,
          userId,
          kind: "call_invite",
          text: `${text}\n${CALL_FOOTER}`,
          dedupeKey: `call:${opts.callId}:${userId}`,
          collapseKey: `call:${opts.callId}`,
          priority: PRIORITY.call,
          ttlMs: DEFAULT_TTL_MS.call_invite,
          buttonUrl: base ? `${base}/go/${id}` : null,
          buttonLabel: STAFF_BOT_BUTTON_LABEL,
          targetPath: "/messages",
        };
      }),
    );
  } catch (error) {
    console.error("[staff-bot] call invites failed:", error);
  }
}

export type CallOutcomeForCallee = "missed" | "answered" | "declined" | "ended";

const OUTCOME_KEY: Record<CallOutcomeForCallee, string> = {
  missed: "missed_call",
  answered: "call_answered",
  declined: "call_declined",
  ended: "call_ended",
};

/**
 * The call is over: correct each Telegram call notice. A notice still waiting
 * is dropped; one already sent is edited. Returns the callees whose notice was
 * (or will be) edited, so the separate missed-call notice can skip Telegram
 * for them. Never throws.
 */
export async function settleCallInvites(opts: {
  callId: string;
  callerId: string;
  outcomes: Map<string, CallOutcomeForCallee>;
}): Promise<Set<string>> {
  const edited = new Set<string>();
  try {
    const invites = await db
      .select({
        id: notificationDeliveries.id,
        userId: notificationDeliveries.userId,
        status: notificationDeliveries.status,
        buttonUrl: notificationDeliveries.buttonUrl,
      })
      .from(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.kind, "call_invite"),
          eq(notificationDeliveries.collapseKey, `call:${opts.callId}`),
        ),
      );
    if (invites.length === 0) return edited;

    // Not sent yet: don't send it at all. (The missed-call notice still goes.)
    const waiting = invites.filter((i) => i.status === "pending").map((i) => i.id);
    if (waiting.length > 0) {
      await db
        .update(notificationDeliveries)
        .set({ status: "dropped", dropReason: "superseded", text: null })
        .where(
          and(
            inArray(notificationDeliveries.id, waiting),
            eq(notificationDeliveries.status, "pending"),
          ),
        );
    }

    const s = await getStaffBotSettings();
    const level = callLevel(s?.detailLevel);
    const senderName = await displayName(opts.callerId);
    const sentOrSending = invites.filter((i) => i.status === "sent" || i.status === "sending");
    await enqueueStaffBotMessages(
      sentOrSending.map((i) => {
        const outcome = opts.outcomes.get(i.userId) ?? "ended";
        edited.add(i.userId);
        return {
          userId: i.userId,
          kind: "call_update",
          text: renderStaffBotNotice({
            key: OUTCOME_KEY[outcome],
            level,
            title: "",
            body: "",
            senderName,
          }),
          action: "edit" as const,
          targetDeliveryId: i.id,
          dedupeKey: `call:${opts.callId}:${i.userId}:edit`,
          priority: PRIORITY.call,
          // Keep the Open button; the edit replaces the whole message.
          buttonUrl: i.buttonUrl,
          buttonLabel: i.buttonUrl ? STAFF_BOT_BUTTON_LABEL : null,
          targetPath: "/messages",
          // Telegram lets bots edit for 48 hours; the call ended moments ago.
          ttlMs: 60 * 60 * 1000,
        };
      }),
    );
  } catch (error) {
    console.error("[staff-bot] settling call invites failed:", error);
  }
  return edited;
}
