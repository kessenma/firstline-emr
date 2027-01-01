// Docs: https://docs.firstline.care/command-line/troubleshooting/
// apps/cli/src/http.ts
// The CLI's HTTP client (OpenEMR plan, Phase 8 → CD7): JSON in and out, the bearer token, and
// retries. Network errors and 5xx are retried with backoff (or the server's Retry-After) for up
// to 2 minutes, then the command stops with exit 8 and a resume line. A 503 that the app itself
// answers with a JSON error ("not set up") is not retried: it is exit 6. TLS failures are not
// retried. Requests that aren't safe to repeat are retried only when the connection never opened.

import { ExitCode, type ExitCodeValue } from "@firstline/shared/cli";
import { CliError, isAbort, type Runtime } from "./output";

/** CD7: how long to keep retrying an unreachable or failing server. */
export const RETRY_BUDGET_MS = 2 * 60 * 1000;
const BACKOFF_CAP_MS = 15_000;

export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** (attempt - 1), BACKOFF_CAP_MS);
}

/** Retry-After as milliseconds (seconds or an HTTP date), or null. */
export function retryAfterMs(value: string | null, now: Date): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, at - now.getTime());
}

/** The exit code for an answer that isn't retried (phase-8-cli.md → Exit codes). */
export function exitCodeForStatus(status: number): ExitCodeValue {
  if (status === 400 || status === 413 || status === 422) return ExitCode.Usage;
  if (status === 401 || status === 403) return ExitCode.KeyRefused;
  if (status === 404) return ExitCode.NotFound;
  if (status === 409) return ExitCode.WrongState;
  if (status === 501 || status === 503) return ExitCode.NotSetUp;
  if (status >= 500) return ExitCode.Unreachable;
  return ExitCode.Failed;
}

/** Codes of a connection that never opened: safe to retry any request. */
const NOT_CONNECTED = new Set([
  "ECONNREFUSED",
  "ConnectionRefused",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "FailedToOpenSocket",
  "UND_ERR_CONNECT_TIMEOUT",
]);

function errorCode(err: unknown): string {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return String(e?.cause?.code ?? e?.code ?? "");
}

function isTlsFailure(code: string): boolean {
  return (
    code.startsWith("ERR_TLS") ||
    code.startsWith("ERR_SSL") ||
    code.includes("CERT") ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "UNABLE_TO_GET_ISSUER_CERT_LOCALLY"
  );
}

export interface RequestOptions {
  method?: string;
  /** Sent as JSON. */
  json?: unknown;
  /** Sent as an urlencoded form; a function is called again for each attempt (a fresh value). */
  form?: Record<string, string> | (() => Record<string, string>);
  /** Sent as multipart/form-data (an upload); fetch sets the boundary. */
  multipart?: FormData;
  /** Default: true for GET, HEAD and DELETE, false for other methods. */
  idempotent?: boolean;
  /** Send the bearer token (default: when the client has one). */
  auth?: boolean;
  /**
   * false: a 429 is answered at once, for a limit the command explains itself (`notices send`'s
   * once a minute), instead of being waited out as "not answering". Default true.
   */
  waitOnTooMany?: boolean;
}

export interface ApiResponse<T> {
  status: number;
  headers: Headers;
  body: T;
}

export interface HttpClientOptions {
  /** Returns the bearer token; `force` asks for a fresh one (after a 401). */
  authorize?: (force: boolean) => Promise<string>;
  retryBudgetMs?: number;
  /** Called before each retry wait with a short reason (shown as progress). */
  onRetry?: (message: string) => void;
  userAgent?: string;
}

/**
 * The error text of a route's answer: `{ error, details }` (lib/fhir/jobs/api.ts), or the token
 * route's OAuth form `{ error: "invalid_client", error_description }`, whose description is the
 * sentence to show ("This key expired on …"); the bare code says nothing to a person.
 */
export function messageFrom(status: number, text: string): string {
  try {
    const body = JSON.parse(text) as { error?: unknown; error_description?: unknown; details?: unknown };
    if (typeof body.error_description === "string" && body.error_description.trim()) return body.error_description.trim();
    if (typeof body.error === "string" && body.error) {
      const details = Array.isArray(body.details) ? body.details.filter((d) => typeof d === "string") : [];
      return details.length ? `${body.error} (${details.join("; ")})` : body.error;
    }
  } catch {
    // Not JSON: a proxy page, say. Its text isn't shown.
  }
  return `Firstline answered ${status}`;
}

function isJsonError(text: string): boolean {
  try {
    const body = JSON.parse(text) as { error?: unknown };
    return typeof body?.error === "string";
  } catch {
    return false;
  }
}

export class HttpClient {
  readonly base: string;

  constructor(
    base: string,
    private readonly rt: Runtime,
    private readonly opts: HttpClientOptions = {},
  ) {
    this.base = base.replace(/\/+$/, "");
  }

  /**
   * One request with retries. Answers 2xx (and 3xx) are returned; everything else throws a
   * CliError carrying the route's error text and the exit code.
   */
  async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const res = await this.send(path, options);
    const text = await res.text();
    if (res.status >= 400) throw new CliError(exitCodeForStatus(res.status), messageFrom(res.status, text));
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        throw new CliError(ExitCode.Failed, `Firstline's answer to ${path} wasn't JSON`);
      }
    }
    return { status: res.status, headers: res.headers, body: body as T };
  }

  /**
   * The request with retries and the token refresh, returning the final Response whatever its
   * status (used where any answer is information, e.g. doctor). Throws exit 8 after the budget.
   */
  async send(path: string, options: RequestOptions = {}): Promise<Response> {
    const method = options.method ?? "GET";
    const idempotent = options.idempotent ?? ["GET", "HEAD", "DELETE"].includes(method);
    const useAuth = options.auth ?? !!this.opts.authorize;
    const budget = this.opts.retryBudgetMs ?? RETRY_BUDGET_MS;
    let firstFailure: number | null = null;
    let attempt = 0;
    let refreshed = false;
    let lastProblem = "";

    for (;;) {
      if (this.rt.signal.aborted) throw this.rt.signal.reason ?? new DOMException("Aborted", "AbortError");
      const headers: Record<string, string> = { accept: "application/json" };
      if (this.opts.userAgent) headers["user-agent"] = this.opts.userAgent;
      let body: string | FormData | undefined;
      if (options.json !== undefined) {
        headers["content-type"] = "application/json";
        body = JSON.stringify(options.json);
      } else if (options.form) {
        headers["content-type"] = "application/x-www-form-urlencoded";
        body = new URLSearchParams(typeof options.form === "function" ? options.form() : options.form).toString();
      } else if (options.multipart) {
        body = options.multipart;
      }
      if (useAuth && this.opts.authorize) headers.authorization = `Bearer ${await this.opts.authorize(refreshed)}`;

      let wait: number | null = null;
      try {
        const res = await this.rt.fetch(this.base + path, { method, headers, body, signal: this.rt.signal, redirect: "manual" });
        if (res.status === 401 && useAuth && this.opts.authorize && !refreshed) {
          // A token can lapse between requests (5 minutes); ask for a new one once.
          await res.body?.cancel();
          refreshed = true;
          continue;
        }
        // 502 and 503 from a proxy mean the app wasn't reached; 500 and 504 may come after the
        // app did the work, so only requests safe to repeat retry them. A 502 the app answers
        // itself with a JSON error is another server's refusal (the OpenEMR connection routes,
        // lib/fhir/remote/api.ts): not retried, like the app's own 503.
        const retryable =
          (res.status === 429 && options.waitOnTooMany !== false) ||
          (res.status === 502 && !isJsonError(await res.clone().text())) ||
          (idempotent && (res.status === 500 || res.status === 504)) ||
          (res.status === 503 && (res.headers.has("retry-after") || !isJsonError(await res.clone().text())));
        if (!retryable) return res;
        wait = retryAfterMs(res.headers.get("retry-after"), this.rt.now());
        lastProblem = `answer ${res.status}`;
        await res.body?.cancel();
      } catch (err) {
        if (isAbort(err)) throw err;
        const code = errorCode(err);
        if (isTlsFailure(code)) {
          throw new CliError(ExitCode.Unreachable, `Couldn't make a secure connection to ${this.base} (${code}).`);
        }
        if (!idempotent && !NOT_CONNECTED.has(code)) {
          throw new CliError(ExitCode.Unreachable, `The connection to ${this.base} broke (${code || "network error"}); the request may or may not have arrived.`);
        }
        lastProblem = code || "network error";
      }

      // Retry, within the budget.
      const now = this.rt.now().getTime();
      firstFailure ??= now;
      const left = budget - (now - firstFailure);
      attempt++;
      if (left <= 0) break;
      const delay = Math.min(wait ?? backoffMs(attempt), left);
      this.opts.onRetry?.(`${this.base} not answering (${lastProblem}); trying again in ${Math.ceil(delay / 1000)} s`);
      await this.rt.sleep(delay, this.rt.signal);
    }
    const minutes = Math.round(budget / 60000);
    const span = minutes >= 1 ? `${minutes} minute${minutes === 1 ? "" : "s"}` : `${Math.round(budget / 1000)} seconds`;
    throw new CliError(ExitCode.Unreachable, `Couldn't reach ${this.base} for ${span} (last: ${lastProblem}).`);
  }
}
