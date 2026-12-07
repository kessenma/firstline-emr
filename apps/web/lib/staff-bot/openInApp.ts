// apps/web/lib/staff-bot/openInApp.ts
// "Open in app" for Telegram notice links (/go/<id>). Edge-safe: proxy.ts uses it.

/** iPhone, iPad or Android, judged from the user agent. */
export function isPhone(userAgent: string | null | undefined): boolean {
  return !!userAgent && /iPhone|iPad|iPod|Android/i.test(userAgent);
}

/**
 * The link the app handles: firstline://go/<deliveryId>?server=<base URL>.
 * The server lets the app refuse links from a server it isn't signed in to.
 */
export function appLink(deliveryId: string, serverBaseUrl: string): string {
  const server = serverBaseUrl.replace(/\/+$/, "");
  return `firstline://go/${deliveryId}?server=${encodeURIComponent(server)}`;
}
