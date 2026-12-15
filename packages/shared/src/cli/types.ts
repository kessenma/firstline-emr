// packages/shared/src/cli/types.ts
// Wire shapes between the `firstline` CLI and the server (OpenEMR plan, Phase 8 → Routes). Types
// only. Job shapes stay in apps/web/lib/fhir/jobs/api.ts (JobView, JobReport); the CLI's `--json`
// output wraps them (CliResult) without changing them (CD10).

import type { CliScope } from "./scopes";
import type { ExpiryStage } from "./expiry";
import type { ExitCodeValue } from "./exitCodes";

// ── No sign-in ──

/** GET /api/cli/info: no counts, no names (CD13). */
export interface CliInfo {
  /** CLI_CONTRACT of the server. */
  contract: string;
  /** The server's short commit, or null when the build doesn't know it. */
  commit: string | null;
}

// ── Pairing and tokens (CD3, CD4) ──

/** The public half of the key pair `firstline login` makes: an ES384 JWK. Never the private part. */
export interface CliPublicJwk {
  kty: "EC";
  crv: "P-384";
  x: string;
  y: string;
  [extra: string]: unknown;
}

/** POST /api/cli/pair. The code is read from the terminal or stdin, never from an option. */
export interface PairRequest {
  code: string;
  publicJwk: CliPublicJwk;
  cliVersion: string;
}

export interface PairResponse {
  keyId: string;
  /** The server's public address; the assertion's `aud` is `${server}/api/cli/token`. */
  server: string;
  keyName: string;
  userName: string | null;
  scopes: CliScope[];
  expiresAt: string;
}

/** POST /api/cli/token is a form (RD5 style) with these fields. */
export const CLI_TOKEN_FORM = {
  grantType: "client_credentials",
  assertionType: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
} as const;

export interface TokenResponse {
  /** `flc_…`; kept in memory only, never printed or logged. */
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  /** Granted scopes, space-separated. */
  scope: string;
  /** When the key expires; the CLI warns from this, not from its config file (CD15). */
  key_expires_at: string;
  /**
   * In the key's last week (and once expired): the line the CLI prints on stderr (CD15). Optional;
   * the CLI can also build it from `key_expires_at`.
   */
  warning?: string;
}

// ── Keys (admin panel, whoami) ──

export type CliKeyState = "waiting_for_pairing" | "code_expired" | "active" | "expired" | "revoked";

export interface CliKeyView {
  id: string;
  name: string;
  userId: string;
  userName: string | null;
  scopes: CliScope[];
  state: CliKeyState;
  createdAt: string;
  createdByName: string | null;
  /** Until when the pairing code works, while waiting for pairing. */
  pairExpiresAt: string | null;
  pairedAt: string | null;
  /** SHA-256 fingerprint of the public key, once paired. */
  fingerprint: string | null;
  lastUsedAt: string | null;
  /** The address of the last token request, as the reverse proxy reports it (CD18). */
  lastUsedIp: string | null;
  lastCliVersion: string | null;
  expiresAt: string;
  /** The last expiry notice sent to admins (CD15). */
  expiryNoticeStage: ExpiryStage;
  revokedAt: string | null;
  revokedByName: string | null;
}

/** POST /api/admin/data-exchange/cli-keys (web admin only; keys are made for oneself). */
export interface CreateCliKeyRequest {
  name: string;
  scopes: CliScope[];
  expiresInDays: number;
}

export interface CreateCliKeyResponse {
  key: CliKeyView;
  /** Shown once: handle + secret, e.g. "K7QM-2XRD5-PAHN4". Never stored in the clear. */
  code: string;
  /** What to type: `firstline login https://…`. */
  command: string;
}

export interface CliKeyListResponse {
  keys: CliKeyView[];
}

/** GET /api/cli/keys/self (`firstline whoami`, `firstline doctor`). */
export interface CliKeySelfResponse {
  server: string;
  key: CliKeyView;
  /**
   * Server-side setup `firstline doctor` shows (P8-B; contract 1.x addition, optional). Absent:
   * the CLI shows "unknown" for these lines.
   */
  readiness?: CliServerReadiness;
}

/** Setup facts for the key's admin; booleans only, no names or values of settings. */
export interface CliServerReadiness {
  /** Object storage is configured (export all needs it). */
  objectStorage: boolean;
  /** FHIR_CONNECTION_KEY is set (the OpenEMR connection routes answer 503 without it). */
  connectionKey: boolean;
  /** Automatic sending to OpenEMR is on; null when nothing is connected. */
  autoSend?: boolean | null;
}

// ── Data-exchange additions (P8-0) ──

/** POST /api/admin/data-exchange/jobs with kind export_all: optional narrowing (P7-0 filter). */
export interface ExportAllOptions {
  /** Only patients in these missions (ids). */
  missionIds?: string[];
  /** Only these FHIR resource types. */
  types?: string[];
}

/** GET /api/admin/data-exchange/lookup?mission=<name>&patient=<record no.>… (repeatable). */
export interface LookupResponse {
  /** Per mission name asked: the missions with exactly that name (0, 1 or more). */
  missions: Array<{ name: string; matches: Array<{ id: string; name: string }> }>;
  /** Per record number or id asked: the patient id, or null when there is none. */
  patients: Array<{ ref: string; id: string | null }>;
}

/** POST /api/admin/data-exchange/jobs/{id}/hand-over (CD16). */
export interface HandOverResponse<J = Record<string, unknown>> {
  job: J;
  /** False when the notice had already gone out for this job. */
  notified: boolean;
}

// ── The CLI's own output (`--json`, CD10) ──

export type CliWarningCode = "key_expiring" | "key_expired";

export interface CliWarning {
  code: CliWarningCode;
  /** The line printed on stderr. */
  message: string;
  expiresAt: string;
  daysLeft: number;
}

export interface CliBlock {
  /** e.g. "export all". */
  command: string;
  exitCode: ExitCodeValue;
  /** Files written, as given or resolved. */
  files: string[];
  warnings: CliWarning[];
  cliVersion: string;
  contract: string;
  /** The job this run started or followed, if any (also printed on stderr first). */
  jobId?: string;
}

/**
 * The one JSON object `--json` prints. `J` is the web's JobView (lib/fhir/jobs/api.ts); `data`
 * carries other route answers unchanged (whoami, readiness, lookup).
 */
export interface CliResult<J = Record<string, unknown>> {
  cli: CliBlock;
  job?: J;
  jobs?: J[];
  data?: unknown;
  /** Content-free error text from Firstline's routes, when the run failed. */
  error?: string;
}
