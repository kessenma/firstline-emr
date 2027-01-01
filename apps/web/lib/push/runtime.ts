// apps/web/lib/push/runtime.ts
// The real things GatewaySender works with: push_devices, the staff bot, admin notices,
// timers. One sender per web process, so the retry queue, the "known down" flag and the
// admin-notice hour are shared by every request (plan D7c: in memory is enough).
import { noticeLink } from "@firstline/shared/notifications";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { pushDevices } from "@/db/schema";
import { enqueueStaffBotNotice, linkedUserIds, type StaffBotNotice } from "../delivery/staffBot";
import { getStaffBotSettings } from "../staff-bot/settings";
import { pushGatewayConfig } from "./config";
import { GatewaySender, PROBLEM_MESSAGES, type PushProblem, type SenderDeps } from "./sender";
import { postToGateway, type DeviceRow, type GatewayRequest, type PostOutcome } from "./wire";

async function devices(userIds: string[], kind: "alert" | "voip"): Promise<DeviceRow[]> {
  if (userIds.length === 0) return [];
  const platforms: DeviceRow["platform"][] = kind === "alert" ? ["ios", "android"] : ["ios_voip"];
  const rows = await db
    .select({
      id: pushDevices.id,
      userId: pushDevices.userId,
      token: pushDevices.token,
      platform: pushDevices.platform,
      environment: pushDevices.environment,
    })
    .from(pushDevices)
    .where(
      and(
        inArray(pushDevices.userId, userIds),
        eq(pushDevices.isActive, true),
        inArray(pushDevices.platform, platforms),
      ),
    );
  return rows.flatMap((r) => (r.userId ? [{ ...r, userId: r.userId }] : []));
}

/** As voip.go did for rings: every row with that token is turned off. */
async function deactivate(tokens: string[]): Promise<number> {
  if (tokens.length === 0) return 0;
  const changed = await db
    .update(pushDevices)
    .set({ isActive: false, updatedAt: new Date() })
    .where(and(inArray(pushDevices.token, tokens), eq(pushDevices.isActive, true)))
    .returning({ id: pushDevices.id });
  return changed.length;
}

async function botReachable(userIds: string[]): Promise<Set<string>> {
  const settings = await getStaffBotSettings();
  if (!settings?.enabled) return new Set();
  return linkedUserIds(userIds, settings);
}

async function sendByBot(userIds: string[], notice: StaffBotNotice): Promise<string[]> {
  const settings = await getStaffBotSettings();
  if (!settings?.enabled || userIds.length === 0) return [];
  return enqueueStaffBotNotice(notice, settings, userIds);
}

/**
 * In-app only (external: false): a notice about push must not itself wait on push. The
 * same path as other admin notices (notifyAdminsOfNewSignup → sendToAdmins). Loaded
 * lazily: NotificationService imports lib/delivery, which imports this folder.
 */
async function notifyAdmins(problem: PushProblem): Promise<void> {
  // The admin card shows the last problem too (lib/push/settings.ts).
  try {
    const { writePushSettings } = await import("./settings");
    await writePushSettings({
      lastProblem: problem,
      lastProblemDetail: PROBLEM_MESSAGES[problem].slice(0, 200),
      lastProblemAt: new Date(),
    });
  } catch {
    // The in-app notice below still goes out.
  }
  const { notificationService } = await import("../NotificationService");
  await notificationService.sendToAdmins({
    type: "system_notification",
    title: "iPhone push problem",
    subject: "iPhone push problem",
    message: PROBLEM_MESSAGES[problem],
    redirectTo: noticeLink("admin.push_problem"),
    external: false,
  });
}

async function post(body: GatewayRequest): Promise<PostOutcome> {
  const cfg = await pushGatewayConfig();
  if (!cfg.key) return { kind: "key", status: 0 };
  return postToGateway(body, { url: cfg.url, key: cfg.key });
}

export const realSenderDeps: SenderDeps = {
  post,
  devices,
  deactivate,
  botReachable,
  sendByBot,
  notifyAdmins,
  now: () => Date.now(),
  setTimer: (fn, ms) => {
    const t = setTimeout(fn, ms);
    // A waiting retry never keeps a script or test process alive.
    (t as { unref?: () => void }).unref?.();
  },
  log: (m) => console.warn(`[push] ${m}`),
};

let sender: GatewaySender | null = null;

export function gatewaySender(): GatewaySender {
  sender ??= new GatewaySender(realSenderDeps);
  return sender;
}

/** Tests: use this sender (or a fresh real one with null). */
export function setGatewaySenderForTests(s: GatewaySender | null): void {
  sender = s;
}
