// Docs: https://docs.firstline.care/developers/security-model/
// apps/web/lib/browserProtection/requestOrigin.ts
//
// A browser adds a site's cookies to a request whichever page started it. So a request that
// changes something (POST, PUT, PATCH, DELETE) and carries a cookie is accepted only when the
// browser says it was started by this server's own pages:
//
//  - `Origin` names this server: the host the request was sent to (Host, X-Forwarded-Host) or
//    the configured public address (NEXTAUTH_URL);
//  - or, when there is no usable `Origin`, `Sec-Fetch-Site` says `same-origin`.
//
// Left alone, on purpose:
//  - reads (GET, HEAD, OPTIONS);
//  - requests without any cookie: the phone app, the command line and service keys sign in
//    with an Authorization header, which no browser adds by itself;
//  - requests with neither `Origin` nor `Sec-Fetch-Site`: scripts, server-to-server calls and
//    browsers too old to send them. Every current browser sends `Origin` on these methods.
//
// Called from the two places a request can enter: proxy.ts, and the upload gate for the file
// upload routes the proxy does not run on (lib/demo/uploadGate.ts).

import { NextResponse } from "next/server";
import { arrivedOverHttps } from "./responseHeaders";

export const CROSS_SITE_CODE = "cross_site_request";
export const CROSS_SITE_MESSAGE =
  "This request came from another site and was not accepted. Open the page again and retry.";

const CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface ChangingRequestFacts {
  method: string;
  /** The request carries a Cookie header. */
  hasCookie: boolean;
  /** The `Origin` header as sent, or null. */
  origin: string | null;
  /** The `Sec-Fetch-Site` header as sent, or null. */
  secFetchSite: string | null;
  /** Hosts the request itself was sent to: the Host and X-Forwarded-Host headers. */
  requestHosts: (string | null | undefined)[];
  /** The configured public address of this server (NEXTAUTH_URL), if any. */
  ownAddress?: string | null;
  /** The request arrived over https. */
  https: boolean;
}

export type OriginVerdict =
  | { allowed: true; why: "read" | "no-cookie" | "own-origin" | "same-origin-fetch" | "no-origin-stated" }
  | { allowed: false; why: "other-origin" | "plain-http-origin" | "opaque-origin" | "other-site-fetch" };

/** host[:port] in one spelling: lower case, no trailing dot, no default port. */
function sameSpelling(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/:(80|443)$/, "")
    .replace(/\.$/, "");
}

function hostOfAddress(address: string | null | undefined): string | null {
  const value = address?.trim();
  if (!value) return null;
  try {
    const host = new URL(value).host;
    return host ? sameSpelling(host) : null;
  } catch {
    return null;
  }
}

/** The rule itself, on plain values. */
export function judgeRequestOrigin(facts: ChangingRequestFacts): OriginVerdict {
  if (!CHANGING_METHODS.has(facts.method.toUpperCase())) return { allowed: true, why: "read" };
  if (!facts.hasCookie) return { allowed: true, why: "no-cookie" };

  const origin = facts.origin?.trim() ?? "";
  const site = facts.secFetchSite?.trim().toLowerCase() ?? "";

  if (origin && origin.toLowerCase() !== "null") {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      return { allowed: false, why: "opaque-origin" };
    }
    if (!url.host) return { allowed: false, why: "opaque-origin" };
    // A page loaded over plain http has no say over a server reached over https.
    if (facts.https && url.protocol === "http:") return { allowed: false, why: "plain-http-origin" };
    const own = new Set<string>();
    for (const entry of facts.requestHosts) {
      for (const host of (entry ?? "").split(",")) if (host.trim()) own.add(sameSpelling(host));
    }
    const configured = hostOfAddress(facts.ownAddress);
    if (configured) own.add(configured);
    return own.has(sameSpelling(url.host))
      ? { allowed: true, why: "own-origin" }
      : { allowed: false, why: "other-origin" };
  }

  // No usable Origin (`null` comes from sandboxed frames and some redirects): the browser's
  // own statement about where the request started decides, when there is one.
  if (site === "same-origin") return { allowed: true, why: "same-origin-fetch" };
  if (origin) return { allowed: false, why: "opaque-origin" };
  if (!site) return { allowed: true, why: "no-origin-stated" };
  // `none` is a request the person started themselves (typed address, bookmark).
  if (site === "none") return { allowed: true, why: "same-origin-fetch" };
  return { allowed: false, why: "other-site-fetch" };
}

const REFUSAL_LOG_LIMIT = 20;
const refusalsLogged = new Set<string>();

/**
 * One log line per distinct source, with host names only (no address path: some hold a
 * patient's form token): enough to spot a reverse proxy that hides the real host.
 */
function logRefusal(req: Request, why: string): void {
  const origin = req.headers.get("origin");
  let from = "(none)";
  try {
    if (origin) from = origin === "null" ? "null" : new URL(origin).host;
  } catch {
    from = "(unreadable)";
  }
  const key = `${why}|${from}`;
  if (refusalsLogged.has(key) || refusalsLogged.size >= REFUSAL_LOG_LIMIT) return;
  refusalsLogged.add(key);
  console.warn(
    `[request-origin] refused a ${req.method} request: ${why}; Origin host ${from}, ` +
      `request host ${req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "(none)"}. ` +
      "If this is your own address, check NEXTAUTH_URL and that the reverse proxy passes the Host header.",
  );
}

/** Reads the facts of a request. `https` as lib/browserProtection/responseHeaders.ts reads it. */
export function requestOriginFacts(req: Request): ChangingRequestFacts {
  let ownProtocol = "";
  try {
    ownProtocol = new URL(req.url).protocol;
  } catch {
    // no usable address: the forwarded header decides alone
  }
  return {
    method: req.method,
    hasCookie: Boolean(req.headers.get("cookie")?.trim()),
    origin: req.headers.get("origin"),
    secFetchSite: req.headers.get("sec-fetch-site"),
    requestHosts: [req.headers.get("host"), req.headers.get("x-forwarded-host")],
    ownAddress: process.env.NEXTAUTH_URL,
    https: arrivedOverHttps(req.headers.get("x-forwarded-proto"), ownProtocol),
  };
}

/**
 * The answer to send instead of running the request, or null to go on.
 *
 *   const refused = crossSiteRefusal(req);
 *   if (refused) return refused;
 */
export function crossSiteRefusal(req: Request): NextResponse | null {
  const verdict = judgeRequestOrigin(requestOriginFacts(req));
  if (verdict.allowed) return null;
  logRefusal(req, verdict.why);
  return NextResponse.json(
    { error: CROSS_SITE_MESSAGE, code: CROSS_SITE_CODE },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}
