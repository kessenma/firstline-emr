// apps/web/lib/push/config.ts
// Where the push services are. Only lib/push reads these settings (guard.test.ts).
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

export interface PushGatewayConfig {
  /** PUSH_GATEWAY_ENABLED=true. Phase 3 adds the admin switch behind this function. */
  enabled: boolean;
  url: string;
  /** PUSH_GATEWAY_KEY. Phase 3 adds a stored key; the env one wins. */
  key: string | null;
  /** Switched on and a key to send with: the gateway path is used. */
  active: boolean;
}

/**
 * Whether pushes go to the push gateway, and where. Async on purpose: Phase 3 reads the
 * admin switch and the stored key from the database here, and callers stay the same.
 */
export async function pushGatewayConfig(env: Record<string, string | undefined> = process.env): Promise<PushGatewayConfig> {
  const enabled = env.PUSH_GATEWAY_ENABLED === "true";
  const key = env.PUSH_GATEWAY_KEY?.trim() || null;
  const url = (env.PUSH_GATEWAY_URL?.trim() || PUSH_GATEWAY_DEFAULT_URL).replace(/\/+$/, "");
  return { enabled, url, key, active: enabled && !!key };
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
