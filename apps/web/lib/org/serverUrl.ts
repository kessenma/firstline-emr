// apps/web/lib/org/serverUrl.ts
//
// This server's own public address, for links that leave it (emails, the
// /app page, QR codes). NEXTAUTH_URL is required for sign-in to work, so it is
// the most reliable; the product site is only a last resort.

import { BRAND_DOMAIN } from "@firstline/shared/constants";
import { appInviteLink } from "@firstline/shared/org";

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

/**
 * This server's invite link: https://firstline.care/connect?server=<this server>.
 * Opens the app connected here, or the download page when the app isn't installed
 * (docs/features/app-invite-links-plan.md).
 */
export function appInviteUrl(): string {
  return appInviteLink(getServerBaseUrl());
}

// Store listings. Unset = not public yet, and pages say "Coming soon". The
// Firstline Care listing isn't public; the old Fajr listing is being retired.
export const APP_STORE_URL: string | null = process.env.APP_STORE_URL?.trim() || null;
export const PLAY_STORE_URL: string | null = process.env.PLAY_STORE_URL?.trim() || null;
