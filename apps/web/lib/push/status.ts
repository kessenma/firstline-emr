// apps/web/lib/push/status.ts
// Every health or status read of the push services and the notifications server
// (docs/features/push-gateway/contract.md, "Web side"). Routes and admin checks call these
// instead of naming the services' addresses themselves (guard.test.ts).
import type { StaffBotSettings } from "@/db/schema";
import { notificationsServerHeaders } from "../notificationsServer";
import { botsServerUrl, gorushUrl } from "./config";

export { pushEnvPresence } from "./config";

/** The notifications server's address, for messages to admins. */
export function botsServerAddress(): string {
  return botsServerUrl();
}

/** GET /health on the notifications server. Throws when it can't be reached. */
export function fetchBotsServerHealth(init: RequestInit = {}): Promise<Response> {
  return fetch(`${botsServerUrl()}/health`, init);
}

/** True when the notifications server answers its health check in time. */
export async function botsServerUp(timeoutMs = 3000): Promise<boolean> {
  try {
    const res = await fetchBotsServerHealth({ cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

/** The notifications server's push counters (GET /api/push/stats). Throws when unreachable. */
export function fetchPushStats(init: RequestInit = {}): Promise<Response> {
  return fetch(`${botsServerUrl()}/api/push/stats`, {
    method: "GET",
    headers: notificationsServerHeaders(),
    ...init,
  });
}

/** Gorush's address, for messages to admins. */
export function gorushAddress(): string {
  return gorushUrl();
}

/** A GET on Gorush (`/healthz`, `/api/config`). Throws when it can't be reached. */
export function fetchGorush(path: "/healthz" | "/api/config", init: RequestInit = {}): Promise<Response> {
  return fetch(`${gorushUrl()}${path}`, init);
}

/**
 * Whether this server can send Apple push, as /api/server-info tells the app.
 * Written by the staff bot on each heartbeat (`staff_bot_settings.apns_configured`).
 */
export async function apnsAvailable(staffBot: StaffBotSettings | null): Promise<boolean> {
  return !!staffBot?.apnsConfigured;
}
