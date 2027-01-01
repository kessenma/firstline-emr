// apps/web/lib/org/serverUrl.ts
//
// This server's own public address, for links that leave it (emails, the
// /app page, QR codes). NEXTAUTH_URL is required for sign-in to work, so it is
// the most reliable; the product site is only a last resort.

import { BRAND_DOMAIN } from "@firstline/shared/constants";
import { appInviteLink } from "@firstline/shared/org";

/**
 * The address staff open the app at (PUBLIC_URL, else NEXTAUTH_URL), with no trailing slash;
 * "" when neither is set. Telegram buttons and push data (`server`) use it. Unlike
 * getServerBaseUrl it never falls back to the product site.
 */
export function publicBaseUrl(env: { PUBLIC_URL?: string; NEXTAUTH_URL?: string } = process.env): string {
  return (env.PUBLIC_URL || env.NEXTAUTH_URL || "").replace(/\/+$/, "");
}

/**
 * host[:port] of publicBaseUrl, lower-cased, default ports left out; "" when it is unset or not
 * an http(s) address. Push data carries it as `server`, so a phone signed in to another server
 * can tell the push isn't for it (docs/features/notification-taps/plan.md, Phase 3).
 */
export function publicServerHost(env: { PUBLIC_URL?: string; NEXTAUTH_URL?: string } = process.env): string {
  const base = publicBaseUrl(env).trim();
  if (!/^https?:\/\//i.test(base)) return "";
  try {
    return new URL(base).host.toLowerCase();
  } catch {
    return "";
  }
}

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
