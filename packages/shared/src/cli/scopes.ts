// packages/shared/src/cli/scopes.ts
// What a command-line key may do (OpenEMR plan, Phase 8 → CD5) and the fixed numbers of keys,
// codes and tokens (CD3, CD4, Q144, Q145). Shared by the web routes and the `firstline` CLI.

/**
 * Scopes a command-line key can hold. Listing and reading jobs needs any of them. `api-clients`
 * registers and revokes FHIR API clients, so it decides which systems may read patient records;
 * it is never ticked by default (Kyle, 2026-12-15). `notices:send` sends test notices to test
 * accounts (`firstline notices send`, notification-taps plan D9); never ticked by default either.
 */
export const CLI_SCOPES = ["export", "import", "openemr", "api-clients", "notices:send"] as const;
export type CliScope = (typeof CLI_SCOPES)[number];

/** What a route asks of a CLI token: one scope, or "any" (a key with at least one scope). */
export type CliScopeRequirement = CliScope | "any";

/** Ticked when an admin makes a new key (Q145). */
export const DEFAULT_NEW_KEY_SCOPES: readonly CliScope[] = ["export"];

/** Expiry choices in days (Q144); there is no "never". */
export const KEY_EXPIRY_DAYS = [30, 90, 365] as const;
export type KeyExpiryDays = (typeof KEY_EXPIRY_DAYS)[number];
export const DEFAULT_KEY_EXPIRY_DAYS: KeyExpiryDays = 90;

/** Access tokens start with this, so `withAdmin` can tell them from session tokens (CD4). */
export const CLI_TOKEN_PREFIX = "flc_";
/** Access token lifetime in seconds (CD4). */
export const CLI_TOKEN_TTL_SECONDS = 300;
/** Longest lifetime of a signed assertion, in seconds (CD4). */
export const CLI_ASSERTION_MAX_SECONDS = 300;

/** The one-time pairing code (CD3): handle + secret, shown once, single use. */
export const PAIR_CODE = {
  handleLength: 4,
  secretLength: 10,
  /**
   * Crockford's base 32 (no I, L, O, U): 5 bits a character, so the secret holds 50 bits.
   * Typed input is read case-blind with O as 0 and I or L as 1 (`normalizePairCode`).
   */
  alphabet: "0123456789" + "ABCDEFGHJKMNPQRSTVWXYZ",
  ttlMinutes: 10,
  maxFailures: 5,
} as const;

/**
 * A typed code as handle + secret, or null when it can't be one. Spaces and dashes are ignored
 * ("K7QM-2XRD5-PAHN4"); look-alikes are mapped as Crockford's base 32 does.
 */
export function normalizePairCode(input: string): { handle: string; secret: string } | null {
  const s = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (s.length !== PAIR_CODE.handleLength + PAIR_CODE.secretLength) return null;
  for (const ch of s) if (!PAIR_CODE.alphabet.includes(ch)) return null;
  return { handle: s.slice(0, PAIR_CODE.handleLength), secret: s.slice(PAIR_CODE.handleLength) };
}

export function isCliScope(value: unknown): value is CliScope {
  return typeof value === "string" && (CLI_SCOPES as readonly string[]).includes(value);
}

/** Whether a key holding `granted` may call a route asking for `required`. */
export function scopeAllows(granted: readonly string[], required: CliScopeRequirement): boolean {
  if (required === "any") return granted.some(isCliScope);
  return granted.includes(required);
}

/** True for an `Authorization` value carrying a CLI access token. */
export function isCliBearer(authorization: string | null | undefined): boolean {
  if (!authorization) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  return !!m && m[1].startsWith(CLI_TOKEN_PREFIX);
}
