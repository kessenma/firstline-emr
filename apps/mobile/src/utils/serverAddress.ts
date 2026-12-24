// apps/mobile/src/utils/serverAddress.ts
//
// The organization's server address, as a person types it (organization sign-in plan, D1).
// `emr.example.org`, `https://EMR.example.org/auth/login` and `emr.example.org:443/` all
// become `https://emr.example.org`. Pure, so it can be unit tested.
//
// Hermes note: RN's URL polyfill lacks hostname/port/searchParams, so this parses with
// regexes.
//
// Plain http:// is accepted only by development builds, and only for local and private
// addresses (utils/encryptedTransport.ts). A release build accepts https:// only.

import { ENCRYPTED_ONLY_REASON, plainTransportAllowed } from './encryptedTransport';

export type NormalizedAddress =
  | { ok: true; baseUrl: string }
  | { ok: false; reason: string };

const REASONS = {
  empty: "Enter your organization's address.",
  spaces: "The address can't contain spaces.",
  scheme: 'Use an address starting with https://, or just the name, like emr.example.org.',
  userInfo: 'Leave out anything before an @ in the address.',
  port: "The port number in the address isn't valid.",
  host: "That doesn't look like a web address. Check it and try again, like emr.example.org.",
  singleLabel: 'Enter the full address, like emr.example.org.',
  http: 'Plain http:// only works for addresses on your own network. Use https:// instead.',
  httpsOnly: ENCRYPTED_ONLY_REASON,
} as const;

const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const DEFAULT_PORTS: Record<string, string> = { http: '80', https: '443' };

function ipv4Parts(host: string): number[] | null {
  const m = host.match(IPV4);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

/**
 * Addresses on the phone itself or a private network: localhost, 127.x, 10.x (which
 * includes the Android emulator's 10.0.2.2), 172.16-31.x, 192.168.x, *.local and [::1].
 * Only these may use plain http://, and only in a development build.
 */
export function isLocalOrPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
  if (h === '[::1]') return true;
  const ip = ipv4Parts(h);
  if (!ip) return false;
  const [a, b] = ip;
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function validHost(host: string): string | null {
  if (!host) return REASONS.host;
  if (/^\[[0-9a-f:.]+\]$/.test(host)) return null; // IPv6 literal
  if (/^[\d.]+$/.test(host)) return ipv4Parts(host) ? null : REASONS.host;
  if (host.length > 253) return REASONS.host;
  const labels = host.split('.');
  if (!labels.every((l) => LABEL.test(l))) return REASONS.host;
  // The last label is a top-level domain: never all digits.
  if (/^\d+$/.test(labels[labels.length - 1])) return REASONS.host;
  if (labels.length === 1 && host !== 'localhost') return REASONS.singleLabel;
  return null;
}

/**
 * Turn what a person typed into a server base URL: scheme://host[:port], no path, query,
 * fragment or trailing slash, lower-case host, default port dropped.
 *
 * Without a scheme, https:// is assumed. In a development build local and private addresses
 * (`localhost:3000`, `192.168.1.20:3000`) are the exception: a development server is plain
 * http. A release build (`allowPlainHttp` false) refuses http:// for every address.
 */
export function normalizeServerAddress(
  input: string | null | undefined,
  allowPlainHttp: boolean = plainTransportAllowed(),
): NormalizedAddress {
  const raw = (input ?? '').trim();
  if (!raw) return { ok: false, reason: REASONS.empty };
  if (/\s/.test(raw)) return { ok: false, reason: REASONS.spaces };

  // user@host, or the look-alike trick https://firstline.care@evil.example.
  if (raw.replace(SCHEME, '').split(/[/?#]/, 1)[0].includes('@')) {
    return { ok: false, reason: REASONS.userInfo };
  }

  let scheme: string | null = null;
  let rest = raw;
  const schemeMatch = raw.match(SCHEME);
  if (schemeMatch) {
    scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') return { ok: false, reason: REASONS.scheme };
    rest = raw.slice(schemeMatch[0].length);
  } else if (/^[^:/?#]+:(?!\d*(?:[/?#]|$))/.test(raw)) {
    // Something like "mailto:x" or "javascript:…". A host with a port ("emr.org:3000") is fine.
    return { ok: false, reason: REASONS.scheme };
  }

  // The authority ends at the first /, ? or #. Everything after it is dropped.
  const authority = rest.split(/[/?#]/, 1)[0];

  let host: string;
  let port = '';
  const v6 = authority.match(/^(\[[^\]]*\])(?::(\d*))?$/);
  if (v6) {
    host = v6[1].toLowerCase();
    port = v6[2] ?? '';
  } else {
    const m = authority.match(/^([^:]*)(?::(.*))?$/);
    host = (m?.[1] ?? '').toLowerCase().replace(/\.$/, '');
    port = m?.[2] ?? '';
  }

  if (port && !/^\d{1,5}$/.test(port)) return { ok: false, reason: REASONS.port };
  if (port && (Number(port) < 1 || Number(port) > 65535)) return { ok: false, reason: REASONS.port };

  if (/[^\x00-\x7f]/.test(host)) return { ok: false, reason: REASONS.host };
  const hostProblem = validHost(host);
  if (hostProblem) return { ok: false, reason: hostProblem };

  const local = isLocalOrPrivateHost(host);
  if (!scheme) scheme = local && allowPlainHttp ? 'http' : 'https';
  if (scheme === 'http' && !allowPlainHttp) return { ok: false, reason: REASONS.httpsOnly };
  if (scheme === 'http' && !local) return { ok: false, reason: REASONS.http };

  if (port) port = String(Number(port));
  if (port === DEFAULT_PORTS[scheme]) port = '';

  return { ok: true, baseUrl: `${scheme}://${host}${port ? `:${port}` : ''}` };
}

/** host[:port] for display, e.g. "emr.example.org" or "localhost:3300". */
export function hostLabel(baseUrl: string | null | undefined): string {
  if (!baseUrl) return '';
  const normalized = normalizeServerAddress(baseUrl);
  const value = normalized.ok ? normalized.baseUrl : baseUrl.trim();
  return value.replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '');
}

/** True when two addresses are the same server (scheme, host and port). */
export function isSameServer(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const na = normalizeServerAddress(a);
  const nb = normalizeServerAddress(b);
  if (na.ok && nb.ok) return na.baseUrl === nb.baseUrl;
  return a.trim().toLowerCase().replace(/\/+$/, '') === b.trim().toLowerCase().replace(/\/+$/, '');
}

/** The hosted Firstline server, the only one passkeys work with (webcredentials entitlement). */
export const FIRSTLINE_CLOUD_HOST = 'firstline.care';

export function isFirstlineCloud(baseUrl: string | null | undefined): boolean {
  const n = normalizeServerAddress(baseUrl);
  return n.ok && n.baseUrl === `https://${FIRSTLINE_CLOUD_HOST}`;
}
