// lib/fhir/jobs/api.ts
// Route shapes for the admin data exchange API (P2-C builds them, P2-D calls them). Admin only.
//
//   POST /api/admin/data-exchange/jobs
//        JSON { kind: "export_all", missionIds?: uuid[], types?: string[] } → JobResponse (201)
//             (Phase 8: optional narrowing; without it every chart and type, as before)
//        multipart form: kind=import_file, file=<.json|.ndjson|.zip>,
//                        missionId=<uuid, optional>                    → JobResponse (201)
//   GET  /api/admin/data-exchange/jobs?limit=20                        → JobListResponse
//   GET  /api/admin/data-exchange/jobs/{id}                            → JobResponse
//   POST /api/admin/data-exchange/jobs/{id}/step                       → JobResponse
//        Runs one step (within the budget) when the job is steppable; otherwise returns it as is.
//        A job another caller holds answers 200 with the current state (no double apply).
//   POST /api/admin/data-exchange/jobs/{id}/confirm   body ConfirmImportRequest → JobResponse
//        Only from awaiting_confirmation; moves to applying. The client then keeps stepping.
//   POST /api/admin/data-exchange/jobs/{id}/undo                       → JobResponse
//        Only for a done import_file / pull job; status becomes undone; report gains `undo`.
//   POST /api/admin/data-exchange/jobs/{id}/cancel                     → JobResponse
//   GET  /api/admin/data-exchange/jobs/{id}/files/{resourceType}       → 302 to a signed link (1 h)
//        export_all only, once done. With ?stream=1 the NDJSON itself, streamed through the app
//        (Phase 8, the command line).
//   GET  /api/admin/data-exchange/jobs/{id}/patient-names              → PatientNamesResponse
//        send only: names of the patients in its report, for a send reopened from Past runs.
//        A read: no data_exchange_log row, and names are never logged (lib/fhir/send/names.ts).
//   GET  /api/admin/data-exchange/practitioners                        → PractitionerListResponse
//
// Errors: { error: string, details?: string[] } with 400 (bad input), 401/403, 404, 409 (wrong
// status for the action), 413 (file too large).

import type { FhirJobKind, FhirJobStatus, JobCounts, JobReport } from "./types";

export interface JobView {
  id: string;
  kind: FhirJobKind;
  status: FhirJobStatus;
  counts: JobCounts;
  report: JobReport | null;
  fileName: string | null;
  fileSize: number | null;
  /** Content-free. */
  error: string | null;
  steps: number;
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** True when the client should call /step again (status steppable and not locked by another). */
  needsStep: boolean;
  /** Import and pull: the mission chosen for the patients it creates, if any (Q55). */
  missionId?: string | null;
  /**
   * A FHIR API client's bulk export (kind `api_export`, P7-PAST-RUNS): which client and at which
   * level. Its files belong to that client: no download, no report, never stepped from the page.
   */
  apiExport?: ApiExportView;
  /**
   * Started from the `firstline` command line (Phase 8, CD6): the key's name, shown as "from the
   * command line (<key name>)" next to the admin. Null once the key is gone.
   */
  commandLine?: { keyName: string | null };
  /**
   * An unattended command-line import or pull handed to the admins because of possible duplicates
   * (CD16): Past runs shows "Waiting for an admin" until someone confirms or cancels it.
   */
  handedOver?: boolean;
}

/** The API export's client (null once the client row is gone) and level. */
export interface ApiExportView {
  clientName: string | null;
  level: "system" | "patient" | "group";
}

export interface JobResponse {
  job: JobView;
}
export interface JobListResponse {
  jobs: JobView[];
}

/**
 * GET /api/admin/data-exchange/api-clients/exports?limit=20: API clients' bulk exports, newest
 * first, for their own list under API clients (Kyle, 2026-12-15). Each carries `apiExport`; no
 * report, file or download. `more`: older ones exist (ask again with a larger limit).
 */
export interface ApiExportListResponse {
  exports: JobView[];
  more: boolean;
}

/** A send's patients by id → "First Last"; patients removed since (or unnamed) are left out. */
export interface PatientNamesResponse {
  names: Record<string, string>;
}

export interface ConfirmImportRequest {
  /** One per possible duplicate in the report; missing ones default to "new". */
  decisions?: Array<{ incomingKey: string; decision: "merge" | "new" }>;
}

export interface PractitionerView {
  id: string;
  sourceSystem: string;
  /** The source's name when the file named its organization, else null. */
  sourceName?: string | null;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  recordCount: number;
  linkedUserId: string | null;
  createdAt: string;
}
export interface PractitionerListResponse {
  practitioners: PractitionerView[];
}

/** Limits enforced on upload. */
export const IMPORT_LIMITS = {
  maxFileBytes: 200 * 1024 * 1024,
  maxUnzippedBytes: 1024 * 1024 * 1024,
  maxFilesInZip: 200,
} as const;

/** Uploaded files are deleted when the job ends, is undone, or after this many days. */
export const UPLOAD_RETENTION_DAYS = 7;

// ── Step functions other packages provide (registered by the runner) ──
//
//   lib/fhir/export/exportAll.ts   export const exportAllStep: StepFunction   (P2-A)
//   lib/fhir/import/steps.ts       export const importPlanStep: StepFunction  (P2-B)
//                                  parse + plan; ends with nextStatus awaiting_confirmation
//                                  export const importApplyStep: StepFunction (P2-B)
//                                  writes in batches; ends with done
//                                  export async function undoImport(jobId: string):
//                                    Promise<{ removed: JobCounts; kept: ReportReason[] }> (P2-B)
//   Confirm decisions are stored by the runner in job.options.decisions before applying.
