// app/api/admin/data-exchange/connection/_lib/guard.ts
// The checks every connection route runs, in order (lib/fhir/remote/api.ts): signed in (401),
// admin (403, the same check as the Phase 2 data-exchange routes), FHIR_CONNECTION_KEY set (503
// with the setting's name), then the handler. Errors become api.ts's error shape; a failure is
// logged (D19) under the route's action. Dependencies are passed in so it can be unit tested.

import { JobApiError } from "@/lib/fhir/jobs/confirm";
import type { NotSetUpResponse } from "@/lib/fhir/remote/api";
import { RemoteError } from "@/lib/fhir/remote/types";
import { FHIR_CONNECTION_KEY_SETTING, SecretsNotConfiguredError } from "@/lib/fhir/secrets";
import { explainFailure, statusForRemote } from "./rules";

export interface GuardActor {
  userId: string;
  name: string | null;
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

export interface GuardDeps {
  verify(request: Request): Promise<{ userId: string; isAdmin: boolean } | null>;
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
      const session = await deps.verify(request);
      if (!session) return errorJson(401, "Sign in first");
      if (!session.isAdmin) return errorJson(403, "Admins only");
      actor = await deps.actor(session.userId);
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
