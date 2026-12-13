// lib/fhir/remote/urlRules.ts
// Which server addresses an admin may connect to (D12). Pure: name resolution happens in the
// client, which runs these rules again on every address the name resolves to.

export type UrlRuleResult =
  | { ok: true; url: URL; isPrivate: boolean }
  | { ok: false; reason: UrlRefusal; message: string };

export type UrlRefusal =
  | "not_a_url"
  | "not_https"
  | "credentials_in_url"
  | "loopback"
  | "link_local"
  | "metadata"
  | "private_not_allowed"
  | "unspecified";

export interface UrlRuleOptions {
  /** The admin ticked "this server is on our private network". */
  allowPrivate?: boolean;
  /** NODE_ENV; localhost (http or https) is allowed only outside production, for test servers. */
  nodeEnv?: string;
}

const METADATA_HOSTS = new Set([
  "metadata.google.internal",
  "metadata",
  "instance-data",
  "instance-data.ec2.internal",
]);

/** IPv4 dotted quad → 4 numbers, or null. */
function ipv4(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

/** Strips [ ] from an IPv6 host and returns it lower-cased, or null if not IPv6. */
function ipv6(host: string): string | null {
  const h = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  return h.includes(":") ? h.toLowerCase() : null;
}

/** IPv4 embedded in an IPv6 address (::ffff:a.b.c.d or ::ffff:hhhh:hhhh). */
function embeddedV4(v6: string): number[] | null {
  const dotted = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (dotted) return ipv4(dotted[1]);
  const hex = /::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v6);
  if (hex) {
    const a = parseInt(hex[1], 16);
    const b = parseInt(hex[2], 16);
    return [a >> 8, a & 255, b >> 8, b & 255];
  }
  return null;
}

export type AddressClass = "public" | "private" | "loopback" | "link_local" | "metadata" | "unspecified";

/** Classifies an IP literal or host name (names are "public" unless they are known special names). */
export function classifyHost(hostRaw: string): AddressClass {
  const host = hostRaw.toLowerCase().replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost")) return "loopback";
  if (METADATA_HOSTS.has(host)) return "metadata";
  const v6 = ipv6(host);
  const v4 = ipv4(host) ?? (v6 ? embeddedV4(v6) : null);
  if (v4) {
    const [a, b] = v4;
    if (a === 0) return "unspecified";
    if (a === 127) return "loopback";
    if (a === 169 && b === 254) return v4[2] === 169 && v4[3] === 254 ? "metadata" : "link_local";
    if (a === 100 && b === 100 && v4[2] === 100 && v4[3] === 200) return "metadata"; // Alibaba
    if (a === 10) return "private";
    if (a === 172 && b >= 16 && b <= 31) return "private";
    if (a === 192 && b === 168) return "private";
    if (a === 100 && b >= 64 && b <= 127) return "private"; // carrier-grade NAT, VPNs (Tailscale)
    return "public";
  }
  if (v6) {
    if (v6 === "::") return "unspecified";
    if (v6 === "::1") return "loopback";
    if (v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb")) {
      return "link_local";
    }
    if (v6 === "fd00:ec2::254") return "metadata";
    if (v6.startsWith("fc") || v6.startsWith("fd")) return "private";
    return "public";
  }
  return "public";
}

/**
 * Checks a server address an admin typed. HTTPS only; no credentials in the URL; loopback,
 * link-local and cloud metadata addresses refused; a private address needs `allowPrivate`.
 * Outside production, localhost is allowed (http or https) so the local test server works.
 */
export function checkServerUrl(input: string, opts: UrlRuleOptions = {}): UrlRuleResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, reason: "not_a_url", message: "That isn't a web address." };
  }
  if (url.username || url.password) {
    return {
      ok: false,
      reason: "credentials_in_url",
      message: "Leave the user name and password out of the address.",
    };
  }
  const cls = classifyHost(url.hostname);
  const devLocal = cls === "loopback" && opts.nodeEnv !== "production";
  if (url.protocol !== "https:" && !(devLocal && url.protocol === "http:")) {
    return { ok: false, reason: "not_https", message: "The address must start with https://." };
  }
  if (cls === "loopback" && !devLocal) {
    return { ok: false, reason: "loopback", message: "This server can't connect to itself." };
  }
  if (cls === "link_local") {
    return { ok: false, reason: "link_local", message: "Link-local addresses can't be used." };
  }
  if (cls === "metadata") {
    return { ok: false, reason: "metadata", message: "That address belongs to the hosting provider." };
  }
  if (cls === "unspecified") {
    return { ok: false, reason: "unspecified", message: "That isn't a usable address." };
  }
  if (cls === "private" && !opts.allowPrivate) {
    return {
      ok: false,
      reason: "private_not_allowed",
      message:
        "This is a private network address. Tick \"This server is on our private network\" if that is right.",
    };
  }
  // Normalise: no trailing slash, no query or fragment.
  url.hash = "";
  url.search = "";
  url.pathname = url.pathname.replace(/\/+$/, "");
  return { ok: true, url, isPrivate: cls === "private" || devLocal };
}

/**
 * May a socket connect to this resolved address for this host name? The rule every connection to
 * the OpenEMR server applies to each address its name resolves to (http.ts, and the certificate
 * check in pinnedCert.ts): public yes; private only with `allowPrivate`; loopback only for a
 * loopback name outside production; link-local, metadata and unspecified never.
 */
export function addressAllowed(ip: string, hostname: string, opts: UrlRuleOptions = {}): boolean {
  const cls = classifyHost(ip);
  if (cls === "public") return true;
  if (cls === "private") return !!opts.allowPrivate;
  if (cls === "loopback") return classifyHost(hostname) === "loopback" && opts.nodeEnv !== "production";
  return false;
}
