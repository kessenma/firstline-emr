// lib/fhir/pull/types.ts
// Shapes of a `pull` job (P3-B): its options, its cursor between steps, and what the step needs
// from the outside (database, OpenEMR client, object storage, clock), so tests can swap each one.
// Content-free: no patient data in options, cursor or report; only ids, keys, counts and times.

import type { FhirConnection, FhirJob } from "@/db/schema/dataExchange";
import type { StepContext, StepResult } from "../jobs/types";
import type { FhirClient } from "../remote/types";
import type { ImportObjectStore } from "../import/store";

/** `fhir_jobs.options` of a pull job. */
export interface PullJobOptions {
  /** `_since` sent with the export: the last finished pull's server time; null = everything. */
  since: string | null;
  connectionId: string;
  /** external_identifiers.system for the import: the connection's base URL (connectionSystem). */
  sourceSystem: string;
  /** Mission for imported patients (same rule as a file import), or null. */
  missionId?: string | null;
  /** The export's `transactionTime` (server clock), written once the export is done. */
  transactionTime?: string | null;
  /** Kept here because the apply step replaces the report (see recordPullDone). */
  pull?: PullSummary;
  /** Possible-duplicate choices, added by the confirm route like a file import. */
  decisions?: unknown;
}

/** JobReport.pull (jobs/types.ts). */
export interface PullSummary {
  since: string | null;
  exportStartedAt: string | null;
  files: number;
  medicineSearches: number;
}

/** One object this job stored under its prefix. */
export interface StoredFile {
  key: string;
  /** Resource type of the export file, or "MedicationRequest" for searched medicines. */
  type: string;
  lines: number;
}

export type PullStage = "start" | "poll" | "download" | "medicines" | "documents" | "plan";

/** `fhir_jobs.cursor` of a pull job until the import plan takes over. */
export interface PullCursor {
  stage: PullStage;
  /** The export's status URL (Content-Location) and when it started. */
  statusUrl?: string;
  exportStartedAt?: string;
  /** Don't call OpenEMR before this time (Retry-After, or the backoff after a transient error). */
  notBefore?: string | null;
  /** Transient errors in a row; the job fails after MAX_TRANSIENT. */
  transient?: number;
  /** The manifest's files, kept until downloaded. */
  files?: Array<{ type: string; url: string }>;
  transactionTime?: string | null;
  /** Next manifest file to download. */
  fileIndex?: number;
  stored?: StoredFile[];
  /** Lines the export's own MedicationRequest files held (7.0.x has them; 8.6.0 doesn't, V16). */
  exportedMedicines?: number;
  /** Object with one OpenEMR patient id per line, for the medicine searches. */
  patientsKey?: string | null;
  patientCount?: number;
  /** Next patient (index into patientsKey) to search medicines for. */
  medIndex?: number;
  medicineSearches?: number;
  /** Medicines left out on a later pull because OpenEMR says they haven't changed since. */
  medicinesUnchanged?: number;
  /** Patients whose medicine search OpenEMR refused (validation, not found); the pull goes on. */
  medicineFailures?: number;
  /** Lines downloaded so far (all files), checked against the import's unzipped limit. */
  bytes?: number;
  /**
   * Plain-text documents (Phase 4, Q79): the DocumentReference files whose `url`-only text
   * attachments are read from OpenEMR (Binary) and put inline, so the import can make notes.
   */
  docKeys?: string[] | null;
  /** DocumentReference lines (across docKeys) already rewritten. */
  docIndex?: number;
  docTotal?: number;
  /** Documents whose text was read, and ones that couldn't be (too large, refused). */
  docRead?: number;
  docFailures?: number;
  /** PDFs and images put inline (Q79), and ones left out to stay within the import's size limit. */
  fileRead?: number;
  fileOverLimit?: number;
}

/** What the step reads and writes in the database. `dbPullStore` is the real one. */
export interface PullStore {
  connection(): Promise<FhirConnection | null>;
  /** Merges into `fhir_jobs.options` (content-free values only). */
  mergeOptions(jobId: string, patch: Partial<PullJobOptions>): Promise<void>;
  /** OpenEMR ids of patients already linked to this connection (later pulls search their medicines). */
  knownPatientIds(system: string): Promise<string[]>;
  /** A pull that found nothing new still counts as a finished pull. */
  markPulled(connectionId: string, transactionTime: string | null, at: Date): Promise<void>;
  /** Content-free text for the connection's status screen. */
  setConnectionError(connectionId: string, message: string): Promise<void>;
  /**
   * Which of these external ids (of `resourceType`, from this server) Firstline already links to
   * a row: a file brought in earlier isn't downloaded again. Optional; without it every file is read.
   */
  linkedIds?(system: string, resourceType: string, externalIds: string[]): Promise<Set<string>>;
}

/** The part of the OpenEMR client a pull uses. */
export type PullClient = Pick<FhirClient, "startExport" | "pollExport" | "downloadExportFile" | "searchByPatient"> &
  Partial<Pick<FhirClient, "readBinary">>;

export interface PullStepDeps {
  store: PullStore;
  /** The signed-in client for the connection (P3-A). */
  client: (connection: FhirConnection) => Promise<PullClient> | PullClient;
  objects: ImportObjectStore;
  /** Runs the Phase 2 import plan on the combined file (runImportPlan with the app database). */
  plan: (job: FhirJob, ctx: StepContext) => Promise<StepResult>;
  sleep?: (ms: number) => Promise<void>;
}
