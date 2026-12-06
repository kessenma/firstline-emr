// apps/web/lib/staff-bot/callRouting.ts
// Who hears about a call on Telegram. Pure, so it's testable without a database.
import type { StaffBotMode } from "@firstline/shared/staff-bot";

export type CalleeDelivery = "ringing" | "notified" | "unreachable";

/**
 * Who gets a Telegram call notice. Pure.
 *   bot_only, both: everyone linked whose settings allow calls
 *   push_first:     only those the app can't ring
 */
export function callNoticeTargets(i: {
  mode: StaffBotMode;
  callees: Array<{ id: string; notificationsAllowed: boolean; hasVoipDevice: boolean }>;
  linked: Set<string>;
}): string[] {
  return i.callees
    .filter((c) => c.notificationsAllowed && i.linked.has(c.id))
    .filter((c) => i.mode !== "push_first" || !c.hasVoipDevice)
    .map((c) => c.id);
}

/** Per callee: will the app ring, will Telegram tell them, or neither. Pure. */
export function calleeDelivery(
  c: { id: string; notificationsAllowed: boolean; hasVoipDevice: boolean },
  telegram: Set<string>,
): CalleeDelivery {
  if (c.notificationsAllowed && c.hasVoipDevice) return "ringing";
  if (telegram.has(c.id)) return "notified";
  return "unreachable";
}

