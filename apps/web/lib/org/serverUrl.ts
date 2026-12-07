// apps/web/lib/org/serverUrl.ts
//
// This server's own public address, for links that leave it (emails, the
// /app page, QR codes). NEXTAUTH_URL is required for sign-in to work, so it is
// the most reliable; the product site is only a last resort.

import { BRAND_DOMAIN } from "@firstline/shared/constants";

export function getServerBaseUrl(): string {
  const candidates = [process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_SITE_URL];
  for (const c of candidates) {
    const v = c?.trim();
    if (v && /^https?:\/\/[^\s/]+/i.test(v)) return v.replace(/\/+$/, "");
  }
  return `https://${BRAND_DOMAIN}`;
}

/** The link the iPhone app handles to connect to a server. */
export function appConnectLink(baseUrl: string): string {
  return `firstline://connect?server=${encodeURIComponent(baseUrl.replace(/\/+$/, ""))}`;
}

/** host[:port] for display. */
export function serverHostLabel(baseUrl: string): string {
  return baseUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
}

// Points at the currently published listing. Set APP_STORE_URL when the
// renamed listing is live (docs/rebrand/native-identity-migration.md).
export const APP_STORE_URL =
  process.env.APP_STORE_URL ?? "https://apps.apple.com/us/app/fajr-mission-emr/id6755454120";
