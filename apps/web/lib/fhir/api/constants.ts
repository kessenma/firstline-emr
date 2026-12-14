// lib/fhir/api/constants.ts
//
// Numbers the read-only FHIR API runs on (Phase 7; Kyle's limits in Q137, Q135, Q139). Not
// settings: change them here, in the plan and in the docs together.

/** Access token lifetime: SMART says SHOULD NOT exceed 300 s (S1). */
export const TOKEN_TTL_S = 300;
/** Longest a signed assertion may live (`exp` at most this far ahead, S2). */
export const ASSERTION_MAX_S = 300;
/** Leeway for other servers' clocks when checking `exp` (RD5). */
export const CLOCK_LEEWAY_S = 60;
/** Signature algorithms accepted on assertions (S2). */
export const ALGS = ["RS384", "ES384"] as const;
export type ApiAlg = (typeof ALGS)[number];
export const RSA_MIN_BITS = 2048;

/** Key set URL fetch limits (RD4). */
export const JWKS_FETCH_MS = 5_000;
export const JWKS_MAX_BYTES = 65_536;
export const JWKS_CACHE_MAX_S = 3_600;

/** Search paging (RD11). */
export const PAGE_DEFAULT = 50;
export const PAGE_MAX = 200;

/** Request budget per client (RD12, Q137): 300 a minute, bursts of 60. */
export const RATE_PER_MIN = 300;
export const RATE_BURST = 60;
/** Token requests per client and minute (Q137). */
export const TOKEN_RATE_PER_MIN = 30;

/** Bulk export (RD9, RD12, Q135, Q137). */
export const BULK_PER_CLIENT = 1;
export const BULK_PER_SERVER = 2;
export const BULK_STEP_MS = 5_000;
export const BULK_RETRY_AFTER_S = 5;
/** Polls closer together than this get 429. */
export const POLL_MIN_S = 2;
/** Files are kept this long after the export finishes (Q135). */
export const BULK_KEEP_H = 24;

/** `transactionTime` is the kick-off minus this, so a late commit isn't missed (RD10). */
export const TRANSACTION_OVERLAP_MS = 10 * 60 * 1000;

/** Usage rows and deletion records are kept this long (RD13, RD22, Q139). */
export const USAGE_KEEP_DAYS = 90;
export const DELETION_KEEP_DAYS = 365;

/** Entries per `transaction` Bundle line in the `deleted` file (RD19). */
export const DELETED_PER_BUNDLE = 500;

/** Path of the API under the server's address (RD1). */
export const FHIR_API_PATH = "/api/fhir";
/** Path of the token route under the API base (RD2, Q129). */
export const TOKEN_PATH = "auth/token";
