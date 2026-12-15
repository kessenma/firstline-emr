// lib/fhir/jobs/http.ts
// Shared pieces of the admin data-exchange routes: the admin check (same as other admin routes:
// verifySessionFromRequest → session.isAdmin) and turning errors into api.ts's error shape.
//
// Command-line keys (OpenEMR plan, Phase 8 → CD5): a route that the `firstline` CLI may call
// passes `{ cliScope }`. A `Bearer flc_…` token is then checked by `verifyCli` before any session
// check; a route without `cliScope` refuses such a token. P8-0 ships `verifyCli` as a stub that
// accepts nothing (401); P8-A replaces it. Requests without a CLI token behave as before.

import { NextResponse } from "next/server";
import { isCliBearer, type CliScopeRequirement } from "@firstline/shared/cli";
import { JobApiError, actorFor, type Actor } from "./service";

export type AdminHandler = (actor: Actor) => Promise<Response>;

/** A CLI token that passed every check: the key's admin and the key (CD6). */
export interface CliCaller {
  userId: string;
  keyId: string;
  keyName: string;
}

/**
 * Why a CLI token was refused, as the CLI shows it (exit 3). `forbidden` is a valid key
 * without the route's scope (403); everything else is 401.
 */
export interface CliRefusal {
  refused: "unauthorized" | "forbidden";
  message: string;
}

/** What withAdmin reads; replaceable in tests. */
export interface AdminDeps {
  verify(request: Request): Promise<{ userId: string; isAdmin?: boolean } | null>;
  actor(userId: string): Promise<Actor>;
  /**
   * Checks a `flc_` token for a route asking `scope`: token row, key row (paired, not expired or
   * revoked), user (still an admin, authorized) and the scope (CD4, CD5).
   */
  verifyCli(request: Request, scope: CliScopeRequirement): Promise<CliCaller | CliRefusal>;
}

/** Per-route options: test deps, and the scope a CLI token needs here (none = refused). */
export interface AdminOptions extends Partial<AdminDeps> {
  cliScope?: CliScopeRequirement;
}

/** P8-0 stub answer: no CLI token is accepted until P8-A provides the check. */
export const CLI_NOT_AVAILABLE = "Command-line keys aren't available on this server yet";
export const CLI_NOT_ON_THIS_ROUTE = "A command-line key can't be used here";

// `@/lib/dal` is loaded on first use: it is server-only, and unit tests pass their own verify.
const defaultDeps: AdminDeps = {
  verify: async (request) => (await import("@/lib/dal")).verifySessionFromRequest(request),
  actor: actorFor,
  verifyCli: async () => ({ refused: "unauthorized", message: CLI_NOT_AVAILABLE }),
};

export function errorResponse(status: number, error: string, details?: string[]) {
  return NextResponse.json(details?.length ? { error, details } : { error }, { status });
}

/**
 * 401 without a session, 403 for a non-admin; otherwise runs the handler. With `cliScope`, a
 * CLI token is accepted for that scope and the handler runs as the key's admin.
 */
export async function withAdmin(request: Request, handler: AdminHandler, options: AdminOptions = {}): Promise<Response> {
  const { cliScope, ...deps } = options;
  const { verify, actor, verifyCli } = { ...defaultDeps, ...deps };
  try {
    if (isCliBearer(request.headers.get("authorization"))) {
      if (!cliScope) return errorResponse(401, CLI_NOT_ON_THIS_ROUTE);
      const cli = await verifyCli(request, cliScope);
      if ("refused" in cli) return errorResponse(cli.refused === "forbidden" ? 403 : 401, cli.message);
      const who = await actor(cli.userId);
      return await handler({ ...who, cli: { keyId: cli.keyId, keyName: cli.keyName } });
    }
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
