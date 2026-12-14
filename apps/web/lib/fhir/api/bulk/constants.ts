// lib/fhir/api/bulk/constants.ts
//
// Numbers of the bulk export package (P7-C) that the contract's constants.ts doesn't hold. Not
// settings: change them here and in the plan together.

/** An export nobody has polled for this long is cancelled, so it can't hold the server's slots. */
export const BULK_IDLE_CANCEL_MIN = 60;

/** Retry-After on a kick-off refused because an export is already running (RD12, S6). */
export const BULK_BUSY_RETRY_AFTER_S = 30;

/** Where an export folder lives in object storage, under the environment prefix. */
export const API_EXPORT_FOLDER = "fhir-api-export";
