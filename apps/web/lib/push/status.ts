// apps/web/lib/push/status.ts
// Every health or status read of the push services and the notifications server
// (docs/features/push-gateway/contract.md, "Web side"). Routes and admin checks call these
// instead of naming the services' addresses themselves (guard.test.ts).
import type { StaffBotSettings } from "@/db/schema";
import { notificationsServerHeaders } from "../notificationsServer";
import { botsServerUrl, gorushUrl, pushGatewayConfig, type PushGatewayConfig } from "./config";
import { GATEWAY_TIMEOUT_MS } from "./wire";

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

/** How long a gateway check is trusted (plan Phase 2: cached, 5 minutes). */
export const GATEWAY_CHECK_TTL_MS = 5 * 60 * 1000;

export interface GatewayCheck {
  /** GET /v1/whoami took this server's key. */
  keyAccepted: boolean;
  /** GET /health says the gateway has its Apple key (null: no answer). */
  appleKey: boolean | null;
  checkedAt: number;
}

/** GET /health on the push gateway. Throws when it can't be reached. */
export function fetchGatewayHealth(config: Pick<PushGatewayConfig, "url">, init: RequestInit = {}): Promise<Response> {
  return fetch(`${config.url}/health`, { signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS), ...init });
}

/** GET /v1/whoami with this server's key. Throws when it can't be reached. */
export function fetchGatewayWhoami(config: Pick<PushGatewayConfig, "url" | "key">, init: RequestInit = {}): Promise<Response> {
  return fetch(`${config.url}/v1/whoami`, {
    headers: { Authorization: `Bearer ${config.key ?? ""}` },
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    ...init,
  });
}

/** Asks the gateway now: is the key good, and does it have its Apple key. */
export async function checkGateway(config: PushGatewayConfig, now: number = Date.now()): Promise<GatewayCheck> {
  const [whoami, health] = await Promise.allSettled([fetchGatewayWhoami(config), fetchGatewayHealth(config)]);
  const keyAccepted = whoami.status === "fulfilled" && whoami.value.status === 200;
  let appleKey: boolean | null = null;
  if (health.status === "fulfilled" && health.value.ok) {
    const body = (await health.value.json().catch(() => null)) as { apple_key?: unknown } | null;
    if (typeof body?.apple_key === "boolean") appleKey = body.apple_key;
  }
  return { keyAccepted, appleKey, checkedAt: now };
}

let lastCheck: { key: string; check: GatewayCheck } | null = null;
let checking: Promise<GatewayCheck> | null = null;

/**
 * The last gateway check, at most 5 minutes old. The first call waits for the answer (5 s
 * at most); later ones get the cached answer and refresh it in the background when old.
 */
export async function cachedGatewayCheck(config: PushGatewayConfig, now: number = Date.now()): Promise<GatewayCheck> {
  const cacheKey = `${config.url} ${config.key ?? ""}`;
  const fresh = lastCheck && lastCheck.key === cacheKey ? lastCheck.check : null;
  if (fresh && now - fresh.checkedAt < GATEWAY_CHECK_TTL_MS) return fresh;

  checking ??= checkGateway(config, now)
    .then((check) => {
      lastCheck = { key: cacheKey, check };
      return check;
    })
    .finally(() => {
      checking = null;
    });
  return fresh ?? checking;
}

/**
 * Ask the gateway now (the admin card's Check button, and after registering), remember the
 * answer for server-info, and store it for the card. Never throws.
 */
export async function checkGatewayNow(now: number = Date.now()): Promise<GatewayCheck & { detail: string }> {
  const config = await pushGatewayConfig();
  let check: GatewayCheck = { keyAccepted: false, appleKey: null, checkedAt: now };
  if (config.key) {
    try {
      check = await checkGateway(config, now);
    } catch {
      // stays "not accepted"
    }
  }
  const detail = !config.key
    ? "No key yet."
    : !check.keyAccepted
      ? check.appleKey === null
        ? "The push gateway can't be reached, or refused this server's key."
        : "The push gateway refused this server's key."
      : check.appleKey === false
        ? "The push gateway has no Apple key."
        : "The push gateway accepts this server's key.";
  lastCheck = { key: `${config.url} ${config.key ?? ""}`, check };
  try {
    const { writePushSettings } = await import("./settings");
    await writePushSettings({
      lastCheckAt: new Date(now),
      lastCheckOk: check.keyAccepted && check.appleKey !== false,
      lastCheckDetail: detail,
    });
  } catch {
    // The card shows the answer from this call anyway.
  }
  return { ...check, detail };
}

/** Tests: forget the cached gateway check. */
export function resetGatewayCheckForTests(): void {
  lastCheck = null;
  checking = null;
}

/**
 * Whether this server can send Apple push, as /api/server-info tells the app.
 * - Gateway path on (lib/push/config.ts): the last gateway check took the key and the
 *   gateway has its Apple key.
 * - Otherwise: what the staff bot writes on each heartbeat
 *   (`staff_bot_settings.apns_configured`), as before.
 */
export async function apnsAvailable(staffBot: StaffBotSettings | null, now: number = Date.now()): Promise<boolean> {
  const config = await pushGatewayConfig();
  if (!config.active) return !!staffBot?.apnsConfigured;
  try {
    const check = await cachedGatewayCheck(config, now);
    return check.keyAccepted && check.appleKey !== false;
  } catch {
    return false;
  }
}
