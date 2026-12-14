// lib/fhir/remote/api.ts
// Route shapes for the OpenEMR connection (P3-D builds the routes and screens; P3-A/B/C/G provide
// the functions they call). Admin only; every route writes data_exchange_log (D19). When
// FHIR_CONNECTION_KEY isn't set every route answers 503 NotSetUpResponse.
//
//   GET    /api/admin/data-exchange/connection                     → ConnectionResponse
//   POST   /api/admin/data-exchange/connection        body ConnectRequest   → ConnectionResponse (201)
//          Step 1: checks the address (urlRules, then every resolved address), reads metadata and
//          smart-configuration, registers both clients, makes the pull key pair. Replaces nothing:
//          409 if a connection exists (disconnect first).
//   POST   /api/admin/data-exchange/connection/test   body { what: "pull" | "send" } → TestResponse
//   GET    /api/admin/data-exchange/connection/sign-in            → 302 to OpenEMR's authorize URL
//          (PKCE; state and verifier in a short-lived httpOnly cookie)
//   GET    /api/admin/data-exchange/connection/callback?code&state → 302 back to the section
//          Stores the refresh token encrypted, then redirects with ?signedIn=1 or ?signInError=<code>.
//   PATCH  /api/admin/data-exchange/connection        body UpdateConnectionRequest → ConnectionResponse
//          The document category is normalised (400 with the reason if refused). The certificate
//          authority is checked (caCert.ts) and the server is tried with it; a note says how that went.
//          A pinned certificate (Q35) is fetched again and must still match what the admin confirmed
//          (409 if it changed); then the server is tried with it.
//   POST   /api/admin/data-exchange/connection/certificate body CertificateCheckRequest
//          → CertificateCheckResponse. "Check certificate" (Q35): a TLS handshake with the address
//          (the connection's URL rules apply; https only), no request sent; the certificate's facts.
//   DELETE /api/admin/data-exchange/connection                    → 204
//          Forgets keys and tokens; keeps external_identifiers.
//   POST   /api/admin/data-exchange/connection/pull               → JobResponse (201)
//          Creates a `pull` job (lib/fhir/pull createPullJob). The client steps it with the Phase 2
//          job routes (/jobs/{id}/step, /confirm, /undo) like a file import.
//   POST   /api/admin/data-exchange/connection/readiness body SendSelection → ReadinessResponse
//   POST   /api/admin/data-exchange/connection/send   body SendRequest → JobResponse (201)
//          Creates a `send` job (lib/fhir/send createSendJob); stepped with /jobs/{id}/step.
//
// Errors: { error: string, setting?: string, details?: string[] } with 400, 401/403, 404, 409,
// 502 (the other server answered with an error; content-free), 503 (not set up).

import type { JobView } from "../jobs/api";

export interface NotSetUpResponse {
  error: string;
  /** The setting to add: "FHIR_CONNECTION_KEY". */
  setting: string;
}

export interface ConnectRequest {
  baseUrl: string;
  /** "This server is on our private network" (D12). */
  privateNetwork?: boolean;
  /**
   * "This server uses our own certificate authority" (Q54): the CA certificate in PEM, trusted in
   * addition to the public roots for this connection only. Checked (caCert.ts); 400 with the reason.
   */
  caCertificate?: string | null;
  /**
   * "Trust this server's certificate" (Q35): the fingerprint the admin confirmed after "Check
   * certificate". The server fetches the certificate again; 409 if it changed. Not with caCertificate.
   */
  pinnedCertificate?: PinnedCertificateChoice | null;
}

/** The certificate the admin confirmed, by its SHA-256 fingerprint. */
export interface PinnedCertificateChoice {
  fingerprint256: string;
}

/** "Check certificate": a typed address before connecting; nothing for the connected server. */
export interface CertificateCheckRequest {
  baseUrl?: string;
  privateNetwork?: boolean;
}

/** What the admin sees before confirming (never the certificate itself). */
export type { ServerCertificateFacts as CertificateCheckResponse } from "./pinnedCert";

/** The trusted server certificate as the status shows it. */
export interface PinnedCertificateView {
  /** SHA-256, colon-separated hex. */
  fingerprint256: string;
  /** ISO date-time, or null when unknown. */
  expiresAt: string | null;
}

/** A trusted certificate authority as the screen shows it (never the PEM itself). */
export interface CaCertificateView {
  subject: string;
  issuer: string;
  validTo: string;
  /** SHA-256, colon-separated hex. */
  fingerprint256: string;
  selfSigned: boolean;
}

export interface ConnectionView {
  baseUrl: string;
  privateNetwork: boolean;
  /** The organization's own certificate authority this connection trusts, or null (Q54). */
  caCertificates: CaCertificateView[] | null;
  /** The one server certificate trusted by fingerprint instead, or null (Q35). */
  pinnedCertificate: PinnedCertificateView | null;
  serverSoftware: string | null;
  serverVersion: string | null;
  fhirVersion: string | null;
  /** Resource type → interactions, from the server's metadata. */
  capabilities: Record<string, string[]>;
  pull: {
    clientId: string | null;
    /** Public JWK to paste into OpenEMR (safe to show). */
    publicJwk: Record<string, unknown> | null;
    /** OpenEMR menu path where the admin pastes / enables it, in words. */
    setupPath: string;
    lastPullAt: string | null;
  };
  send: {
    clientId: string | null;
    /** True when a refresh token is stored. */
    signedIn: boolean;
    signedInAs: string | null;
    refreshTokenExpiresAt: string | null;
    /** First and last two characters only. */
    tokenHint: string | null;
    lastSendAt: string | null;
    /**
     * The last sign-in allows OpenEMR's prescription API (Q109). False on connections signed in
     * before Firstline asked for it: new prescriptions wait until someone signs in again.
     */
    prescriptions: boolean;
  };
  documentCategory: string;
  lastOkAt: string | null;
  /** Content-free. */
  lastError: string | null;
  /** Counts from external_identifiers for this system. */
  counts: { patients: number; listItems: number; notes: number; orders: number };
  createdAt: string;
}

export interface ConnectionResponse {
  /** null when nothing is connected. */
  connection: ConnectionView | null;
  /** False when FHIR_CONNECTION_KEY is missing; the screen shows what to set. */
  configured: boolean;
}

export interface UpdateConnectionRequest {
  documentCategory?: string;
  /** Replace the trusted certificate authority (PEM), or null to remove it (Q54). */
  caCertificate?: string | null;
  /** Trust this certificate (confirmed after a check), or null to stop trusting it (Q35). */
  pinnedCertificate?: PinnedCertificateChoice | null;
}

export interface TestResponse {
  ok: boolean;
  /** Plain words, e.g. "Pulling works: 18 patients visible." */
  message: string;
  /** The OpenEMR setting to turn on when it failed, e.g. "Administration → Config → Connectors → Enable OpenEMR Standard FHIR REST API". */
  fix?: string;
}

/** Who to send: patients picked by id, or everyone in a mission. */
export type SendSelection = { patientIds: string[] } | { missionId: string };

export interface ReadinessRow {
  patientId: string;
  name: string;
  recordNumber: string | null;
  ready: boolean;
  /** Plain words an admin can act on ("no date of birth"). Empty when ready. */
  reasons: string[];
  /** Already in OpenEMR (has an external id for this connection). */
  alreadySent: boolean;
}

export interface ReadinessResponse {
  rows: ReadinessRow[];
  /** The server the data will go to, for the confirm step. */
  serverName: string;
}

export interface SendRequest {
  selection: SendSelection;
  /** Overwrite records changed in OpenEMR since Firstline last sent them (D10). Default false. */
  overwrite?: boolean;
}

export interface SendJobResponse {
  job: JobView;
}
