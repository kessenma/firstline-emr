// apps/web/lib/staff-bot/settings.ts
// Reading the staff bot's settings and whether it is running.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staffBotSettings, type StaffBotSettings } from "@/db/schema";
import type { StaffBotMode } from "@firstline/shared/staff-bot";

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
 * push first where Apple push works, otherwise the bot only.
 */
export function effectiveMode(s: StaffBotSettings | null): StaffBotMode {
  const mode = s?.mode;
  if (mode === "bot_only" || mode === "push_first" || mode === "both") return mode;
  return s?.apnsConfigured ? "push_first" : "bot_only";
}

/**
 * The organization's display name for bot messages.
 *
 * The one place it is read from: when the organization / branding settings
 * exist, change this function and drop staff_bot_settings.org_display_name.
 */
export async function getOrgDisplayName(
  settings?: StaffBotSettings | null,
): Promise<string | null> {
  const s = settings === undefined ? await getStaffBotSettings() : settings;
  const name = s?.orgDisplayName?.trim();
  return name ? name : null;
}
