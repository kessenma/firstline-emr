// apps/web/lib/push/gateway.ts
// The one door for Apple push (docs/features/push-gateway/contract.md, "Web side").
// Nothing else in the web app calls a push service (guard.test.ts).
//
// Push goes through the push gateway when it is switched on and there is a key
// (pushGatewayConfig() in lib/push/config.ts): this server reads push_devices itself, sends
// tokens and text to POST <gateway>/v1/push, turns off tokens Apple calls dead, and retries
// what the gateway couldn't take, then hands it to the staff bot and tells admins
// (lib/push/sender.ts, plan D7c). When push is off, nothing is sent and nothing is reported
// as failed: the staff bot's routing (effectiveModeNow) already leaves push out.

import { isDemo } from "../demo/config";
import { publicServerHost } from "../org/serverUrl";
import { pushGatewayConfig } from "./config";
import type { AlertSendOptions } from "./sender";
import { gatewayRequest, postToGateway } from "./wire";

export type { AlertSendOptions } from "./sender";
/** The contract's name for the third argument of sendAlerts. */
export type { AlertSendOptions as AlertDeliveryOptions } from "./sender";

/** The gateway path's sender, loaded only when that path is used (it reads the database). */
async function gatewaySender() {
  return (await import("./runtime")).gatewaySender();
}

export interface AlertContent {
  title: string;
  body: string;
  /** Passed through to the app for routing a tap. */
  data?: Record<string, unknown>;
  collapseKey?: string;
  priority?: "high" | "normal";
  ttlMs?: number;
}

export interface AlertResult {
  sentUserIds: string[];
  failedUserIds: string[];
  deadTokens: number;
}

export type VoipCallEvent = "invite" | "cancel";

export interface VoipCallPushOptions {
  userId: string;
  callId: string;
  event: VoipCallEvent;
  callerId: string;
  callerName: string;
  /** For event="cancel": why the ring should stop. */
  reason?: "answered_elsewhere" | "declined" | "canceled" | "timeout";
}

export interface VoipPushResult {
  delivered: number;
  failed: number;
}

/**
 * Send one notice to each of `userIds`, on every alert device they have. `options` tells
 * the sender what the staff bot says if push can't deliver, and who was already told on
 * Telegram.
 *
 * Never throws: a push failure must not fail the action behind it.
 */
export async function sendAlerts(
  userIds: string[],
  content: AlertContent,
  options: AlertSendOptions = {},
): Promise<AlertResult> {
  const none: AlertResult = { sentUserIds: [], failedUserIds: [], deadTokens: 0 };
  // A demo server sends no push (docs/features/demo-mode-plan.md, D5).
  if (await isDemo()) return none;
  const config = await pushGatewayConfig();
  if (!config.active) return none;
  try {
    return await (await gatewaySender()).sendAlerts(userIds, content, options);
  } catch (error) {
    console.error("❌ Push through the gateway failed:", error instanceof Error ? error.message : "unknown error");
    return { ...none, failedUserIds: [...userIds] };
  }
}

/**
 * Send a PushKit VoIP push (a call ring, or the message that stops one). Resolves to a
 * delivery count rather than throwing, so a push failure degrades the call to "not
 * reachable" instead of failing the request. Never retried: a late ring is useless.
 * Push off: nothing sent, nothing reported as failed.
 *
 * Every field in the payload is a string (the contract's call data).
 */
export async function sendRing(opts: VoipCallPushOptions): Promise<VoipPushResult> {
  // A demo server rings nobody's phone (docs/features/demo-mode-plan.md, D5):
  // nothing sent, and nothing reported as failed.
  if (await isDemo()) return { delivered: 0, failed: 0 };
  const config = await pushGatewayConfig();
  if (!config.active) return { delivered: 0, failed: 0 };
  try {
    return await (await gatewaySender()).sendRing(opts.userId, ringPayload(opts));
  } catch (error) {
    console.error(
      `❌ VoIP push failed for user ${opts.userId} (call ${opts.callId}):`,
      error instanceof Error ? error.message : "unknown error",
    );
    return { delivered: 0, failed: 1 };
  }
}

function ringPayload(opts: VoipCallPushOptions): Record<string, string> {
  return {
    callId: opts.callId,
    event: opts.event,
    callerId: opts.callerId,
    callerName: opts.callerName,
    ...(opts.reason ? { reason: opts.reason } : {}),
  };
}

export interface TestAlertDevice {
  id: string;
  userId: string | null;
  platform: string;
  environment: string | null;
  token: string;
}

export type TestAlertResult =
  | { ok: true; result: unknown }
  | { ok: false; status: number; details: string };

/** What the test push answers while push is off (no request is made). */
export const PUSH_OFF_DETAILS = "iPhone push is off: turn it on under Notifications → iPhone Push";

/**
 * The admin dashboard's "send a test notification" for one device. The caller checks
 * the admin session and the demo guard.
 */
export async function sendTestAlert(device: TestAlertDevice): Promise<TestAlertResult> {
  const config = await pushGatewayConfig();
  if (!config.active || !config.key) return { ok: false, status: 503, details: PUSH_OFF_DETAILS };
  return sendTestAlertThroughGateway(device, config.url, config.key);
}

/** The test push through the gateway: one item, to this device only. */
async function sendTestAlertThroughGateway(
  device: TestAlertDevice,
  url: string,
  key: string,
): Promise<TestAlertResult> {
  if (device.platform !== "ios" && device.platform !== "android") {
    return { ok: false, status: 400, details: "Test pushes go to alert devices only" };
  }
  const outcome = await postToGateway(
    gatewayRequest([
      {
        token: device.token,
        environment: device.environment === "dev" ? "dev" : "prod",
        kind: "alert",
        platform: device.platform,
        alert: {
          title: "Test Notification",
          body: `This is a test notification sent from the admin dashboard at ${new Date().toLocaleString()}`,
          sound: "default",
        },
        data: { type: "test", device_id: device.id, timestamp: new Date().toISOString(), server: publicServerHost() },
      },
    ]),
    { url, key },
  );
  console.log(`📤 Test notification to device ${device.id} through the push gateway: ${outcome.kind}`);
  if (outcome.kind === "ok") {
    const [r] = outcome.results;
    if (r.status === "sent") return { ok: true, result: r };
    return { ok: false, status: 502, details: `The gateway answered ${r.status}${r.reason ? ` (${r.reason})` : ""}` };
  }
  if (outcome.kind === "unreachable") return { ok: false, status: 503, details: `The push gateway can't be reached (${outcome.detail})` };
  if (outcome.kind === "key") return { ok: false, status: outcome.status, details: "The push gateway refused this server's key" };
  if (outcome.kind === "apple_key") return { ok: false, status: 503, details: "The push gateway has no Apple key" };
  return { ok: false, status: outcome.status, details: outcome.detail || "The push gateway turned the request down" };
}
