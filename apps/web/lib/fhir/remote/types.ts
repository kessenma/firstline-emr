// lib/fhir/remote/types.ts
// The contract for talking to another FHIR server (Phase 3). P3-A builds the OpenEMR client;
// pull (P3-B), send (P3-C) and notes/surgeries (P3-G) code against these types.
//
// Facts from the 8.6.0 test server (fhir-mapping.md → V-rows) the client hides:
//   - creates answer with OpenEMR's own keys, not a FHIR resource and no Location header: the FHIR
//     id is `uuid` (Encounter `euuid`), OpenEMR's row id `pid` / `id` / `eid` (V1);
//   - no versioning: versionId stays "1", If-Match ignored; `meta.lastUpdated` is the only
//     change signal (V7);
//   - refusals are `{"validationErrors": …}` JSON; "not supported" and unreadable bodies are
//     OperationOutcome (V11); error bodies may contain patient text: keep them off the logs;
//   - refresh tokens rotate on every use and last about 3 months; a replaced or revoked one gives
//     401 invalid_request (V6);
//   - bulk export has no MedicationRequest lines and ignores `_type` (V16);
//   - 7.0.x registers with SMART v1 scopes, no private_key_jwt, and answers 200 (V8).

import type { Bundle, FhirResource } from "../types";

// ── Errors ──

export type RemoteErrorKind =
  /** Not signed in, token expired and refresh failed, or revoked: someone signs in again. */
  | "auth"
  /** The server is too old or lacks a needed feature (e.g. no writes for this resource). */
  | "version"
  /** The server refused the content (4xx with a reason). Not retried. */
  | "validation"
  /** Network, timeout, 429, 5xx: retried with backoff. */
  | "transient"
  /** The record isn't there (404 on read/update). */
  | "not_found"
  /** Address refused by the URL rules, TLS failure, or not a FHIR server. */
  | "connection";

export class RemoteError extends Error {
  constructor(
    readonly kind: RemoteErrorKind,
    /** Content-free summary safe to log and show ("Patient: lname too short"). */
    message: string,
    readonly details: {
      status?: number;
      /** The server's own words, may hold patient text: show to admins only, never log. */
      serverMessage?: string;
      /** Field names the server named (OpenEMR validationErrors keys). */
      fields?: string[];
      /** Seconds to wait (Retry-After). */
      retryAfter?: number;
    } = {},
  ) {
    super(message);
    this.name = "RemoteError";
  }
}

// ── Discovery ──

export interface ServerCapabilities {
  baseUrl: string;
  software: string | null;
  version: string | null;
  fhirVersion: string | null;
  /** Resource type → interactions the server lists ("read", "search-type", "create", "update"). */
  resources: Record<string, string[]>;
  /** `.well-known/smart-configuration` endpoints. */
  authorizeUrl: string | null;
  tokenUrl: string | null;
  registrationUrl: string | null;
  /** Scopes the server advertises (decides SMART v1 vs v2 naming). */
  scopesSupported: string[];
  /** The server offers `$export`. */
  bulkExport: boolean;
}

// ── Auth state the client reads and writes (stored encrypted in fhir_connections) ──

export interface PullCredentials {
  clientId: string;
  keyId: string;
  /** Private JWK (decrypted only in memory). */
  privateJwk: JsonWebKey;
}

export interface SendCredentials {
  clientId: string;
  clientSecret?: string | null;
  refreshToken: string;
}

/** Called when a refresh returns a new refresh token; must persist it before the access token is used (V6). */
export type SaveRefreshToken = (refreshToken: string, expiresAt: Date | null) => Promise<void>;

// ── Results ──

export interface CreateResult {
  /** FHIR logical id (OpenEMR: `uuid` / `euuid`). */
  id: string;
  /** OpenEMR's own row id when it gives one (`pid` for Patient, `id`, `eid`), as text. */
  altId: string | null;
  /** `meta.lastUpdated` read back after the write, when available (V7). */
  lastUpdated: string | null;
}

export interface UpdateResult {
  id: string;
  lastUpdated: string | null;
}

export interface ExportJobHandle {
  /** Content-Location of the running export. */
  statusUrl: string;
  startedAt: string;
}

export type ExportPoll =
  | { state: "running"; retryAfter: number; progress?: string }
  | {
      state: "done";
      files: Array<{ type: string; url: string; count?: number }>;
      /** The server's `transactionTime`: the `_since` for the next pull (server clock, not ours). */
      transactionTime?: string;
    }
  | { state: "failed"; message: string };

// ── The client ──

export interface FhirClient {
  capabilities(): Promise<ServerCapabilities>;

  // Pull (system scopes, no user)
  startExport(opts?: { since?: string }): Promise<ExportJobHandle>;
  pollExport(handle: ExportJobHandle): Promise<ExportPoll>;
  /** Streams one NDJSON file. */
  downloadExportFile(url: string): Promise<ReadableStream<Uint8Array>>;
  /** Search one resource type for one patient (V16: medicines per patient). */
  searchByPatient(resourceType: string, patientId: string): Promise<Bundle>;
  /**
   * A document's file by its attachment URL (Binary), at most `maxBytes` (Phase 4 pull: plain-text
   * documents become notes). Optional: stubs and older clients lack it.
   */
  readBinary?(url: string, maxBytes: number): Promise<{ contentType: string | null; bytes: Uint8Array; tooLarge: boolean }>;

  // Send (user scopes from the one sign-in)
  read<T extends FhirResource = FhirResource>(resourceType: string, id: string): Promise<T>;
  create(resource: FhirResource): Promise<CreateResult>;
  update(resource: FhirResource & { id: string }): Promise<UpdateResult>;
}

/** OpenEMR's own (non-FHIR) API, for what FHIR can't write (D20). Same sign-in as sending. */
export interface OpenEmrApi {
  /** OpenEMR's numeric patient id for a FHIR patient uuid (kept as external_alt_id). */
  patientNumericId(patientUuid: string): Promise<string>;
  /**
   * Upload a document; answers `true` without an id (V13). `eid` (OpenEMR's visit number) ties it
   * to that visit: it reads back with `context.encounter` and shows inside the visit (V23).
   */
  uploadDocument(
    pid: string,
    category: string,
    fileName: string,
    body: Uint8Array,
    mimeType: string,
    opts?: { eid?: string | null },
  ): Promise<void>;
  /** File names in a category; an empty category answers 404 → []. */
  listDocuments(pid: string, category: string): Promise<Array<{ id: string; filename: string; docdate: string | null }>>;
  /** Surgery list entry; begdate as `Y-m-d H:i:s` or left out (V17). Returns its uuid / id. */
  createSurgery(pid: string, entry: { title: string; begdate?: string | null; comments?: string | null }): Promise<CreateResult>;
  updateSurgery(pid: string, id: string, entry: { title: string; begdate?: string | null; comments?: string | null; enddate?: string | null }): Promise<UpdateResult>;
  /** Medicine the patient reports, on OpenEMR's medication list (V3, Q19). */
  createMedication(pid: string, entry: { title: string; begdate?: string | null; enddate?: string | null; comments?: string | null }): Promise<CreateResult>;
  updateMedication(pid: string, id: string, entry: { title: string; begdate?: string | null; enddate?: string | null; comments?: string | null }): Promise<UpdateResult>;
  /**
   * OpenEMR's visit number (`eid`) for a visit's FHIR id, read with its own API (the FHIR
   * Encounter carries none). null when the visit isn't there. Optional: older stubs lack it.
   */
  encounterNumber?(patientUuid: string, encounterUuid: string): Promise<string | null>;
  /**
   * A prescription through OpenEMR's own `POST /api/prescription` (Q109, V29): unlike a FHIR
   * create it fills the dose column OpenEMR's Prescriptions card shows. Created active; answers
   * `{id: uuid (its FHIR MedicationRequest id), altId: row id}`. Needs `user/prescription.c`.
   * Optional: stubs and older clients lack it.
   */
  createPrescription?(pid: string, entry: PrescriptionEntry): Promise<CreateResult>;
  /** `GET /api/prescription/:uuid`: the dose column as stored, or null when not there. */
  readPrescription?(uuid: string): Promise<{ uuid: string; dosage: string | null; active: boolean } | null>;
  /**
   * `DELETE /api/prescription/:uuid?patient_uuid=`: OpenEMR sets it inactive (reads back
   * "stopped"); nothing is deleted. There is no update route.
   */
  stopPrescription?(uuid: string, patientUuid: string): Promise<void>;
}

/** One prescription line for OpenEMR's own prescription API (Q109). */
export interface PrescriptionEntry {
  /** Drug name, at most 150 characters (the column's size). */
  drug: string;
  /** RxNorm code when the line is coded with RxNorm. */
  rxnormCode?: string | null;
  /** Dose and frequency as written, at most 100 characters: the card's Details. */
  dosage: string | null;
  /** The whole dose text (no limit): what FHIR reads back as `dosageInstruction.text`. */
  instructions: string | null;
  /** `Y-m-d`: prescribed date (also OpenEMR's required `txDate`). */
  startDate: string | null;
  /** OpenEMR's visit number (`eid`) when the visit was sent. */
  encounter?: string | null;
  /** A note OpenEMR keeps with it (the full name when the drug name was cut). */
  note?: string | null;
}

/** OpenEMR's own-API scope for prescriptions that sending asks for (Q109): create, read, stop, list. */
export const PRESCRIPTION_SCOPE_V2 = "user/prescription.crds";

/**
 * True when a sign-in's granted scopes allow sending prescriptions through OpenEMR's own API:
 * create, read and stop (v2 `user/prescription.c…r…d…`, or v1 `.read` + `.write`).
 */
export function grantsPrescriptionApi(grantedScopes: string | null | undefined): boolean {
  const scopes = (grantedScopes ?? "").split(/\s+/).filter(Boolean);
  const v2 = scopes.some((s) => {
    const m = /^user\/prescription\.([cruds]+)$/.exec(s);
    return !!m && [..."crd"].every((c) => m[1].includes(c));
  });
  return v2 || (scopes.includes("user/prescription.read") && scopes.includes("user/prescription.write"));
}

/**
 * Scopes sending asks for: FHIR writes and OpenEMR's own API in one sign-in (V5, V12). The set the
 * Phase 0 test scripts proved on 8.6.0 (scripts/openemr-test/register-clients.ts). 7.0.x needs the
 * SMART v1 spelling (`.read`/`.write`, V8): convert with a toV1 helper in the client.
 */
const SEND_FHIR_WRITE = ["Patient", "Condition", "AllergyIntolerance", "MedicationRequest", "Encounter", "Observation"];
export const SEND_SCOPES_V2: readonly string[] = [
  "openid",
  "offline_access",
  "api:fhir",
  "api:oemr",
  ...SEND_FHIR_WRITE.flatMap((r) => [`user/${r}.rs`, `user/${r}.cud`]),
  "user/DocumentReference.rs",
  "user/Practitioner.rs",
  "user/patient.crus",
  "user/document.crs",
  "user/surgery.cruds",
  "user/medical_problem.cruds",
  "user/allergy.cruds",
  "user/medication.cruds",
  "user/encounter.crus",
  "user/vital.crus",
  PRESCRIPTION_SCOPE_V2,
];

/** Scopes pulling asks for: system/ read and bulk export, no user (O9). Same as the Phase 0 scripts. */
export const PULL_SCOPES_V2: readonly string[] = [
  "openid",
  "api:fhir",
  ...["Patient", "Condition", "AllergyIntolerance", "MedicationRequest", "Procedure", "Encounter",
    "Observation", "DocumentReference", "Practitioner", "Organization", "Group"].map((r) => `system/${r}.rs`),
  "system/Binary.read",
  "system/*.$export",
  "system/Patient.$export",
  "system/Group.$export",
  "system/*.$bulkdata-status",
];
