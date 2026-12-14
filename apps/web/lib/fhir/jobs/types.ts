// lib/fhir/jobs/types.ts
// The contract for long exchange work (D7): job kinds, statuses, the step function, the report.
// Pure types; no database or Next imports.

import type { FhirJob } from "@/db/schema/dataExchange";
import type { ListItemInput } from "@firstline/shared/clinical";

/** `api_export`: a bulk export an API client started (Phase 7, RD9); stepped by its status polls. */
export const FHIR_JOB_KINDS = ["export_all", "import_file", "pull", "send", "api_export"] as const;
export type FhirJobKind = (typeof FHIR_JOB_KINDS)[number];

export const FHIR_JOB_STATUSES = [
  "queued",
  "running",
  "awaiting_confirmation",
  "applying",
  "done",
  "failed",
  "cancelled",
  "undone",
] as const;
export type FhirJobStatus = (typeof FHIR_JOB_STATUSES)[number];

/** Statuses a step may still move forward. */
export const STEPPABLE_STATUSES: readonly FhirJobStatus[] = ["queued", "running", "applying"];
/** Statuses after which nothing more happens (except undo of a done import). */
export const FINAL_STATUSES: readonly FhirJobStatus[] = ["done", "failed", "cancelled", "undone"];

/** Default time budget for one step call, well under a proxy's request timeout. */
export const DEFAULT_STEP_BUDGET_MS = 8_000;
/** How long a claimed job stays locked if the stepping request dies. */
export const STEP_LOCK_MS = 20_000;

/** Running totals. Keys are free-form (resource types, "failed", …); values are counts. */
export type JobCounts = Record<string, number>;

/**
 * What one step returns. The runner stores `cursor` and `counts`, moves the status, and calls
 * again until `done`. `nextStatus` lets a step park an import at `awaiting_confirmation`.
 */
export interface StepResult<C = Record<string, unknown>> {
  cursor: C | null;
  done: boolean;
  counts: JobCounts;
  nextStatus?: Extract<FhirJobStatus, "running" | "awaiting_confirmation" | "applying" | "done">;
  /** Replaces the stored report when present. */
  report?: JobReport;
  /** Content-free text kept on the job (e.g. a send paused after retries); cleared when absent. */
  error?: string | null;
}

/** Context a step gets besides the job row. */
export interface StepContext {
  /** Milliseconds the step may use before returning with a cursor. */
  budgetMs: number;
  /** Clock, injected for tests. */
  now: () => Date;
  /** This server's public URL (FHIR `meta.source`, identifier systems, fullUrls). */
  serverUrl: string;
}

/** The step function signature every job kind implements. */
export type StepFunction<C = Record<string, unknown>> = (
  job: FhirJob,
  ctx: StepContext,
) => Promise<StepResult<C>>;

// ── Report ──

/** One line of the preview / result for a resource type. */
export interface ReportReason {
  /** Machine code, e.g. "patient_not_imported", "no_date", "unsupported_type". */
  code: string;
  /** Plain words an admin can act on. Never patient content. */
  message: string;
  count: number;
}

export interface ResourceTypeReport {
  /** Will be / was created. */
  new: number;
  /** Matched an earlier import or a sent record (external_identifiers hit). */
  matched: number;
  /** Same name and date of birth as an existing patient: the admin decides. */
  possibleDuplicate: number;
  /** Edited in Firstline since its last import: kept as it is. */
  changedHereKept: number;
  skipped: ReportReason[];
  failed: ReportReason[];
}

export interface PossibleDuplicate {
  /** Index into the job's parsed patients (stable within a job). */
  incomingKey: string;
  /** Existing Firstline patient id. */
  existingPatientId: string;
  /** "merge" uses the existing patient; "new" creates one. Unset until the admin chooses. */
  decision?: "merge" | "new";
  /**
   * The incoming patient for the admin, without a full name: position among the file's patients,
   * initials and birth year ("Patient 3 in the file: O. K., born 1990").
   */
  incomingLabel?: string;
  /** The existing chart by its record number ("record no. 000007"). */
  existingLabel?: string;
}

export interface JobReport {
  /** Per FHIR resource type, e.g. "Patient", "Condition". */
  byType: Record<string, ResourceTypeReport>;
  possibleDuplicates?: PossibleDuplicate[];
  /** Where the file came from: its source system and its single Organization's name, if any. */
  source?: { system: string; name: string | null };
  /** After applying: possible duplicates added to an existing chart, and the records added to them. */
  merged?: { patients: number; records: number };
  /** Record types in the file Firstline doesn't take, with counts (e.g. "Immunization": 4). */
  notTaken?: Record<string, number>;
  /** Content-free notes for the admin ("3 problems had no start date; recorded date used"). */
  notes?: string[];
  /** Export-all: object keys or signed links per resource type, once done. */
  files?: Array<{ resourceType: string; key: string; lines: number }>;
  /** Set when an import was undone. */
  undo?: { removed: JobCounts; kept: ReportReason[]; at: string };
  /** Pull jobs (P3-B): where the export came from and what was fetched. */
  pull?: { since: string | null; exportStartedAt: string | null; files: number; medicineSearches: number };
  /** Send jobs (P3-C, P3-G): one row per patient, in the order sent. */
  send?: SendPatientReport[];
}

/** What happened to one item of a sent patient. */
export type SendItemOutcome =
  | "created"
  | "updated"
  | "unchanged"
  /** Changed in OpenEMR since Firstline last sent it; skipped unless overwrite (D10). */
  | "changed_there"
  /** The other server refused it (validation); `reason` says why, content-free. */
  | "refused"
  /** Not sent by design (support.ts), e.g. family history, vitals before Phase 4. */
  | "not_sent"
  | "failed";

export interface SendItemReport {
  /** "patient", "problem", "allergy", "medication", "surgery", "note", "med_order", … */
  kind: string;
  /** Firstline row id (note id, list item id, …). */
  localId: string;
  outcome: SendItemOutcome;
  /** Plain words; never patient content (no titles, no note text). */
  reason?: string;
}

export interface SendPatientReport {
  patientId: string;
  /** "ready" checked at send time; when false nothing was sent and `reasons` say why. */
  ready: boolean;
  reasons: string[];
  /** OpenEMR's patient id once created or matched. */
  externalId: string | null;
  items: SendItemReport[];
}

export function emptyTypeReport(): ResourceTypeReport {
  return { new: 0, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [] };
}

// ── Mapper interface ──

/** Context every mapper gets. */
export interface MapperContext {
  serverUrl: string;
  now: () => Date;
}

/** Context for reading resources from another system. */
export interface ImportContext extends MapperContext {
  /** The other system's base URL or the file's declared system; `external_identifiers.system`. */
  sourceSystem: string;
}

/**
 * What an incoming resource becomes: an intent the import service carries out, never a database
 * call made by the mapper.
 */
export type WriteIntent =
  | {
      kind: "patient";
      externalId: string;
      fields: Record<string, unknown>;
      warnings: string[];
    }
  | {
      kind: "list_item";
      externalId: string;
      resourceType: string;
      /** External id of the patient the item belongs to. */
      patientExternalId: string;
      item: ListItemInput;
      /** External practitioner id of the author, when the resource names one. */
      authorExternalId?: string;
      warnings: string[];
    }
  | {
      kind: "practitioner";
      externalId: string;
      name: string;
      role?: string | null;
      email?: string | null;
      phone?: string | null;
    }
  | {
      kind: "skip";
      resourceType: string;
      externalId?: string;
      reason: ReportReason["code"];
      message: string;
    };

/**
 * Every mapper module exports `toFhir(row, ctx)`; where import applies, also
 * `fromFhir(resource, ctx)` returning one write intent (or a skip).
 */
export interface Mapper<Row, Resource> {
  toFhir(row: Row, ctx: MapperContext): Resource;
  fromFhir?(resource: Resource, ctx: ImportContext): WriteIntent;
}
