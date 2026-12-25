// apps/web/lib/push/gateway.ts
// The one door for Apple push (docs/features/push-gateway/contract.md, "Web side").
// Nothing else in the web app calls a push service (guard.test.ts).
//
// Today every push goes through the notifications server:
//   - alerts: POST /api/push/send-batch (it looks up devices and hands them to Gorush)
//   - call rings: POST /api/push/voip (it talks to Apple itself with apns2: Gorush can't
//     serve dev and prod tokens at once, and answers before Apple does, so a ring would
//     never learn that a token is dead)
// Both routes need the shared service key (requireServiceKey in
// apps/notifications-server/main.go).

import axios from "axios";
import { isDemo } from "../demo/config";
import { notificationsServerHeaders } from "../notificationsServer";
import { notificationsServerUrl } from "./config";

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
 * Send one notice to each of `userIds`, on every alert device they have.
 *
 * Never throws: a push failure must not fail the action behind it.
 */
export async function sendAlerts(userIds: string[], content: AlertContent): Promise<AlertResult> {
  const none: AlertResult = { sentUserIds: [], failedUserIds: [], deadTokens: 0 };
  // A demo server sends no push (docs/features/demo-mode-plan.md, D5).
  if (await isDemo()) return none;
  return sendAlertsThroughNotificationsServer(userIds, content);
}

async function sendAlertsThroughNotificationsServer(
  userIds: string[],
  content: AlertContent,
): Promise<AlertResult> {
  try {
    console.log(`📤 Sending push notifications to ${userIds.length} users:`, content.title);

    const notifications = userIds.map((userId) => ({
      user_id: userId,
      title: content.title,
      message: content.body,
      data: content.data || {},
    }));

    const response = await axios.post(
      `${notificationsServerUrl()}/api/push/send-batch`,
      notifications,
      { headers: notificationsServerHeaders() },
    );

    console.log(`✅ Sent push notifications to ${userIds.length} users`, response.data);
    return { sentUserIds: [...userIds], failedUserIds: [], deadTokens: 0 };
  } catch (error) {
    console.error("❌ Failed to send notifications to users:", error);
    // Don't throw - push notification failure shouldn't break the main flow
    return { sentUserIds: [], failedUserIds: [...userIds], deadTokens: 0 };
  }
}

/**
 * Send a PushKit VoIP push (a call ring, or the message that stops one). Resolves to a
 * delivery count rather than throwing, so a push failure degrades the call to "not
 * reachable" instead of failing the request. Never retried: a late ring is useless.
 *
 * Every field in the payload is a string: the notifications server decodes into
 * map[string]string and rejects anything else with a 400.
 */
export async function sendRing(opts: VoipCallPushOptions): Promise<VoipPushResult> {
  // A demo server rings nobody's phone (docs/features/demo-mode-plan.md, D5):
  // nothing sent, and nothing reported as failed.
  if (await isDemo()) return { delivered: 0, failed: 0 };
  return sendRingThroughNotificationsServer(opts);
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

async function sendRingThroughNotificationsServer(
  opts: VoipCallPushOptions,
): Promise<VoipPushResult> {
  try {
    const response = await axios.post(
      `${notificationsServerUrl()}/api/push/voip`,
      { user_id: opts.userId, payload: ringPayload(opts) },
      {
        headers: notificationsServerHeaders(),
        // A ring is worthless if it arrives late; fail fast and report
        // undeliverable rather than holding the initiate request open.
        timeout: 5000,
      },
    );

    return {
      delivered: Number(response.data?.delivered ?? 0),
      failed: Number(response.data?.failed ?? 0),
    };
  } catch (error) {
    console.error(
      `❌ VoIP push failed for user ${opts.userId} (call ${opts.callId}):`,
      error instanceof Error ? error.message : error,
    );
    return { delivered: 0, failed: 1 };
  }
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

/**
 * The admin dashboard's "send a test notification" for one device. The caller checks
 * the admin session and the demo guard.
 */
export async function sendTestAlert(device: TestAlertDevice): Promise<TestAlertResult> {
  const base = notificationsServerUrl();
  const notification = {
    user_id: device.userId,
    title: "Test Notification",
    message: `This is a test notification sent from the admin dashboard at ${new Date().toLocaleString()}`,
    data: {
      type: "test",
      device_id: device.id,
      timestamp: new Date().toISOString(),
    },
  };

  console.log(
    `📤 Sending test notification to device ${device.id} (${device.platform}, ${device.environment})`,
  );
  console.log(`   User: ${device.userId}`);
  console.log(`   Notifications server: ${base}`);

  const response = await fetch(`${base}/api/push/send`, {
    method: "POST",
    headers: notificationsServerHeaders(),
    body: JSON.stringify(notification),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "Unknown error");
    console.error(`❌ Notifications server error (${response.status}):`, errorText);
    return { ok: false, status: response.status, details: errorText };
  }
  return { ok: true, result: await response.json() };
}
