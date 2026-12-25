// apps/web/lib/staff-bot/settings.ts
// Reading the staff bot's settings and whether it is running.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staffBotSettings, type StaffBotSettings } from "@/db/schema";
import type { StaffBotMode } from "@firstline/shared/staff-bot";
import { getOrgProfile } from "@/lib/org/profile";
import { apnsAvailable } from "@/lib/push/status";

/** The notifications server writes a heartbeat every 30 s. */
export const STAFF_BOT_ONLINE_WINDOW_MS = 2 * 60 * 1000;

export async function getStaffBotSettings(): Promise<StaffBotSettings | null> {
  const [row] = await db
    .select()
    .from(staffBotSettings)
    .where(eq(staffBotSettings.id, 1))
    .limit(1);
  return row ?? null;
}

/** The notifications server is running a staff bot right now. */
export function isStaffBotOnline(
  s: StaffBotSettings | null,
  now: Date = new Date(),
): boolean {
  if (!s?.botId || !s.botUsername || !s.botHeartbeatAt) return false;
  return now.getTime() - s.botHeartbeatAt.getTime() < STAFF_BOT_ONLINE_WINDOW_MS;
}

/** Switched on by an admin, and running. Staff can link only then. */
export function isStaffBotAvailable(s: StaffBotSettings | null): boolean {
  return !!s?.enabled && isStaffBotOnline(s);
}

/**
 * The routing mode, with the default for a bot that was never configured:
 * push first where Apple push works, otherwise the bot only. `apns` says whether
 * Apple push works; without it, the notifications server's column. Callers use
 * effectiveModeNow(), which asks lib/push (the push gateway when that is on).
 */
export function effectiveMode(
  s: StaffBotSettings | null,
  apns: boolean = !!s?.apnsConfigured,
): StaffBotMode {
  const mode = s?.mode;
  if (mode === "bot_only" || mode === "push_first" || mode === "both") return mode;
  return apns ? "push_first" : "bot_only";
}

function chosenMode(s: StaffBotSettings | null): StaffBotMode | null {
  const mode = s?.mode;
  return mode === "bot_only" || mode === "push_first" || mode === "both" ? mode : null;
}

/**
 * effectiveMode with Apple push as this server has it now: through the push gateway when
 * that path is on (switched on, a key, the last check passed), otherwise the column, as before
 * (apnsAvailable in lib/push/status.ts). Asks only when no mode was chosen.
 */
export async function effectiveModeNow(s: StaffBotSettings | null): Promise<StaffBotMode> {
  const chosen = chosenMode(s);
  if (chosen) return chosen;
  return effectiveMode(s, await apnsAvailable(s));
}

/**
 * The organization's display name for bot messages: the name in Organization
 * Profile. Servers that set a name in the staff bot settings before that
 * existed keep it until the profile has one. Drop
 * staff_bot_settings.org_display_name one release after this ships.
 */
export async function getOrgDisplayName(
  settings?: StaffBotSettings | null,
): Promise<string | null> {
  const profile = await getOrgProfile();
  if (profile.name?.trim()) return profile.name.trim();
  const s = settings === undefined ? await getStaffBotSettings() : settings;
  const name = s?.orgDisplayName?.trim();
  return name ? name : null;
}
