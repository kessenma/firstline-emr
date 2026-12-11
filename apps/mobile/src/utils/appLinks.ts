// apps/mobile/src/utils/appLinks.ts
//
// Links that open the app (organization sign-in plan, D5):
//   firstline://connect?server=<url-encoded base URL>
//   https://firstline.care/connect?server=<url-encoded base URL>   (invite links, a universal
//     link: docs/features/app-invite-links-plan.md; iOS opens it here when the app is installed)
//
// One parser for every firstline:// link the app handles itself, so the staff bot's
// firstline://go/<id> links can be added here (plan Phase C). Links this returns null
// for (firstline://dashboard/…) are left to React Navigation.
//
// No `URL` here: React Native's URL polyfill lacks hostname/searchParams on Hermes.

import { normalizeServerAddress } from './serverAddress';

export type AppLink =
  /** Open the confirm card for this server (normalized base URL). */
  | { type: 'connect'; server: string }
  /** A connect link we can't use; `reason` is short and plain. */
  | { type: 'invalid'; link: 'connect'; reason: string };

// firstline://connect or https://(www.)firstline.care/connect
const CONNECT_START = '(?:firstline:\\/\\/\\/?|https:\\/\\/(?:www\\.)?firstline\\.care\\/)connect';
const CONNECT_PREFIX = new RegExp(`^${CONNECT_START}(?:[/?#]|$)`, 'i');
const CONNECT_LINK = new RegExp(`^${CONNECT_START}\\/?(?:\\?([^#]*))?(?:#.*)?$`, 'i');

/** True for anything shaped like a connect link, even a broken one. */
export function isConnectLink(url: string | null | undefined): boolean {
  return typeof url === 'string' && CONNECT_PREFIX.test(url.trim());
}

/** True for links the app handles itself rather than through React Navigation. */
export function isHandledAppLink(url: string | null | undefined): boolean {
  return isConnectLink(url);
}

const decode = (s: string): string | null => {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return null;
  }
};

/** Value of one query parameter (first occurrence), decoded; null when absent or undecodable. */
export function getQueryParam(query: string | null | undefined, name: string): string | null {
  if (!query) return null;
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = decode(eq === -1 ? part : part.slice(0, eq));
    if (key !== name) continue;
    return eq === -1 ? '' : decode(part.slice(eq + 1));
  }
  return null;
}

/** Parse a link the app handles itself (firstline:// or an invite link), or null for anything else. */
export function parseAppLink(url: string | null | undefined): AppLink | null {
  if (typeof url !== 'string' || !isConnectLink(url)) return null;

  const match = url.trim().match(CONNECT_LINK);
  if (!match) return { type: 'invalid', link: 'connect', reason: "This link isn't complete." };

  const server = getQueryParam(match[1], 'server');
  if (!server || !server.trim()) {
    return { type: 'invalid', link: 'connect', reason: "This link doesn't include a server address." };
  }

  const normalized = normalizeServerAddress(server);
  if (!normalized.ok) return { type: 'invalid', link: 'connect', reason: normalized.reason };
  return { type: 'connect', server: normalized.baseUrl };
}
