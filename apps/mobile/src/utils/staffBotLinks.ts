// apps/mobile/src/utils/staffBotLinks.ts
// Pure helpers for links from Telegram notices:
//   firstline://go/<deliveryId>?server=<url-encoded base URL>
// The web page /go/<id> offers "Open in app" with exactly this format. The app
// must only open it against the server it came from, so the link carries that
// server's base URL. No `URL` here: React Native's URL polyfill doesn't
// implement hostname/port/searchParams on Hermes.

export interface GoLink {
  deliveryId: string;
  /** Decoded base URL of the server that sent the notice, if the link says. */
  server: string | null;
}

const GO_PREFIX = /^firstline:\/\/\/?go(?:[/?#]|$)/i;
const GO_LINK = /^firstline:\/\/\/?go\/([^/?#]+)\/?(?:\?([^#]*))?(?:#.*)?$/i;
const DELIVERY_ID = /^[A-Za-z0-9-]{1,64}$/;

/** True for anything shaped like a notice link, even a broken one. */
export function isGoLink(url: string | null | undefined): boolean {
  return typeof url === 'string' && GO_PREFIX.test(url.trim());
}

const decode = (s: string): string | null => {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return null;
  }
};

/** Value of one query parameter (first occurrence), decoded. */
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

/** Parse a notice link, or null if it isn't a usable one. */
export function parseGoLink(url: string | null | undefined): GoLink | null {
  if (typeof url !== 'string') return null;
  const match = url.trim().match(GO_LINK);
  if (!match) return null;

  const deliveryId = decode(match[1]);
  if (!deliveryId || !DELIVERY_ID.test(deliveryId)) return null;

  const server = getQueryParam(match[2], 'server');
  return { deliveryId, server: server ? server.trim() : null };
}

const ORIGIN = /^(https?):\/\/(?:[^/?#@]*@)?(\[[^\]]+\]|[^/?#:]+)(?::(\d*))?(?:[/?#].*)?$/i;
const DEFAULT_PORTS: Record<string, string> = { http: '80', https: '443' };

/**
 * scheme://host[:port], lower-cased, default port and trailing dot dropped.
 * Null for anything that isn't an http(s) URL.
 */
export function originOf(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const match = url.trim().match(ORIGIN);
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  const host = match[2].toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  const port = match[3] && match[3] !== DEFAULT_PORTS[scheme] ? `:${match[3]}` : '';
  return `${scheme}://${host}${port}`;
}

/** host[:port] for messages; falls back to the input when it can't be parsed. */
export function hostLabel(url: string): string {
  const origin = originOf(url);
  return origin ? origin.replace(/^https?:\/\//, '') : url;
}

/**
 * Whether a notice link belongs to the server the app is using. Compares
 * origins, so trailing slashes, an /api suffix, letter case and default ports
 * don't matter. A link without a server is taken to be for the active server
 * (the server still checks the delivery belongs to the signed-in user).
 */
export function isSameServer(linkServer: string | null, activeBaseUrl: string): boolean {
  if (!linkServer) return true;
  const a = originOf(linkServer);
  const b = originOf(activeBaseUrl);
  return !!a && !!b && a === b;
}
