// lib/fhir/api/bulk/index.ts
//
// Bulk export (Phase 7, package P7-C). What other modules wire or call:
//   - `bulkHandlers.export|status|cancel|file` → lib/fhir/api/handlers.ts API_HANDLERS (lead);
//   - `apiExportStep` → jobs/stepModules.ts `defaultSteps.apiExport` (lead);
//   - `cancelClientExports(db, storage, clientId)` → the admin revoke (P7-D), so a revoked client's
//     exports stop and their files go at once (the sweep and the next refused poll do it otherwise);
//   - `beforeRestoreApiExports` / `afterRestoreApiExports` → lib/backup/restoreService.ts (here);
//   - `sweepApiExports` / `maybeSweep` → run by the bulk routes themselves.

export { bulkHandlers, createBulkHandlers, defaultBulkDeps, acceptsGzip, progressText, type BulkDeps } from "./handlers";
export { apiExportStep, createApiExportStep, filterForJob, visibleDeletions, type ApiExportCursor } from "./step";
export { cancelClientExports, cancelExport, type BulkDb, type StoredExportOptions } from "./jobs";
export { sweepApiExports, maybeSweep, type SweepResult } from "./sweep";
export { beforeRestoreApiExports, afterRestoreApiExports } from "./restore";
export { storageServiceBulkStorage, memoryBulkStorage, type BulkStorage } from "./storage";
export { checkKickoff, SYSTEM_EXPORT_TYPES, PATIENT_EXPORT_TYPES } from "./params";
export { BULK_IDLE_CANCEL_MIN, BULK_BUSY_RETRY_AFTER_S } from "./constants";
