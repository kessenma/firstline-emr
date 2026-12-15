// app/api/admin/data-exchange/connection/_lib/guard.ts
// The checks every connection route runs, in order (lib/fhir/remote/api.ts): signed in (401),
// admin (403, the same check as the Phase 2 data-exchange routes), FHIR_CONNECTION_KEY set (503
// with the setting's name), then the handler. Errors become api.ts's error shape; a failure is
// logged (D19) under the route's action. Dependencies are passed in so it can be unit tested.
//
// Command-line keys (OpenEMR plan, Phase 8 → CD5, CD12): these routes don't use withAdmin, so the
// `flc_` branch is here too. A CLI token is checked first, for the scope its action allows
// (CONNECTION_CLI_SCOPES: `openemr`, or none for the browser sign-in), then the run acts as
// the key's admin with the key on the actor (CD6) and in the log rows (CD9).

import { isCliBearer, type CliScope } from "@firstline/shared/cli";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { CLI_NOT_ON_THIS_ROUTE } from "@/lib/cli/keys/code";
import type { CliCaller, CliRefusal } from "@/lib/fhir/jobs/http";
import type { NotSetUpResponse } from "@/lib/fhir/remote/api";
import { RemoteError } from "@/lib/fhir/remote/types";
import { FHIR_CONNECTION_KEY_SETTING, SecretsNotConfiguredError } from "@/lib/fhir/secrets";
import { explainFailure, statusForRemote } from "./rules";

export interface GuardActor {
  userId: string;
  name: string | null;
  /** Set when a command-line key made the request (Phase 8, CD6). */
  cli?: { keyId: string; keyName: string; scopes: CliScope[] };
}

export type ConnectionAction =
  | "connection_view"
  | "connect"
  | "certificate_check"
  | "connection_test"
  | "sign_in"
  | "connection_update"
  | "disconnect"
  | "pull"
  | "send_readiness"
  | "send";

export interface LogEntry {
  action: ConnectionAction;
  outcome: "succeeded" | "failed" | "started" | "partial";
  connectionId?: string | null;
  jobId?: string | null;
  counts?: Record<string, number> | null;
  /** Short and content-free. */
  detail?: string | null;
}

/**
 * What a CLI token may do per action (CD12): status, connect, the certificate check, the tests,
 * pull, readiness, send, the document category and disconnecting take `openemr` (the last two
 * opened by Kyle, 2026-12-15); the sign-in is a browser step and refuses a CLI token.
 */
export const CONNECTION_CLI_SCOPES: Record<ConnectionAction, CliScope | null> = {
  connection_view: "openemr",
  connect: "openemr",
  certificate_check: "openemr",
  connection_test: "openemr",
  sign_in: null,
  connection_update: "openemr",
  disconnect: "openemr",
  pull: "openemr",
  send_readiness: "openemr",
  send: "openemr",
};

export interface GuardDeps {
  verify(request: Request): Promise<{ userId: string; isAdmin: boolean } | null>;
  /** Checks a `flc_` token for a scope (lib/fhir/jobs/http.ts → verifyCliRequest). */
  verifyCli?(request: Request, scope: CliScope): Promise<CliCaller | CliRefusal>;
  configured(): boolean;
  actor(userId: string): Promise<GuardActor>;
  log(actor: GuardActor | null, entry: LogEntry): Promise<void>;
}

export type ConnectionHandler = (actor: GuardActor) => Promise<Response>;

export const NOT_SET_UP_MESSAGE =
  "Connecting to OpenEMR isn't set up on this server. Ask whoever runs it to set FHIR_CONNECTION_KEY (a random string of at least 32 characters) and restart.";

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

export function errorJson(status: number, error: string, details?: string[]): Response {
  return json(details?.length ? { error, details } : { error }, status);
}

export function notSetUpResponse(): Response {
  const body: NotSetUpResponse & { configured: false; connection: null } = {
    error: NOT_SET_UP_MESSAGE,
    setting: FHIR_CONNECTION_KEY_SETTING,
    configured: false,
    connection: null,
  };
  return json(body, 503);
}

/** Short, content-free name of an error for the log. */
export function errorClass(err: unknown): string {
  if (err instanceof JobApiError) return `http ${err.status}`;
  if (err instanceof RemoteError) return `remote ${err.kind}${err.details.status ? ` ${err.details.status}` : ""}`;
  if (err instanceof SecretsNotConfiguredError) return "not set up";
  return (err as Error)?.name ?? "Error";
}

export function makeGuard(deps: GuardDeps) {
  return async function guard(request: Request, action: ConnectionAction, handler: ConnectionHandler): Promise<Response> {
    let actor: GuardActor | null = null;
    try {
      if (isCliBearer(request.headers.get("authorization"))) {
        const scope = CONNECTION_CLI_SCOPES[action];
        if (!scope || !deps.verifyCli) return errorJson(401, CLI_NOT_ON_THIS_ROUTE);
        const cli = await deps.verifyCli(request, scope);
        if ("refused" in cli) return errorJson(cli.refused === "forbidden" ? 403 : 401, cli.message);
        actor = { ...(await deps.actor(cli.userId)), cli: { keyId: cli.keyId, keyName: cli.keyName, scopes: cli.scopes } };
      } else {
        const session = await deps.verify(request);
        if (!session) return errorJson(401, "Sign in first");
        if (!session.isAdmin) return errorJson(403, "Admins only");
        actor = await deps.actor(session.userId);
      }
      if (!deps.configured()) {
        await deps.log(actor, { action, outcome: "failed", detail: "not set up" });
        return notSetUpResponse();
      }
      return await handler(actor);
    } catch (err) {
      if (actor) await deps.log(actor, { action, outcome: "failed", detail: errorClass(err) });
      if (err instanceof JobApiError) return errorJson(err.status, err.message, err.details);
      if (err instanceof SecretsNotConfiguredError) return notSetUpResponse();
      if (err instanceof RemoteError) {
        const { message, fix } = explainFailure(err, "connect");
        return errorJson(statusForRemote(err), message, fix ? [`In OpenEMR: ${fix}`] : undefined);
      }
      console.error(`[openemr-connection] ${action} failed: ${(err as Error)?.name ?? "Error"}`);
      return errorJson(500, "Something went wrong");
    }
  };
}
