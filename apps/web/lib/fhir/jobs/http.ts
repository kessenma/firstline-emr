// lib/fhir/jobs/http.ts
// Shared pieces of the admin data-exchange routes: the admin check (same as other admin routes:
// verifySessionFromRequest → session.isAdmin) and turning errors into api.ts's error shape.

import { NextResponse } from "next/server";
import { JobApiError, actorFor, type Actor } from "./service";

export type AdminHandler = (actor: Actor) => Promise<Response>;

/** What withAdmin reads; replaceable in tests. */
export interface AdminDeps {
  verify(request: Request): Promise<{ userId: string; isAdmin?: boolean } | null>;
  actor(userId: string): Promise<Actor>;
}

// `@/lib/dal` is loaded on first use: it is server-only, and unit tests pass their own verify.
const defaultDeps: AdminDeps = {
  verify: async (request) => (await import("@/lib/dal")).verifySessionFromRequest(request),
  actor: actorFor,
};

export function errorResponse(status: number, error: string, details?: string[]) {
  return NextResponse.json(details?.length ? { error, details } : { error }, { status });
}

/** 401 without a session, 403 for a non-admin; otherwise runs the handler. */
export async function withAdmin(request: Request, handler: AdminHandler, deps: Partial<AdminDeps> = {}): Promise<Response> {
  const { verify, actor } = { ...defaultDeps, ...deps };
  try {
    const session = await verify(request);
    if (!session) return errorResponse(401, "Sign in first");
    if (!session.isAdmin) return errorResponse(403, "Admins only");
    return await handler(await actor(session.userId));
  } catch (err) {
    if (err instanceof JobApiError) return errorResponse(err.status, err.message, err.details);
    console.error(`[fhir-jobs] route failed: ${(err as Error)?.name ?? "Error"}`);
    return errorResponse(500, "Something went wrong");
  }
}
