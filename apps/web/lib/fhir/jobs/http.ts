// lib/fhir/jobs/http.ts
// Shared pieces of the admin data-exchange routes: the admin check (same as other admin routes:
// verifySessionFromRequest → session.isAdmin) and turning errors into api.ts's error shape.
//
// Command-line keys (OpenEMR plan, Phase 8 → CD4, CD5): a route that the `firstline` CLI may call
// passes `{ cliScope }`. A `Bearer flc_…` token is then checked by `verifyCli` before any session
// check (lib/cli/keys/store.ts → verifyCliToken: token, key and user read fresh on every request);
// a route without `cliScope` refuses such a token. Requests without a CLI token behave as before.

import { NextResponse } from "next/server";
import { isCliBearer, type CliScope, type CliScopeRequirement } from "@firstline/shared/cli";
import { CLI_NOT_ON_THIS_ROUTE } from "@/lib/cli/keys/code";
import { demoBlockedResponse } from "@/lib/demo/http";
import { JobApiError, actorFor, type Actor } from "./service";

export type AdminHandler = (actor: Actor) => Promise<Response>;

/** A CLI token that passed every check: the key's admin and the key (CD6). */
export interface CliCaller {
  userId: string;
  keyId: string;
  keyName: string;
  /** What the key may do; routes that serve several kinds check the kind's scope with it. */
  scopes: CliScope[];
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

export { CLI_NOT_ON_THIS_ROUTE };

/** The real CLI check (lib/cli/keys), loaded on first use so unit tests stay without a database. */
export async function verifyCliRequest(request: Request, scope: CliScopeRequirement): Promise<CliCaller | CliRefusal> {
  const [{ verifyCliToken }, { cliBearer }, { db }] = await Promise.all([
    import("@/lib/cli/keys/store"),
    import("@/lib/cli/keys/code"),
    import("@/db"),
  ]);
  const token = cliBearer(request.headers.get("authorization"));
  if (!token) return { refused: "unauthorized", message: CLI_NOT_ON_THIS_ROUTE };
  return verifyCliToken(db, token, scope, new Date());
}

// `@/lib/dal` is loaded on first use: it is server-only, and unit tests pass their own verify.
const defaultDeps: AdminDeps = {
  verify: async (request) => (await import("@/lib/dal")).verifySessionFromRequest(request),
  actor: actorFor,
  verifyCli: verifyCliRequest,
};

export function errorResponse(status: number, error: string, details?: string[]) {
  return NextResponse.json(details?.length ? { error, details } : { error }, { status });
}

/**
 * The scope a CLI caller needs for a job of this kind (step, confirm, cancel, undo, hand-over):
 * export for exports, import for imports, openemr for pulls and sends. A web admin passes.
 */
export function requireJobScope(actor: Actor, kind: string, also: readonly CliScope[] = []): void {
  if (!actor.cli) return;
  const need: CliScope | null =
    kind === "export_all" ? "export" : kind === "import_file" ? "import" : kind === "pull" || kind === "send" ? "openemr" : null;
  const allowed = [...(need ? [need] : []), ...also];
  if (!allowed.some((s) => actor.cli!.scopes.includes(s))) {
    const words = allowed.map((s) => (s === "openemr" ? "work with OpenEMR" : s)).join(" or ");
    throw new JobApiError(403, allowed.length ? `This key may not ${words}. Make a new key that may, in Data exchange.` : "A command-line key can't do this");
  }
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
      return await handler({ ...who, cli: { keyId: cli.keyId, keyName: cli.keyName, scopes: cli.scopes } });
    }
    const session = await verify(request);
    if (!session) return errorResponse(401, "Sign in first");
    if (!session.isAdmin) return errorResponse(403, "Admins only");
    return await handler(await actor(session.userId));
  } catch (err) {
    // A demo's storage guard refused a file (lib/demo/http.ts): the contract's 403.
    const blocked = demoBlockedResponse(err);
    if (blocked) return blocked;
    if (err instanceof JobApiError) return errorResponse(err.status, err.message, err.details);
    console.error(`[fhir-jobs] route failed: ${(err as Error)?.name ?? "Error"}`);
    return errorResponse(500, "Something went wrong");
  }
}
