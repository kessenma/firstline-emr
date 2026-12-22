// apps/web/lib/demo/leave.ts
//
// "Leave the demo" (POST /api/demo/leave), shared by the phone and the web. The visitor's random
// id names their own copy (docs/features/demo-per-visitor.md):
// - the phone sends it in the body (`{ visitor }`), from its own storage;
// - the web can't read it (httpOnly cookie), so a body without one falls back to the
//   fl_demo_visitor cookie the browser sends along, and the answer clears that cookie: the
//   next entry from this browser gets a new id and a new copy.
// The cookie is SameSite=Lax, so only pages of the demo itself send it with this POST.

import { DEMO_VISITOR_COOKIE, parseVisitorKey, visitorKeyFromCookieHeader } from "./visitorCookie";
import { hashVisitorKey } from "./visitorRules";

export interface LeaveOutcome {
  status: number;
  body: Record<string, unknown>;
  /** Clear the browser's visitor cookie in the answer. */
  clearCookie: boolean;
}

/** Work out the answer; `forget` lets the copies of a hashed id go and counts them. */
export async function leaveDemo(params: {
  bodyText: string;
  cookieHeader: string | null;
  forget: (keyHash: string, now: Date) => Promise<number>;
  now?: Date;
}): Promise<LeaveOutcome> {
  let body: { visitor?: unknown } | null;
  try {
    body = params.bodyText.trim() === "" ? {} : JSON.parse(params.bodyText);
  } catch {
    return { status: 400, body: { error: "The request body is not valid JSON" }, clearCookie: false };
  }
  const fromBody = parseVisitorKey(body?.visitor);
  const fromCookie = fromBody ? null : visitorKeyFromCookieHeader(params.cookieHeader);
  const key = fromBody ?? fromCookie;
  if (!key) {
    return { status: 400, body: { error: "No visitor id" }, clearCookie: false };
  }
  try {
    const left = await params.forget(hashVisitorKey(key), params.now ?? new Date());
    return { status: 200, body: { ok: true, left }, clearCookie: fromCookie !== null };
  } catch (error) {
    console.error("[demo] could not let a visitor's copy go:", error instanceof Error ? error.message : "unknown");
    return { status: 500, body: { error: "Could not leave the demo" }, clearCookie: false };
  }
}

export { DEMO_VISITOR_COOKIE };
