// apps/cli/src/openemr/support.ts
// Pieces of the `firstline openemr …` commands that don't talk to a terminal (OpenEMR plan,
// Phase 8 → CD12): the connection route shapes the CLI reads, a request that keeps any status
// (the connection routes answer OpenEMR's refusals as 502 with plain words), the exit code for an
// OpenEMR problem (9 when a person has to act in OpenEMR or a browser), the trusted-certificate
// fingerprint, and turning typed patients and missions into ids through the lookup route.

import { ExitCode, type ExitCodeValue, type LookupResponse } from "@firstline/shared/cli";
import type { HttpClient } from "../http";
import { CliError } from "../output";

export const CONNECTION_PATH = "/api/admin/data-exchange/connection";
export const LOOKUP_PATH = "/api/admin/data-exchange/lookup";
/** The web's own sign-in route: opened in a browser where the admin is signed in (CD12). */
export const SIGN_IN_PATH = `${CONNECTION_PATH}/sign-in`;

// ── Shapes (apps/web/lib/fhir/remote/api.ts; the CLI can't import apps/web) ──

export interface ConnectionViewLike {
  baseUrl: string;
  privateNetwork: boolean;
  caCertificates: Array<{ subject: string; issuer: string; validTo: string; fingerprint256: string }> | null;
  pinnedCertificate: { fingerprint256: string; expiresAt: string | null } | null;
  serverSoftware: string | null;
  serverVersion: string | null;
  fhirVersion: string | null;
  pull: { clientId: string | null; setupPath?: string; lastPullAt: string | null };
  send: {
    clientId: string | null;
    signedIn: boolean;
    signedInAs: string | null;
    refreshTokenExpiresAt: string | null;
    tokenHint: string | null;
    lastSendAt: string | null;
    prescriptions: boolean;
  };
  documentCategory?: string;
  lastOkAt: string | null;
  lastError: string | null;
  counts: { patients: number; listItems: number; notes: number; orders: number };
  createdAt: string;
  [more: string]: unknown;
}

export interface ConnectionAnswer {
  connection: ConnectionViewLike | null;
  configured: boolean;
  notes?: string[];
  callbackUrl?: string | null;
}

export interface CertificateFactsLike {
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  fingerprint256: string;
  selfSigned: boolean;
  namesHost: boolean;
  publiclyTrusted: boolean;
  problem: string | null;
}

export interface TestAnswer {
  ok: boolean;
  message: string;
  fix?: string;
}

export interface ReadinessRowLike {
  patientId: string;
  name?: string;
  recordNumber: string | null;
  ready: boolean;
  reasons: string[];
  alreadySent: boolean;
}

export interface ReadinessAnswer {
  rows: ReadinessRowLike[];
  serverName: string;
}

export type Selection = { patientIds: string[] } | { missionId: string };

// ── OpenEMR problems → exit codes ──

/**
 * Words the routes and jobs use when a person has to act: sign in again, a certificate to check
 * again, a client to enable in OpenEMR (lib/fhir/send/execute.ts STOP_MESSAGES, pull/step.ts
 * PULL_MESSAGES, remote/pinnedCertWords.ts, connection/_lib/rules.ts).
 */
const NEEDS_PERSON = [
  /sign in to openemr/i,
  /refused the stored sign-in/i,
  /certificate (changed|isn't made out|expired|has expired|is only valid|isn't valid)/i,
  /doesn't trust openemr's certificate/i,
  /refused firstline's pull/i,
  /refused the pull client/i,
  /client is enabled/i,
];

export function needsPerson(message: string | null | undefined): boolean {
  return !!message && NEEDS_PERSON.some((re) => re.test(message));
}

/** The line that says what to do next for a needs-a-person message. */
export function personHint(message: string): string {
  if (/sign in/i.test(message) || /sign-in/i.test(message)) return "Sign in again: firstline openemr sign-in";
  if (/certificate/i.test(message)) return "Check OpenEMR's certificate again in Data exchange (OpenEMR connection).";
  return "Fix it in OpenEMR: Admin → System → API Clients, then: firstline openemr test pull";
}

export interface RouteAnswer<T> {
  status: number;
  body: T;
}

function errorText(body: unknown, status: number): { message: string; details: string[] } {
  const b = (body ?? {}) as { error?: unknown; details?: unknown };
  const message = typeof b.error === "string" && b.error ? b.error : `Firstline answered ${status}`;
  const details = Array.isArray(b.details) ? b.details.filter((d): d is string => typeof d === "string") : [];
  return { message, details };
}

/**
 * The exit code for a connection route's refusal (phase-8-cli.md → Exit codes): 9 when OpenEMR
 * needs a person, 6 when nothing is connected or the server isn't set up, else by status.
 */
export function exitCodeForConnection(status: number, message: string): ExitCodeValue {
  if (needsPerson(message)) return ExitCode.OpenEmrNeedsPerson;
  if (status === 404 && /no openemr server is connected/i.test(message)) return ExitCode.NotSetUp;
  if (status === 409 && /connect an openemr server first|isn't set up for this connection/i.test(message)) return ExitCode.NotSetUp;
  if (status === 400 || status === 413 || status === 422) return ExitCode.Usage;
  if (status === 401 || status === 403) return ExitCode.KeyRefused;
  if (status === 404) return ExitCode.NotFound;
  if (status === 409) return ExitCode.WrongState;
  if (status === 501 || status === 503) return ExitCode.NotSetUp;
  // 502: OpenEMR answered with an error, or couldn't be reached.
  return ExitCode.Failed;
}

/**
 * One connection route call. 2xx answers are returned; anything else becomes a CliError with
 * the route's words, its details (\"In OpenEMR: …\") and the exit code above.
 */
export async function callConnection<T>(
  api: HttpClient,
  method: string,
  path: string,
  json?: unknown,
): Promise<RouteAnswer<T>> {
  const res = await api.send(path, { method, json, idempotent: method === "GET" });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (res.status < 400) throw new CliError(ExitCode.Failed, `Firstline's answer to ${path} wasn't JSON`);
    }
  }
  if (res.status >= 200 && res.status < 300) return { status: res.status, body: body as T };
  const { message, details } = errorText(body, res.status);
  const code = exitCodeForConnection(res.status, message);
  const full = details.length ? `${message}\n${details.map((d) => `  ${d}`).join("\n")}` : message;
  const resume = code === ExitCode.OpenEmrNeedsPerson ? personHint(message) : code === ExitCode.NotSetUp && res.status !== 503 ? "Connect first: firstline openemr connect <OpenEMR's address>" : undefined;
  throw new CliError(code, full, resume);
}

// ── Trusted certificate (Q35) ──

/** "sha256:ab:cd…", "AB CD …" or plain hex → "AB:CD:…" (64 hex digits); null otherwise. */
export function normalizeFingerprint(value: string): string | null {
  const hex = value.trim().replace(/^sha-?256:/i, "").replace(/[\s:]/g, "").toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hex)) return null;
  return hex.match(/../g)!.join(":");
}

// ── Patients and missions as typed → ids ──

const LOOKUP_BATCH = 200;

/** "a, b,,c" → ["a", "b", "c"]. */
export function splitList(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Patient ids or record numbers → patient ids; unknown ones stop with exit 4 naming them. */
export async function resolvePatients(api: HttpClient, refs: string[]): Promise<string[]> {
  if (!refs.length) throw new CliError(ExitCode.Usage, "Give at least one patient id or record number.");
  const ids: string[] = [];
  const missing: string[] = [];
  for (let i = 0; i < refs.length; i += LOOKUP_BATCH) {
    const q = new URLSearchParams();
    for (const r of refs.slice(i, i + LOOKUP_BATCH)) q.append("patient", r);
    const res = await api.request<LookupResponse>(`${LOOKUP_PATH}?${q}`);
    for (const p of res.body.patients ?? []) {
      if (p.id) ids.push(p.id);
      else missing.push(p.ref);
    }
  }
  if (missing.length) {
    const shown = missing.slice(0, 10).join(", ");
    throw new CliError(ExitCode.NotFound, `No patient with ${missing.length === 1 ? "this id or record number" : "these ids or record numbers"}: ${shown}${missing.length > 10 ? ", …" : ""}`);
  }
  return [...new Set(ids)];
}

/** A mission by id or exact name: exit 4 when none, exit 2 listing the ids when the name is shared. */
export async function resolveMission(api: HttpClient, typed: string): Promise<{ id: string; name: string }> {
  const q = new URLSearchParams({ mission: typed });
  const res = await api.request<LookupResponse>(`${LOOKUP_PATH}?${q}`);
  const matches = res.body.missions?.[0]?.matches ?? [];
  if (!matches.length) throw new CliError(ExitCode.NotFound, `No mission named "${typed}" (give its id or exact name).`);
  if (matches.length > 1) {
    throw new CliError(
      ExitCode.Usage,
      `${matches.length} missions are named "${typed}"; give one id instead:\n${matches.map((m) => `  ${m.id}`).join("\n")}`,
    );
  }
  return matches[0];
}

/** --mission is repeatable in the table; these commands take one. */
export function oneMission(value: unknown, command: string): string | null {
  if (value === undefined) return null;
  const list = Array.isArray(value) ? value : [value];
  const names = list.filter((v): v is string => typeof v === "string");
  if (names.length > 1) throw new CliError(ExitCode.Usage, `firstline ${command} takes one --mission.`);
  return names[0] ?? null;
}

// ── Text ──

export const when = (iso: string | null | undefined) => (iso ? `${iso.slice(0, 16).replace("T", " ")} UTC` : "never");
export const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "—");

/** The status lines for `firstline openemr status` (no secrets: ids, dates and hints only). */
export function statusLines(c: ConnectionViewLike): string[] {
  const version = [c.serverSoftware ?? "OpenEMR", c.serverVersion].filter(Boolean).join(" ");
  const lines = [`OpenEMR       ${c.baseUrl}`, `  Version     ${version || "unknown"}${c.fhirVersion ? ` · FHIR ${c.fhirVersion}` : ""}`];
  if (c.pinnedCertificate) {
    lines.push(`  Certificate trusted by fingerprint ${c.pinnedCertificate.fingerprint256} (expires ${day(c.pinnedCertificate.expiresAt)})`);
  } else if (c.caCertificates?.length) {
    lines.push(`  Certificate your own authority: ${c.caCertificates.map((a) => a.subject).join("; ")}`);
  } else {
    lines.push("  Certificate checked against the public authorities");
  }
  if (c.privateNetwork) lines.push("  Network     private");
  lines.push(`  Pulling     ${c.pull.clientId ? `client ${c.pull.clientId}` : "not set up"} · last pull ${when(c.pull.lastPullAt)}`);
  if (c.send.signedIn) {
    const until = c.send.refreshTokenExpiresAt ? ` until ${day(c.send.refreshTokenExpiresAt)}` : "";
    lines.push(`  Sending     signed in${c.send.signedInAs ? ` as ${c.send.signedInAs}` : ""}${until} · last send ${when(c.send.lastSendAt)}`);
    if (!c.send.prescriptions) lines.push("              prescriptions wait for a new sign-in (firstline openemr sign-in)");
  } else {
    lines.push(`  Sending     not signed in (firstline openemr sign-in) · last send ${when(c.send.lastSendAt)}`);
  }
  lines.push(`  Last check  ${c.lastError ? `problem: ${c.lastError}` : `ok ${when(c.lastOkAt)}`}`);
  const n = c.counts;
  lines.push(`  Linked      ${n.patients} patients · ${n.listItems} list items · ${n.notes} notes · ${n.orders} orders`);
  return lines;
}

/** A record number as the web shows it ("000068"), or a short id. */
export function patientLabel(row: { patientId: string; recordNumber: string | null } | undefined, id: string): string {
  if (row?.recordNumber) return `no. ${row.recordNumber}`;
  return `patient ${id.slice(0, 8)}`;
}
