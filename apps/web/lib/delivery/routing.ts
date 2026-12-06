// apps/web/lib/delivery/routing.ts
// Which channel each person gets (D7 in docs/features/staff-bot-plan.md).
// Pure, so it can be tested without a database.
import type { StaffBotMode, StaffBotQuietHoursBehavior } from "@firstline/shared/staff-bot";

export interface RoutingInput {
  /** The staff bot is switched on. Off means Apple push only, as before. */
  botEnabled: boolean;
  mode: StaffBotMode;
  /** People whose settings allow a notice now. */
  sendIds: string[];
  /** People held back only by quiet hours. */
  quietIds: string[];
  /** People with an active Telegram link to the current bot. */
  linked: Set<string>;
  /** People with an active Apple (or Android) push device. Only used by push_first. */
  hasPushDevice: Set<string>;
  quietHoursBehavior: StaffBotQuietHoursBehavior;
}

export interface RoutingResult {
  push: string[];
  bot: string[];
  /** Telegram, without sound: quiet hours with the "silent" setting. */
  botSilent: string[];
}

export function routeChannels(i: RoutingInput): RoutingResult {
  if (!i.botEnabled) return { push: [...i.sendIds], bot: [], botSilent: [] };

  const push: string[] = [];
  const bot: string[] = [];
  for (const id of i.sendIds) {
    const linked = i.linked.has(id);
    switch (i.mode) {
      case "bot_only":
        // Apple push can't reach the App Store app from this server.
        if (linked) bot.push(id);
        break;
      case "both":
        push.push(id);
        if (linked) bot.push(id);
        break;
      case "push_first":
        if (i.hasPushDevice.has(id) || !linked) push.push(id);
        else bot.push(id);
        break;
    }
  }

  const botSilent =
    i.quietHoursBehavior === "silent" ? i.quietIds.filter((id) => i.linked.has(id)) : [];
  return { push, bot, botSilent };
}
