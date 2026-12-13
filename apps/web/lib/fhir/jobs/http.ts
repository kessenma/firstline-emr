// lib/fhir/jobs/http.ts
// Shared pieces of the admin data-exchange routes: the admin check (same as other admin routes:
// verifySessionFromRequest → session.isAdmin) and turning errors into api.ts's error shape.

import { NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { JobApiError, actorFor, type Actor } from "./service";

export type AdminHandler = (actor: Actor) => Promise<Response>;

export function errorResponse(status: number, error: string, details?: string[]) {
  return NextResponse.json(details?.length ? { error, details } : { error }, { status });
}

/** 401 without a session, 403 for a non-admin; otherwise runs the handler. */
export async function withAdmin(request: Request, handler: AdminHandler): Promise<Response> {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) return errorResponse(401, "Sign in first");
    if (!session.isAdmin) return errorResponse(403, "Admins only");
    return await handler(await actorFor(session.userId));
  } catch (err) {
    if (err instanceof JobApiError) return errorResponse(err.status, err.message, err.details);
    console.error(`[fhir-jobs] route failed: ${(err as Error)?.name ?? "Error"}`);
    return errorResponse(500, "Something went wrong");
  }
}
