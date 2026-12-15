// lib/cli/keys/code.ts
// Pure rules of command-line keys (OpenEMR plan, Phase 8 → CD3–CD5, CD15, CD18): the one-time
// pairing code, its stored hash, the key's state and the view the panel and `whoami` read, the
// access token's shape, and the fixed sentences a refused CLI request gets. No database, no
// clock read: callers pass `now`.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  CLI_TOKEN_PREFIX,
  PAIR_CODE,
  daysLeft,
  expiryStageAt,
  isCliScope,
  type CliKeyState,
  type CliKeyView,
  type CliScope,
  type CliScopeRequirement,
  type ExpiryStage,
} from "@firstline/shared/cli";

// ── Pairing code (CD3) ──

/**
 * `n` characters from the 32-letter pairing alphabet. 32 divides 256, so taking each random byte
 * modulo 32 has no bias.
 */
export function randomCodePart(n: number, random: (size: number) => Buffer = randomBytes): string {
  const bytes = random(n);
  let out = "";
  for (let i = 0; i < n; i++) out += PAIR_CODE.alphabet[bytes[i] % PAIR_CODE.alphabet.length];
  return out;
}

export interface NewPairCode {
  handle: string;
  secret: string;
  /** As shown once: "K7QM-2XRD5-PAHN4". */
  display: string;
}

export function newPairCode(random?: (size: number) => Buffer): NewPairCode {
  const handle = randomCodePart(PAIR_CODE.handleLength, random);
  const secret = randomCodePart(PAIR_CODE.secretLength, random);
  return { handle, secret, display: formatPairCode(handle, secret) };
}

/** handle-first half-second half, the way the panel shows it and `normalizePairCode` reads it. */
export function formatPairCode(handle: string, secret: string): string {
  const half = Math.ceil(secret.length / 2);
  return `${handle}-${secret.slice(0, half)}-${secret.slice(half)}`;
}

/** The stored form of a code's secret, bound to its key so a hash can't be moved to another row. */
export function hashPairSecret(keyId: string, secret: string): string {
  return createHash("sha256").update(`firstline-cli-pair:${keyId.toLowerCase()}:${secret}`, "utf8").digest("hex");
}

export function pairSecretMatches(keyId: string, secret: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const a = Buffer.from(hashPairSecret(keyId, secret), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function pairExpiresAt(now: Date): Date {
  return new Date(now.getTime() + PAIR_CODE.ttlMinutes * 60_000);
}

// ── Access tokens (CD4) ──

/** A fresh `flc_…` token; only its SHA-256 is stored. */
export function newAccessToken(): string {
  return `${CLI_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The `flc_` token of an Authorization header, or null. */
export function cliBearer(authorization: string | null | undefined): string | null {
  if (!authorization) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!m || !m[1].startsWith(CLI_TOKEN_PREFIX) || m[1].length > 200) return null;
  return m[1];
}

// ── Keys ──

/** Days a new key may last (Q144); anything else is refused. */
export function keyExpiresAt(now: Date, days: number): Date {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

/** SHA-256 JWK thumbprint (RFC 7638) of an EC public key, base64url. */
export function jwkThumbprint(jwk: { crv: unknown; kty: unknown; x: unknown; y: unknown }): string {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return createHash("sha256").update(canonical, "utf8").digest("base64url");
}

export interface KeyRowForState {
  revokedAt: Date | null;
  publicJwk: unknown;
  pairHandle: string | null;
  pairExpiresAt: Date | null;
  pairFailures: number;
  expiresAt: Date;
}

export function keyState(row: KeyRowForState, now: Date): CliKeyState {
  if (row.revokedAt) return "revoked";
  if (row.publicJwk) return row.expiresAt.getTime() <= now.getTime() ? "expired" : "active";
  if (
    !row.pairHandle ||
    !row.pairExpiresAt ||
    row.pairExpiresAt.getTime() <= now.getTime() ||
    row.pairFailures >= PAIR_CODE.maxFailures
  ) {
    return "code_expired";
  }
  return "waiting_for_pairing";
}

export interface KeyRowForView extends KeyRowForState {
  id: string;
  name: string;
  userId: string;
  scopes: string[];
  createdAt: Date;
  pairedAt: Date | null;
  fingerprint: string | null;
  lastUsedAt: Date | null;
  lastUsedIp: string | null;
  lastCliVersion: string | null;
  expiryNoticeStage: number;
}

export function toCliKeyView(
  row: KeyRowForView,
  names: { userName: string | null; createdByName: string | null; revokedByName: string | null },
  now: Date,
): CliKeyView {
  const state = keyState(row, now);
  return {
    id: row.id,
    name: row.name,
    userId: row.userId,
    userName: names.userName,
    scopes: row.scopes.filter(isCliScope),
    state,
    createdAt: row.createdAt.toISOString(),
    createdByName: names.createdByName,
    pairExpiresAt: state === "waiting_for_pairing" ? (row.pairExpiresAt?.toISOString() ?? null) : null,
    pairedAt: row.pairedAt?.toISOString() ?? null,
    fingerprint: row.fingerprint,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    lastUsedIp: row.lastUsedIp,
    lastCliVersion: row.lastCliVersion,
    expiresAt: row.expiresAt.toISOString(),
    expiryNoticeStage: Math.min(4, Math.max(0, row.expiryNoticeStage)) as ExpiryStage,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    revokedByName: names.revokedByName,
  };
}

// ── Words ──

/** "14 Mar 2027" (UTC), as notices and refusals write a key's date. */
export function keyDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** A CLI token on a route that doesn't take one (every admin route outside data exchange too). */
export const CLI_NOT_ON_THIS_ROUTE = "A command-line key can't be used here";

export const NEW_KEY_HINT = "Make a new key in Data exchange and run firstline login again.";

export const CLI_MESSAGES = {
  tokenUnknown: "This command-line token has expired or isn't known here. Run the command again.",
  revoked: `This key was revoked. ${NEW_KEY_HINT}`,
  notPaired: `This key isn't paired. ${NEW_KEY_HINT}`,
  notAdmin: "The account this key belongs to is no longer an active admin, so the key can't be used.",
  expired: (expiresAt: Date) => `This key expired on ${keyDate(expiresAt)}. ${NEW_KEY_HINT}`,
} as const;

const SCOPE_WORDS: Record<CliScope, string> = {
  export: "export",
  import: "import",
  openemr: "work with OpenEMR",
};

export function missingScopeMessage(required: CliScopeRequirement | readonly CliScope[]): string {
  const list = typeof required === "string" ? (required === "any" ? [] : [required]) : [...required];
  if (!list.length) return `This key has no permissions. ${NEW_KEY_HINT}`;
  const words = list.map((s) => SCOPE_WORDS[s]).join(" or ");
  return `This key may not ${words}. Make a new key that may, in Data exchange.`;
}

/** The stderr line the CLI prints in a key's last week (CD15), also sent in the token answer. */
export function expiryWarning(expiresAt: Date, now: Date): string | null {
  const stage = expiryStageAt(expiresAt, now);
  if (stage === 0) return null;
  if (stage === 4) return CLI_MESSAGES.expired(expiresAt);
  const days = daysLeft(expiresAt, now);
  const when = stage === 3 ? "within 24 hours" : `in ${days} day${days === 1 ? "" : "s"}`;
  return `This key expires ${when} (${expiresAt.toISOString().slice(0, 10)}). ${NEW_KEY_HINT}`;
}

/** A CLI version as sent by the CLI (`cli_version`, or `User-Agent: firstline/<v>`); else null. */
export function cliVersionFrom(form: string | null | undefined, userAgent: string | null | undefined): string | null {
  const ok = (v: string | null | undefined) => (v && /^[0-9A-Za-z.+-]{1,32}$/.test(v) ? v : null);
  const fromForm = ok(form?.trim());
  if (fromForm) return fromForm;
  const m = /(?:^|\s)firstline\/(\S+)/i.exec(userAgent ?? "");
  return ok(m?.[1]);
}
