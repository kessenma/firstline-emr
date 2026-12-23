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

import { NO_ROUTE_SEGMENT, TEST_ACCOUNTS_SEGMENT, noRoutePathFor } from "./paths";

/**
 * A not-found page names the address it was asked for. The inner request asked for the
 * stand-in, so its name is put back to the one this request asked for.
 */
function asAsked(text: string): string {
  return text.split(NO_ROUTE_SEGMENT).join(TEST_ACCOUNTS_SEGMENT);
}

/** Headers that belong to one connection or one encoding of the body, not to the answer. */
const NOT_COPIED = new Set(["connection", "keep-alive", "transfer-encoding", "content-encoding", "content-length", "date"]);
/** Request headers the inner request must not repeat. */
const NOT_FORWARDED = new Set(["host", "connection", "content-length", "transfer-encoding", "expect", "upgrade"]);

/** This process's own address. Next sets PORT for `next dev` and `next start`; the image sets it too. */
export function ownOrigin(env: { PORT?: string } = { PORT: process.env.PORT }): string {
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
    const inner = new URL(noRoutePathFor(asked.pathname) + asked.search, deps.origin ?? ownOrigin());
    const headers = new Headers();
    request.headers.forEach((value, name) => {
      if (!NOT_FORWARDED.has(name.toLowerCase())) headers.set(name, value);
    });
    const res = await doFetch(inner, { method: request.method, headers, redirect: "manual", cache: "no-store" });
    const out = new Headers();
    res.headers.forEach((value, name) => {
      if (!NOT_COPIED.has(name.toLowerCase())) out.append(name, asAsked(value));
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
    const body = Buffer.from(asAsked(bytes.toString("latin1")), "latin1");
    if (whole) out.set("content-length", String(body.byteLength));
    return new Response(body, { status: res.status, headers: out });
  } catch {
    return new Response(null, { status: 404 });
  }
}
