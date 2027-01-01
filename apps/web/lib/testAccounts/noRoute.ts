// apps/web/lib/testAccounts/noRoute.ts
//
// What a server with test accounts switched off answers on their addresses: exactly what it
// answers on an address that has no route. The route asks this same server for such an address
// (same method, same credentials) and hands the answer on, status, headers and body. So there
// is nothing to tell the two apart, whoever asks and whatever the server is (a demo's own
// rules for unknown addresses apply too, because the inner request passes the proxy like any
// other).
//
// The inner request goes to this process over loopback, never to an address taken from the
// request. If it can't be made, the answer is a bare 404.

import { standInFor } from "./paths";

/**
 * A not-found page names the address it was asked for. The inner request asked for the
 * stand-in, so its name is put back to the one this request asked for.
 */
function asAsked(text: string, swap: { standIn: string; asked: string }): string {
  return text.split(swap.standIn).join(swap.asked);
}

/** Headers that belong to one connection or one encoding of the body, not to the answer. */
const NOT_COPIED = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length", "date"]);
/** Request headers the inner request must not repeat. */
const NOT_FORWARDED = new Set(["host", "connection", "content-length", "transfer-encoding", "expect", "upgrade"]);

/**
 * The version of Next on which the answer was last compared with a real server's answer for an
 * unknown address (dev server and production build). http.test.ts fails when package.json moves
 * on, and says how to compare again: what Next adds to a route's answer changes between versions.
 */
export const PROVEN_ON_NEXT = "16.5.2";

/**
 * Names this server puts into Vary on every answer by itself: Next's own list for app paths,
 * and Accept-Encoding from the compression step. The inner answer carries them already; handed
 * on, they would be said twice, which no address without a route does.
 */
export const SERVER_ADDS_TO_VARY: ReadonlySet<string> = new Set([
  "rsc",
  "next-router-state-tree",
  "next-router-prefetch",
  "next-router-segment-prefetch",
  "next-url",
  "accept-encoding",
]);

/** The inner answer's Vary without the names the server adds again; null when nothing is left. */
function varyToHandOn(value: string): string | null {
  const kept = value
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name && !SERVER_ADDS_TO_VARY.has(name.toLowerCase()));
  return kept.length ? kept.join(", ") : null;
}

/**
 * This process's own address. Next writes both values when it starts to listen (`next dev`,
 * `next start` and the image's `server.js` alike): PORT is the port it really got, and
 * __NEXT_PRIVATE_ORIGIN the address it uses for requests to itself. The second one matters on a
 * server bound to a single interface, where loopback would not answer. "localhost" there means
 * every interface, so loopback is asked by number. Nothing here comes from a request.
 */
export function ownOrigin(
  env: { PORT?: string; __NEXT_PRIVATE_ORIGIN?: string } = {
    PORT: process.env.PORT,
    __NEXT_PRIVATE_ORIGIN: process.env.__NEXT_PRIVATE_ORIGIN,
  },
): string {
  try {
    const own = new URL(env.__NEXT_PRIVATE_ORIGIN ?? "");
    if (own.protocol === "http:" && own.port) {
      return `http://${own.hostname === "localhost" ? "127.0.0.1" : own.hostname}:${own.port}`;
    }
  } catch {
    // Not set, or not an address: PORT decides.
  }
  const port = Number(env.PORT);
  return `http://127.0.0.1:${Number.isInteger(port) && port > 0 && port < 65536 ? port : 3000}`;
}

export async function answerAsNoRoute(
  request: Request,
  deps: { fetch?: typeof fetch; origin?: string } = {},
): Promise<Response> {
  const doFetch = deps.fetch ?? fetch;
  try {
    const asked = new URL(request.url);
    const swap = standInFor(asked.pathname);
    const inner = new URL(swap.path + asked.search, deps.origin ?? ownOrigin());
    const headers = new Headers();
    request.headers.forEach((value, name) => {
      if (!NOT_FORWARDED.has(name.toLowerCase())) headers.set(name, value);
    });
    const res = await doFetch(inner, { method: request.method, headers, redirect: "manual", cache: "no-store" });
    const out = new Headers();
    res.headers.forEach((value, name) => {
      const lower = name.toLowerCase();
      if (NOT_COPIED.has(lower)) return;
      if (lower === "vary") {
        const kept = varyToHandOn(value);
        if (kept) out.append(name, kept);
        return;
      }
      out.append(name, asAsked(value, swap));
    });
    // A body sent whole (not compressed, not in pieces) says its length; keep saying it. The
    // two names are the same length, so the number still fits after the name is put back.
    const saidLength = res.headers.get("content-length");
    const whole = saidLength !== null && !res.headers.has("content-encoding");
    if (request.method === "HEAD" || res.status === 204 || res.status === 304) {
      if (whole && request.method === "HEAD") out.set("content-length", saidLength);
      return new Response(null, { status: res.status, headers: out });
    }
    // latin1 keeps every byte as it is; the two segments are plain ASCII of the same length.
    const bytes = Buffer.from(await res.arrayBuffer());
    const body = Buffer.from(asAsked(bytes.toString("latin1"), swap), "latin1");
    if (whole) out.set("content-length", String(body.byteLength));
    return new Response(body, { status: res.status, headers: out });
  } catch {
    return new Response(null, { status: 404 });
  }
}
