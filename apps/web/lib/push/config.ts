// apps/web/lib/push/config.ts
// Where the push services are, and whether push is on. Only lib/push reads these settings
// (guard.test.ts).
import { GORUSH_DEFAULT_URL, NOTIFICATIONS_SERVER_DEFAULT_URL } from "./names";

/** The notifications server, as the push senders find it (the public variable is an old fallback). */
export function notificationsServerUrl(): string {
  return (
    process.env.NOTIFICATIONS_SERVER_URL ||
    process.env.NEXT_PUBLIC_NOTIFICATIONS_SERVER_URL ||
    NOTIFICATIONS_SERVER_DEFAULT_URL
  );
}

/** The notifications server, as the health and status reads find it. */
export function botsServerUrl(): string {
  return process.env.NOTIFICATIONS_SERVER_URL || NOTIFICATIONS_SERVER_DEFAULT_URL;
}

export function gorushUrl(): string {
  return process.env.GORUSH_URL || GORUSH_DEFAULT_URL;
}

/** The App Store app's bundle id; call rings go to `<topic>.voip` (the gateway adds it). */
export const PUSH_TOPIC = "care.firstline";

/** Firstline's central push gateway (docs/features/push-gateway/contract.md). */
export const PUSH_GATEWAY_DEFAULT_URL = "https://push.firstline.care";

/** The push gateway settings in env (literal reads, so Server setup lists them). */
export interface PushGatewayEnv {
  enabled?: string;
  key?: string;
  url?: string;
}

export function pushGatewayEnv(): PushGatewayEnv {
  return {
    enabled: process.env.PUSH_GATEWAY_ENABLED,
    key: process.env.PUSH_GATEWAY_KEY,
    url: process.env.PUSH_GATEWAY_URL,
  };
}

/** What pushGatewayConfig() reads from the database (lib/push/settings.ts). */
export interface StoredPushConfig {
  enabled: boolean;
  gatewayUrl: string | null;
  installId: string | null;
  key: string | null;
  keyUnreadable: boolean;
}

export interface PushGatewayConfig {
  /** Push is switched on: PUSH_GATEWAY_ENABLED=true, or the admin's switch. */
  enabled: boolean;
  enabledBy: "env" | "setting" | null;
  url: string;
  /** The key to send with: PUSH_GATEWAY_KEY wins over the stored one. */
  key: string | null;
  keySource: "env" | "stored" | null;
  installId: string | null;
  /** A key is stored but can't be decrypted (TOTP_ENCRYPTION_KEY changed). */
  storedKeyUnreadable: boolean;
  /** Switched on and a key to send with: the gateway path is used. */
  active: boolean;
}

/** Env first (PUSH_GATEWAY_KEY wins, PUSH_GATEWAY_ENABLED=true forces on), then the stored settings. */
export function resolvePushGatewayConfig(env: PushGatewayEnv, stored: StoredPushConfig | null): PushGatewayConfig {
  const envOn = env.enabled?.trim() === "true";
  const enabled = envOn || !!stored?.enabled;
  const envKey = env.key?.trim() || null;
  const key = envKey ?? stored?.key ?? null;
  const url = (env.url?.trim() || stored?.gatewayUrl?.trim() || PUSH_GATEWAY_DEFAULT_URL).replace(/\/+$/, "");
  return {
    enabled,
    enabledBy: envOn ? "env" : enabled ? "setting" : null,
    url,
    key,
    keySource: envKey ? "env" : key ? "stored" : null,
    installId: stored?.installId ?? null,
    storedKeyUnreadable: !!stored?.keyUnreadable,
    active: enabled && !!key,
  };
}

/** How long the stored settings are trusted before reading them again. Saving clears it. */
export const STORED_CONFIG_TTL_MS = 10_000;

type StoredLoader = () => Promise<StoredPushConfig | null>;

// Loaded lazily: the old push path and most tests never touch the database.
const defaultLoader: StoredLoader = async () => (await import("./settings")).loadStoredPushSettings();
let loader: StoredLoader = defaultLoader;
let cached: { at: number; value: StoredPushConfig | null } | null = null;

async function storedConfig(now: number): Promise<StoredPushConfig | null> {
  if (cached && now - cached.at < STORED_CONFIG_TTL_MS) return cached.value;
  let value: StoredPushConfig | null = null;
  try {
    value = await loader();
  } catch {
    // No database (a build, a test without one): push stays as env says.
    value = null;
  }
  cached = { at: now, value };
  return value;
}

/** Whether pushes go to the push gateway, where, and with which key. */
export async function pushGatewayConfig(now: number = Date.now()): Promise<PushGatewayConfig> {
  return resolvePushGatewayConfig(pushGatewayEnv(), await storedConfig(now));
}

/** Forget the cached stored settings (after a save). */
export function invalidatePushGatewayConfig(): void {
  cached = null;
}

/** Tests: read stored settings from here instead of the database (null: the database again). */
export function setStoredPushConfigLoaderForTests(fn: StoredLoader | null): void {
  loader = fn ?? defaultLoader;
  cached = null;
}

/** Which push settings are set in env (the admin APNs check shows it). */
export function pushEnvPresence(): {
  GORUSH_URL: boolean;
  APNS_KEY_BASE64: boolean;
  NOTIFICATIONS_SERVER_URL: boolean;
} {
  return {
    GORUSH_URL: !!process.env.GORUSH_URL,
    APNS_KEY_BASE64: !!process.env.APNS_KEY_BASE64,
    NOTIFICATIONS_SERVER_URL: !!process.env.NOTIFICATIONS_SERVER_URL,
  };
}
