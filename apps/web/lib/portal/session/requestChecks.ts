// apps/web/lib/portal/session/requestChecks.ts
//
// Small request checks the portal routes share: the Origin of a write must be this server's own
// address (contract: "a write whose Origin isn't the server's own address → 403"), the caller's
// address for the in-memory pairing limit, and the browser's User-Agent for the device label.

import { NextResponse } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { deviceLabelFromUserAgent } from "./tokens";

/** This server's origin (scheme, host, port), from its own address. */
export function serverOrigin(baseUrl: string = getServerBaseUrl()): string | null {
  try {
    return new URL(baseUrl).origin;
  } catch {
    return null;
  }
}

/** True when the request's Origin header is exactly this server's origin. */
export function isSameOrigin(headers: Headers, baseUrl: string = getServerBaseUrl()): boolean {
  const origin = headers.get("origin");
  const own = serverOrigin(baseUrl);
  return !!origin && !!own && origin === own;
}

/** The 403 for a write from another origin (or none). */
export function badOriginResponse(): NextResponse<PortalErrorBody> {
  return NextResponse.json({ code: "bad_origin" }, { status: 403 });
}

/** Null when a write may go on, else the 403 to answer. */
export function refuseForeignOrigin(request: Request): NextResponse<PortalErrorBody> | null {
  return isSameOrigin(request.headers) ? null : badOriginResponse();
}

/** The caller's address, as the reverse proxy reports it (used only as a limit key). */
export function callerAddress(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  return (forwarded?.split(",")[0] ?? headers.get("x-real-ip") ?? "unknown").trim() || "unknown";
}

export function deviceLabelOf(headers: Headers): string {
  return deviceLabelFromUserAgent(headers.get("user-agent"));
}

/** JSON body of a request, or null when it isn't a JSON object. */
export async function jsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
