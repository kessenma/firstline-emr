// Docs: https://docs.firstline.care/developers/security-model/
// apps/web/lib/browserProtection/responseHeaders.ts
//
// The headers that tell a browser how to treat an answer of this server. They are set in one
// place, proxy.ts, on every answer that passes it: pages, API answers, files from public/ and
// the proxy's own redirects and refusals.
//
// A header the proxy sets replaces a header of the same name that a route sets for itself
// (Next sends the proxy's value). So a header is named here only where no route's own choice
// would be lost:
//
//  - every answer: nosniff, the referrer and permissions policies, the framing rule as
//    X-Frame-Options, and Strict-Transport-Security when the request arrived over https;
//  - API answers: `Cache-Control: no-store`, except the few addresses whose route chooses its
//    own cache rule (keepsOwnCacheRule; responseHeaders.guard.test.ts keeps that list honest);
//  - everything outside /api (pages, redirects, public files): the framing rule as an enforced
//    content policy, and the rest of the content policy in report-only form. No route answers
//    there, so nothing is replaced. A stored file's answer carries its own content policy
//    (lib/storage) and keeps it: browsers follow that policy's frame-ancestors over
//    X-Frame-Options.
//
// Settings are read per answer, never at import time, so a test can pass its own.

import type { NextRequest } from "next/server";

/** One year, this host only: an install may serve other things on sibling names over plain http. */
export const HSTS_VALUE = "max-age=31536000";

export const REFERRER_POLICY = "strict-origin-when-cross-origin";

/**
 * What pages of this app may ask the browser for. Camera and microphone: calls, voice notes
 * and the profile photo. Screen sharing: the call controls. Passkeys and full screen: sign-in
 * and the file viewers. The rest is never asked for, by the app or by a page it frames.
 */
export const PERMISSIONS_POLICY = [
  "camera=(self)",
  "microphone=(self)",
  "display-capture=(self)",
  "fullscreen=(self)",
  "publickey-credentials-get=(self)",
  "publickey-credentials-create=(self)",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "bluetooth=()",
  "hid=()",
  "midi=()",
  "accelerometer=()",
  "gyroscope=()",
  "magnetometer=()",
].join(", ");

/**
 * Only the app's own pages may frame an answer: the PDF viewer frames the app's own address,
 * and nothing else frames the app (the Telegram forms open as a page of their own in
 * Telegram's browser; only Telegram Mini Apps are framed, and the app is not one).
 */
export const FRAME_OPTIONS = "SAMEORIGIN";
export const FRAME_CONTENT_POLICY = "frame-ancestors 'self'";

type Env = Record<string, string | undefined>;

/** Event streams: they say `no-cache, no-transform` themselves. */
const EVENT_STREAMS: readonly string[] = ["/api/patient/realtime", "/api/telegram-thread/realtime"];

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

/**
 * API addresses whose route chooses its own cache rule, which the proxy must not replace:
 *  - /api/org/: the public organization name, logo and legal texts (cached for a minute);
 *  - /api/fhir: the API for other systems, which states a rule on every answer;
 *  - the event streams;
 *  - a stored file sent through the media route (private, one hour: a recorded choice). The
 *    same address without `proxy=true` answers a file link as JSON and is not kept;
 *  - a stored file sent through a file link (/api/media/file/, private, never past the
 *    link's own end: lib/storage/fileLinkRoute.ts);
 *  - /api/i18n/: the public catalog script of a language (languages branch); kept for a year
 *    when its name carries the hash of its content, `no-store` otherwise.
 */
export function keepsOwnCacheRule(pathname: string, searchParams?: URLSearchParams): boolean {
  if (pathname.startsWith("/api/org/")) return true;
  if (pathname.startsWith("/api/i18n/")) return true;
  if (pathname === "/api/fhir" || pathname.startsWith("/api/fhir/")) return true;
  if (EVENT_STREAMS.includes(pathname)) return true;
  if (pathname === "/api/media/get-signed-url") return searchParams?.get("proxy") === "true";
  if (pathname.startsWith("/api/media/file/")) return true;
  return false;
}

/** `SEND_HSTS=false` (or 0, off, no) switches the header off; anything else leaves it on. */
export function hstsSwitchedOn(env: Env = process.env): boolean {
  const value = env.SEND_HSTS?.trim().toLowerCase();
  return !(value === "false" || value === "0" || value === "off" || value === "no");
}

/**
 * Did the browser's request arrive over https? The reverse proxy in front says so in
 * X-Forwarded-Proto (its first value is the outermost hop); without that header, the
 * request's own address decides. The same reading as `req.nextUrl.protocol`, which Next
 * builds from that header.
 */
export function arrivedOverHttps(forwardedProto: string | null | undefined, ownProtocol: string): boolean {
  const first = forwardedProto?.split(",")[0]?.trim().toLowerCase();
  if (first) return first === "https";
  return ownProtocol === "https:";
}

/** scheme://host[:port] of a setting that holds an address or a bare host name, or null. */
function originOf(value: string | undefined, schemeWhenBare = "https"): string | null {
  const v = value?.trim();
  if (!v) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `${schemeWhenBare}://${v}`);
    return url.host ? `${url.protocol}//${url.host}` : null;
  } catch {
    return null;
  }
}

/** The call service is reached over a socket and over plain requests on the same host. */
function callServiceOrigins(env: Env): string[] {
  const origin = originOf(env.NEXT_PUBLIC_LIVEKIT_URL || env.LIVEKIT_URL, "wss");
  if (!origin) return [];
  const host = origin.replace(/^[a-z]+:\/\//i, "");
  const secure = /^(wss|https):/i.test(origin);
  return secure ? [`wss://${host}`, `https://${host}`] : [`ws://${host}`, `http://${host}`];
}

/**
 * The content policy pages are measured against, in report-only form: the browser loads
 * everything as before and writes a console line for anything outside the policy. It lists
 * what the app loads today: its own files, inline scripts and styles (Next's page data and
 * the styling library), stored files (through this server's file links, at its own public
 * address: lib/storage/fileLinks.ts; never from the storage service), the call service and
 * the framed analytics console. `frame-ancestors` is not here: browsers ignore it in
 * report-only form, so it goes out enforced (FRAME_CONTENT_POLICY).
 */
export function reportOnlyContentPolicy(env: Env = process.env): string {
  const files = originOf(env.NEXTAUTH_URL);
  const analytics = originOf(env.NEXT_PUBLIC_ANALYTICS_URL);
  const development = env.NODE_ENV !== "production";
  const list = (...sources: (string | null | false)[]) => sources.filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    // `next dev` evaluates its bundles; a built server does not.
    `script-src ${list("'self'", "'unsafe-inline'", development && "'unsafe-eval'")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${list("'self'", "data:", "blob:", files)}`,
    `media-src ${list("'self'", "data:", "blob:", files)}`,
    "font-src 'self' data:",
    `connect-src ${list("'self'", files, ...callServiceOrigins(env))}`,
    "worker-src 'self' blob:",
    `frame-src ${list("'self'", "blob:", analytics)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export interface AnswerFacts {
  pathname: string;
  searchParams?: URLSearchParams;
  /** The request arrived over https (arrivedOverHttps). */
  https: boolean;
}

/** The headers for one answer, as [name, value] pairs. */
export function protectionHeaders(facts: AnswerFacts, env: Env = process.env): [string, string][] {
  const headers: [string, string][] = [
    ["X-Content-Type-Options", "nosniff"],
    ["Referrer-Policy", REFERRER_POLICY],
    ["Permissions-Policy", PERMISSIONS_POLICY],
    ["X-Frame-Options", FRAME_OPTIONS],
  ];
  if (facts.https && hstsSwitchedOn(env)) headers.push(["Strict-Transport-Security", HSTS_VALUE]);
  if (isApiPath(facts.pathname)) {
    if (!keepsOwnCacheRule(facts.pathname, facts.searchParams)) headers.push(["Cache-Control", "no-store"]);
  } else {
    headers.push(["Content-Security-Policy", FRAME_CONTENT_POLICY]);
    headers.push(["Content-Security-Policy-Report-Only", reportOnlyContentPolicy(env)]);
  }
  return headers;
}

/**
 * Puts the headers on an answer. Called where proxy.ts returns, and by the upload gate for
 * the answers it gives itself (the proxy does not run on upload routes).
 */
export function withProtectionHeaders<T extends Response>(req: Request, response: T): T {
  const url = "nextUrl" in req ? (req as NextRequest).nextUrl : new URL(req.url);
  const facts: AnswerFacts = {
    pathname: url.pathname,
    searchParams: url.searchParams,
    https: arrivedOverHttps(req.headers.get("x-forwarded-proto"), url.protocol),
  };
  for (const [name, value] of protectionHeaders(facts)) response.headers.set(name, value);
  return response;
}
