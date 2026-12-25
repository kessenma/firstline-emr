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
