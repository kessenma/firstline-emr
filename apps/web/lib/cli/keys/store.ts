// Docs: https://docs.firstline.care/command-line/keys/
// lib/cli/keys/store.ts
// Command-line keys in the database (OpenEMR plan, Phase 8 → CD3–CD6, CD9, CD14, CD15, CD18):
// create (with the one-time code), list, revoke, pair, issue 5-minute tokens, check a token on
// each request, and the key's own view (`whoami`). Every function takes the database and the
// time, so the DB tests drive them with a scratch database and a moved clock.
//
//   Pair: the code's handle finds the row; the secret's hash must match within 10 minutes; five
//   wrong secrets kill the code. Unknown, wrong and expired codes are counted in one
//   `cli_pair_failed` log row per hour (CD9), never one row per attempt.
//   Token: P7-A's assertion checks (lib/fhir/api/auth/assertion.ts) against the key's public key,
//   `aud` = <server>/api/cli/token; the `jti` is kept in cli_assertions; then, with the key row
//   locked, revoked / expired / owner no longer an admin are refused and the key's budget
//   (rate_tokens/rate_at, 30 a minute) is taken. Only the token's SHA-256 is stored.
//   Check: every request re-reads the token, the key and the user (CD4).

import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { admins, testAccounts, users } from "@/db/schema";
import { joinedTestAccount, testAccountEnded } from "@/lib/testAccounts/gate";
import { cliAssertions, cliKeys, cliTokens, dataExchangeLog, type CliKeyRow } from "@/db/schema/dataExchange";
import type { db as appDb } from "@/db";
import {
  CLI_SCOPES,
  CLI_TOKEN_FORM,
  CLI_TOKEN_TTL_SECONDS,
  DEFAULT_KEY_EXPIRY_DAYS,
  KEY_EXPIRY_DAYS,
  PAIR_CODE,
  isCliScope,
  normalizePairCode,
  scopeAllows,
  type CliKeyView,
  type CliScope,
  type CliScopeRequirement,
  type CreateCliKeyResponse,
  type PairResponse,
  type TokenResponse,
} from "@firstline/shared/cli";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { verifyClientAssertion, type AssertionClient, type AssertionFailure } from "@/lib/fhir/api/auth/assertion";
import { parseKeySet } from "@/lib/fhir/api/auth/keys";
import { takeRequest, type RateState } from "@/lib/fhir/api/rules";
import { checkExpiryNotices, dismissKeyNotices, type Notifier } from "../notices";
import {
  CLI_MESSAGES,
  NEW_KEY_HINT,
  cliVersionFrom,
  expiryWarning,
  hashAccessToken,
  hashPairSecret,
  jwkThumbprint,
  keyExpiresAt,
  missingScopeMessage,
  newAccessToken,
  newPairCode,
  pairExpiresAt,
  pairSecretMatches,
  toCliKeyView,
} from "./code";

export type CliDb = Pick<typeof appDb, "select" | "insert" | "update" | "delete" | "execute" | "transaction">;

/** The path of the token route; the assertion's `aud` is the server's address plus this. */
export const CLI_TOKEN_PATH = "/api/cli/token";
/** Tokens a key may get per minute (Security → Brute force). */
export const TOKEN_RATE_PER_MIN = 30;
/** Pairing attempts per minute per server process (Security → Brute force). */
export const PAIR_RATE_PER_MIN = 30;
/** Expired tokens and used assertions deleted per token request, per table. */
export const PRUNE_BATCH = 200;
/** Longest key name. */
export const KEY_NAME_MAX = 80;

export interface CliActor {
  userId: string;
  name: string | null;
}

export function cliTokenUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/+$/, "")}${CLI_TOKEN_PATH}`;
}

// ── Log (CD9) ──

type CliLogAction = "cli_key_created" | "cli_key_paired" | "cli_key_revoked" | "cli_pair_failed";

async function logCli(
  db: Pick<CliDb, "insert">,
  entry: {
    action: CliLogAction;
    userId: string | null;
    userName: string | null;
    cliKeyId: string | null;
    counts?: Record<string, number>;
    detail?: string;
  },
): Promise<void> {
  try {
    await db.insert(dataExchangeLog).values({
      action: entry.action,
      outcome: "succeeded",
      userId: entry.userId,
      userName: entry.userName,
      cliKeyId: entry.cliKeyId,
      counts: entry.counts ?? null,
      detail: entry.detail ?? null,
    });
  } catch {
    console.error(`[cli-keys] could not write the exchange log for ${entry.action}`);
  }
}

export type PairFailure = "unknown" | "wrong" | "expired" | "locked" | "refused";

/**
 * Failed pairing attempts, counted in one log row per hour (CD9): `counts.failures` plus one
 * count per reason. The advisory lock keeps two requests from starting two rows for one hour.
 */
export async function countPairFailure(db: CliDb, now: Date, reason: PairFailure): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('cli_pair_failed'))`);
      const hourStart = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
      const [row] = await tx
        .select({ id: dataExchangeLog.id, counts: dataExchangeLog.counts })
        .from(dataExchangeLog)
        .where(and(eq(dataExchangeLog.action, "cli_pair_failed"), sql`${dataExchangeLog.createdAt} >= ${hourStart.toISOString()}::timestamptz`))
        .orderBy(desc(dataExchangeLog.createdAt))
        .limit(1);
      if (row) {
        const c = { ...(row.counts ?? {}) };
        c.failures = (c.failures ?? 0) + 1;
        c[reason] = (c[reason] ?? 0) + 1;
        await tx.update(dataExchangeLog).set({ counts: c }).where(eq(dataExchangeLog.id, row.id));
      } else {
        await tx.insert(dataExchangeLog).values({
          action: "cli_pair_failed",
          outcome: "failed",
          counts: { failures: 1, [reason]: 1 },
          detail: "failed pairing attempts this hour",
          createdAt: now,
        });
      }
    });
  } catch {
    console.error("[cli-keys] could not count a failed pairing attempt");
  }
}

// ── Names ──

async function namesOf(db: Pick<CliDb, "select">, ids: Array<string | null>): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (!unique.length) return names;
  const rows = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(inArray(users.id, unique));
  for (const r of rows) {
    const n = `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim();
    if (n) names.set(r.id, n);
  }
  return names;
}

async function viewsOf(db: Pick<CliDb, "select">, rows: CliKeyRow[], now: Date): Promise<CliKeyView[]> {
  const names = await namesOf(db, rows.flatMap((r) => [r.userId, r.createdById, r.revokedById]));
  return rows.map((r) =>
    toCliKeyView(
      r,
      {
        userName: names.get(r.userId) ?? null,
        createdByName: r.createdById ? (names.get(r.createdById) ?? null) : null,
        revokedByName: r.revokedById ? (names.get(r.revokedById) ?? null) : null,
      },
      now,
    ),
  );
}

async function loadKey(db: Pick<CliDb, "select">, id: string): Promise<CliKeyRow | null> {
  const [row] = await db.select().from(cliKeys).where(eq(cliKeys.id, id)).limit(1);
  return row ?? null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Create, list, revoke (web admin only) ──

export interface ParsedCreate {
  name: string;
  scopes: CliScope[];
  days: number;
}

export function parseCreateRequest(body: unknown): ParsedCreate {
  if (!body || typeof body !== "object") throw new JobApiError(400, "Send { name, scopes, expiresInDays }");
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new JobApiError(400, "Give the key a name, such as the machine it is for");
  if (name.length > KEY_NAME_MAX) throw new JobApiError(400, `A key name can be at most ${KEY_NAME_MAX} characters`);
  if (!Array.isArray(b.scopes) || !b.scopes.every(isCliScope)) {
    throw new JobApiError(400, `Scopes must be some of ${CLI_SCOPES.join(", ")}`);
  }
  const scopes = CLI_SCOPES.filter((s) => (b.scopes as string[]).includes(s));
  if (!scopes.length) throw new JobApiError(400, "Choose at least one thing the key may do");
  const days = b.expiresInDays === undefined ? DEFAULT_KEY_EXPIRY_DAYS : b.expiresInDays;
  if (typeof days !== "number" || !(KEY_EXPIRY_DAYS as readonly number[]).includes(days)) {
    throw new JobApiError(400, `A key lasts ${KEY_EXPIRY_DAYS.join(", ")} days`);
  }
  return { name, scopes, days };
}

/** Frees the handles of codes that can no longer be used (expired, never paired). */
async function releaseDeadCodes(db: Pick<CliDb, "update">, now: Date): Promise<void> {
  await db
    .update(cliKeys)
    .set({ pairHandle: null, pairSecretHash: null })
    .where(and(isNull(cliKeys.publicJwk), lt(cliKeys.pairExpiresAt, now), sql`${cliKeys.pairHandle} IS NOT NULL`));
}

/** A new key for the signed-in admin (keys are made for oneself), with its code shown once. */
export async function createCliKey(
  db: CliDb,
  actor: CliActor,
  body: unknown,
  opts: { now: Date; serverUrl: string },
): Promise<CreateCliKeyResponse> {
  const req = parseCreateRequest(body);
  await releaseDeadCodes(db, opts.now);
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = crypto.randomUUID();
    const code = newPairCode();
    try {
      const [row] = await db
        .insert(cliKeys)
        .values({
          id,
          userId: actor.userId,
          name: req.name,
          scopes: req.scopes,
          pairHandle: code.handle,
          pairSecretHash: hashPairSecret(id, code.secret),
          pairExpiresAt: pairExpiresAt(opts.now),
          expiresAt: keyExpiresAt(opts.now, req.days),
          createdById: actor.userId,
          createdAt: opts.now,
        })
        .returning();
      await logCli(db, {
        action: "cli_key_created",
        userId: actor.userId,
        userName: actor.name,
        cliKeyId: row.id,
        counts: { days: req.days },
        detail: req.scopes.join(" "),
      });
      const [key] = await viewsOf(db, [row], opts.now);
      return { key, code: code.display, command: `firstline login ${opts.serverUrl.replace(/\/+$/, "")}` };
    } catch (err) {
      // A handle already in use by a live code: draw another.
      if ((err as { code?: string })?.code === "23505" || /cli_keys_pair_handle_unique/.test(String((err as Error)?.message))) continue;
      throw err;
    }
  }
  throw new JobApiError(503, "Couldn't make a pairing code; try again");
}

export async function listCliKeys(db: CliDb, now: Date): Promise<CliKeyView[]> {
  const rows = await db.select().from(cliKeys).orderBy(desc(cliKeys.createdAt)).limit(500);
  const views = await viewsOf(db, rows, now);
  // Live keys first (waiting, active), then expired and revoked; newest first within each.
  const rank = (v: CliKeyView) => (v.state === "active" || v.state === "waiting_for_pairing" ? 0 : 1);
  return views.sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
}

/** Revoke: the key stops at once, stays listed, and its notices go. */
export async function revokeCliKey(
  db: CliDb,
  actor: CliActor,
  id: string,
  opts: { now: Date; notifier?: Notifier },
): Promise<CliKeyView> {
  if (!UUID_RE.test(id)) throw new JobApiError(404, "No such key");
  const [row] = await db
    .update(cliKeys)
    .set({ revokedAt: opts.now, revokedById: actor.userId, pairHandle: null, pairSecretHash: null })
    .where(and(eq(cliKeys.id, id), isNull(cliKeys.revokedAt)))
    .returning();
  if (!row) {
    const existing = await loadKey(db, id);
    if (!existing) throw new JobApiError(404, "No such key");
    return (await viewsOf(db, [existing], opts.now))[0];
  }
  // Its tokens stay until pruned: each request re-reads the key, so they stop now and the CLI
  // hears "This key was revoked" rather than "unknown token".
  await logCli(db, { action: "cli_key_revoked", userId: actor.userId, userName: actor.name, cliKeyId: id });
  await dismissKeyNotices(id, opts.notifier);
  return (await viewsOf(db, [row], opts.now))[0];
}

// ── Pair (CD3) ──

let pairBucket: RateState = { tokens: PAIR_RATE_PER_MIN, at: null };

/** Tests only. */
export function resetPairLimiter(): void {
  pairBucket = { tokens: PAIR_RATE_PER_MIN, at: null };
}

export interface CliAnswer {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

const PAIR_WORDS = {
  badCode: "That isn't a pairing code. It looks like K7QM-2XRD5-PAHN4.",
  badKey: "The CLI must send an ES384 (P-384) public key.",
  wrong: "This code isn't right. Check it, or make a new key in Data exchange.",
  locked: "Too many wrong codes: this code no longer works. Make a new key in Data exchange.",
  expired: "This code has expired. Make a new key in Data exchange.",
  used: "This code was already used. Make a new key in Data exchange.",
  busy: "Too many pairing attempts; wait a minute and try again.",
} as const;

function pairError(status: number, error: string): CliAnswer {
  return { status, body: { error } };
}

/** POST /api/cli/pair { code, publicJwk, cliVersion } → PairResponse. */
export async function pairCliKey(db: CliDb, body: unknown, opts: { now: Date; serverUrl: string }): Promise<CliAnswer> {
  const rate = takeRequest(pairBucket, opts.now, { perMin: PAIR_RATE_PER_MIN, burst: PAIR_RATE_PER_MIN });
  pairBucket = rate.state;
  if (!rate.allowed) return { ...pairError(429, PAIR_WORDS.busy), headers: { "Retry-After": String(rate.retryAfterS ?? 60) } };

  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = typeof b.code === "string" && b.code.length <= 64 ? normalizePairCode(b.code) : null;
  if (!code) return pairError(400, PAIR_WORDS.badCode);
  const jwk = b.publicJwk;
  if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) return pairError(400, PAIR_WORDS.badKey);
  const j = jwk as Record<string, unknown>;
  if (j.kty !== "EC" || j.crv !== "P-384") return pairError(400, PAIR_WORDS.badKey);
  // The key's id is its kid: the assertion's header names it (as iss/sub do).
  const checked = parseKeySet({ kty: "EC", crv: "P-384", x: j.x, y: j.y, kid: "pending", alg: "ES384", use: "sig", ...(("d" in j) ? { d: j.d } : {}) }, { strict: true });
  if (!checked.ok) return pairError(400, checked.problem === "private_key" ? "Send the public key only; the private key stays with the CLI." : PAIR_WORDS.badKey);
  const cliVersion = cliVersionFrom(typeof b.cliVersion === "string" ? b.cliVersion : null, null);

  type Outcome =
    | { kind: "fail"; reason: PairFailure; message: string; status: number }
    | { kind: "ok"; row: CliKeyRow; userName: string | null };
  const outcome: Outcome = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(cliKeys).where(eq(cliKeys.pairHandle, code.handle)).for("update").limit(1);
    if (!row || row.revokedAt) return { kind: "fail", reason: "unknown", message: PAIR_WORDS.wrong, status: 401 } as const;
    if (row.publicJwk) return { kind: "fail", reason: "refused", message: PAIR_WORDS.used, status: 401 } as const;
    if (!row.pairExpiresAt || row.pairExpiresAt.getTime() <= opts.now.getTime()) {
      await tx.update(cliKeys).set({ pairHandle: null, pairSecretHash: null }).where(eq(cliKeys.id, row.id));
      return { kind: "fail", reason: "expired", message: PAIR_WORDS.expired, status: 401 } as const;
    }
    if (row.pairFailures >= PAIR_CODE.maxFailures) {
      return { kind: "fail", reason: "locked", message: PAIR_WORDS.locked, status: 401 } as const;
    }
    if (!pairSecretMatches(row.id, code.secret, row.pairSecretHash)) {
      const failures = row.pairFailures + 1;
      const dead = failures >= PAIR_CODE.maxFailures;
      await tx
        .update(cliKeys)
        .set(dead ? { pairFailures: failures, pairHandle: null, pairSecretHash: null } : { pairFailures: failures })
        .where(eq(cliKeys.id, row.id));
      return { kind: "fail", reason: dead ? "locked" : "wrong", message: dead ? PAIR_WORDS.locked : PAIR_WORDS.wrong, status: 401 } as const;
    }
    if (row.expiresAt.getTime() <= opts.now.getTime()) {
      return { kind: "fail", reason: "refused", message: CLI_MESSAGES.expired(row.expiresAt), status: 401 } as const;
    }
    const owner = await ownerState(tx, row.userId);
    if (!owner.activeAdmin) return { kind: "fail", reason: "refused", message: CLI_MESSAGES.notAdmin, status: 401 } as const;

    const publicJwk = { kty: "EC", crv: "P-384", x: j.x, y: j.y, kid: row.id, alg: "ES384", use: "sig" };
    const [saved] = await tx
      .update(cliKeys)
      .set({
        publicJwk,
        fingerprint: `SHA256:${jwkThumbprint(publicJwk)}`,
        pairedAt: opts.now,
        pairHandle: null,
        pairSecretHash: null,
        pairFailures: 0,
        lastCliVersion: cliVersion,
      })
      .where(eq(cliKeys.id, row.id))
      .returning();
    return { kind: "ok", row: saved, userName: owner.name } as const;
  });

  if (outcome.kind === "fail") {
    await countPairFailure(db, opts.now, outcome.reason);
    return pairError(outcome.status, outcome.message);
  }
  const row = outcome.row;
  await logCli(db, { action: "cli_key_paired", userId: row.userId, userName: outcome.userName, cliKeyId: row.id, detail: cliVersion ?? undefined });
  const answer: PairResponse = {
    keyId: row.id,
    server: opts.serverUrl.replace(/\/+$/, ""),
    keyName: row.name,
    userName: outcome.userName,
    scopes: row.scopes.filter(isCliScope),
    expiresAt: row.expiresAt.toISOString(),
  };
  return { status: 200, body: answer };
}

async function ownerState(db: Pick<CliDb, "select">, userId: string): Promise<{ activeAdmin: boolean; name: string | null }> {
  const [u] = await db
    .select({
      authorized: users.authorized,
      firstName: users.firstName,
      lastName: users.lastName,
      adminId: admins.id,
      email: users.email,
      testUserId: testAccounts.userId,
      testExpiresAt: testAccounts.expiresAt,
    })
    .from(users)
    .leftJoin(admins, eq(admins.userId, users.id))
    .leftJoin(testAccounts, eq(testAccounts.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (!u) return { activeAdmin: false, name: null };
  const name = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || null;
  // A temporary test admin past its time no longer counts as an admin (lib/testAccounts/gate.ts).
  const ended = testAccountEnded({ email: u.email, testAccount: joinedTestAccount(u.testUserId, u.testExpiresAt) });
  return { activeAdmin: !!u.authorized && !!u.adminId && !ended, name };
}

// ── Token (CD4) ──

const TOKEN_HEADERS = { "Cache-Control": "no-store", Pragma: "no-cache" };
export const TOKEN_BODY_MAX_BYTES = 32_768;

function tokenError(status: number, error: string, description: string, retryAfterS?: number): CliAnswer {
  const headers: Record<string, string> = { ...TOKEN_HEADERS };
  if (retryAfterS !== undefined) headers["Retry-After"] = String(Math.max(1, Math.ceil(retryAfterS)));
  return { status, body: { error, error_description: description }, headers };
}

/** The CLI's words for an assertion failure (the FHIR API's speak of "clients"). */
export function assertionWords(failure: AssertionFailure, tokenUrl: string): string {
  switch (failure) {
    case "unknown_client":
    case "unknown_kid":
    case "ambiguous_kid":
    case "key_set":
    case "key_fetch":
    case "jku":
      return `This key isn't known here. ${NEW_KEY_HINT}`;
    case "aud":
      return `This key was paired for another server address (the token URL here is ${tokenUrl}). Run firstline login again.`;
    case "expired":
    case "too_far":
    case "not_yet":
      return "The CLI's request was signed at the wrong time; check this machine's clock.";
    case "replayed":
      return "This signed request was already used; run the command again.";
    case "signature":
      return "The request's signature doesn't match this key. Run firstline login again.";
    default:
      return "The CLI's signed request can't be read. Download the CLI again from this server.";
  }
}

/** Records a used `jti` (CD4); false when this key already used it while it could be accepted. */
export async function useCliJti(db: Pick<CliDb, "execute">, keyId: string, jti: string, keepUntil: Date, now: Date): Promise<boolean> {
  const result = await db.execute(sql`
    INSERT INTO cli_assertions (key_id, jti, expires_at)
    VALUES (${keyId}, ${jti}, ${keepUntil.toISOString()}::timestamptz)
    ON CONFLICT (key_id, jti) DO UPDATE SET expires_at = EXCLUDED.expires_at
      WHERE cli_assertions.expires_at <= ${now.toISOString()}::timestamptz
    RETURNING jti
  `);
  return result.rows.length === 1;
}

/** Deletes up to PRUNE_BATCH expired tokens and used assertions (best effort). */
export async function pruneCliExpired(db: Pick<CliDb, "execute">, now: Date): Promise<void> {
  const at = now.toISOString();
  await db.execute(sql`
    DELETE FROM cli_tokens WHERE token_hash IN (
      SELECT token_hash FROM cli_tokens WHERE expires_at <= ${at}::timestamptz LIMIT ${PRUNE_BATCH})
  `);
  await db.execute(sql`
    DELETE FROM cli_assertions a USING (
      SELECT key_id, jti FROM cli_assertions WHERE expires_at <= ${at}::timestamptz LIMIT ${PRUNE_BATCH}) old
    WHERE a.key_id = old.key_id AND a.jti = old.jti
  `);
}

export interface TokenContext {
  now: Date;
  serverUrl: string;
  /** The caller's address as the reverse proxy reports it (clientIpFrom). */
  ip: string | null;
  userAgent: string | null;
  notifier?: Notifier;
}

/** POST /api/cli/token: the form (as text) → TokenResponse or an OAuth-style error. */
export async function issueCliToken(db: CliDb, formText: string, ctx: TokenContext): Promise<CliAnswer> {
  try {
    await pruneCliExpired(db, ctx.now);
  } catch {
    console.error("[cli-keys] token prune failed");
  }
  if (Buffer.byteLength(formText, "utf8") > TOKEN_BODY_MAX_BYTES) return tokenError(400, "invalid_request", "The request is too large.");
  const form = new URLSearchParams(formText);
  for (const name of ["grant_type", "client_assertion_type", "client_assertion", "cli_version"]) {
    if (form.getAll(name).length > 1) return tokenError(400, "invalid_request", `${name} is given more than once.`);
  }
  if (form.get("grant_type") !== CLI_TOKEN_FORM.grantType) {
    return tokenError(400, "unsupported_grant_type", `grant_type must be ${CLI_TOKEN_FORM.grantType}.`);
  }
  if (form.get("client_assertion_type") !== CLI_TOKEN_FORM.assertionType) {
    return tokenError(401, "invalid_client", `client_assertion_type must be ${CLI_TOKEN_FORM.assertionType}.`);
  }
  const assertion = form.get("client_assertion") ?? "";
  if (!assertion) return tokenError(401, "invalid_client", "client_assertion is required.");
  const tokenUrl = cliTokenUrl(ctx.serverUrl);

  const checked = await verifyClientAssertion(assertion, {
    tokenUrl,
    now: ctx.now,
    loadClient: async (id): Promise<AssertionClient | null> => {
      const row = await loadKey(db, id);
      if (!row || !row.publicJwk) return null;
      return { id: row.id, revokedAt: row.revokedAt, jwks: { keys: [row.publicJwk] }, jwksUrl: null, allowPrivateAddress: false };
    },
    urlKeys: async () => ({ ok: false, problem: "fetch_failed" }) as never,
  });
  if (!checked.ok) {
    // A revoked key says so (the CLI exits 3 with the line to run).
    if (checked.failure === "unknown_client") {
      const iss = assertionIssuer(assertion);
      const row = iss ? await loadKey(db, iss) : null;
      if (row?.revokedAt) return tokenError(401, "invalid_client", CLI_MESSAGES.revoked);
    }
    return tokenError(401, "invalid_client", assertionWords(checked.failure, tokenUrl));
  }
  const keyId = checked.client.id;
  if (!(await useCliJti(db, keyId, checked.claims.jti, checked.keepUntil, ctx.now))) {
    return tokenError(401, "invalid_client", assertionWords("replayed", tokenUrl));
  }
  const cliVersion = cliVersionFrom(form.get("cli_version"), ctx.userAgent);

  type Issued =
    | { kind: "refused"; message: string }
    | { kind: "rate"; retryAfterS: number }
    | { kind: "issued"; token: string; scopes: CliScope[]; expiresAt: Date };
  const issued: Issued = await db.transaction(async (tx) => {
    const [key] = await tx.select().from(cliKeys).where(eq(cliKeys.id, keyId)).for("update").limit(1);
    if (!key || key.revokedAt) return { kind: "refused", message: CLI_MESSAGES.revoked } as const;
    if (!key.publicJwk) return { kind: "refused", message: CLI_MESSAGES.notPaired } as const;
    if (key.expiresAt.getTime() <= ctx.now.getTime()) return { kind: "refused", message: CLI_MESSAGES.expired(key.expiresAt) } as const;
    const owner = await ownerState(tx, key.userId);
    if (!owner.activeAdmin) return { kind: "refused", message: CLI_MESSAGES.notAdmin } as const;

    const rate = takeRequest({ tokens: key.rateTokens, at: key.rateAt }, ctx.now, { perMin: TOKEN_RATE_PER_MIN, burst: TOKEN_RATE_PER_MIN });
    if (!rate.allowed) {
      await tx.update(cliKeys).set({ rateTokens: rate.state.tokens, rateAt: rate.state.at }).where(eq(cliKeys.id, keyId));
      return { kind: "rate", retryAfterS: rate.retryAfterS ?? 2 } as const;
    }
    const scopes = key.scopes.filter(isCliScope);
    const token = newAccessToken();
    await tx.insert(cliTokens).values({
      tokenHash: hashAccessToken(token),
      keyId,
      scopes,
      expiresAt: new Date(ctx.now.getTime() + CLI_TOKEN_TTL_SECONDS * 1000),
      createdAt: ctx.now,
    });
    await tx
      .update(cliKeys)
      .set({
        rateTokens: rate.state.tokens,
        rateAt: rate.state.at,
        lastUsedAt: ctx.now,
        lastUsedIp: ctx.ip ? ctx.ip.slice(0, 64) : null,
        ...(cliVersion ? { lastCliVersion: cliVersion } : {}),
      })
      .where(eq(cliKeys.id, keyId));
    return { kind: "issued", token, scopes, expiresAt: key.expiresAt } as const;
  });

  // CD15: this key's expiry notice, whatever the answer (an expired key's last step included).
  try {
    await checkExpiryNotices(db, { now: ctx.now, keyId, notifier: ctx.notifier });
  } catch {
    console.error("[cli-keys] expiry check failed");
  }

  if (issued.kind === "refused") return tokenError(401, "invalid_client", issued.message);
  if (issued.kind === "rate") {
    return tokenError(429, "rate_limited", `More than ${TOKEN_RATE_PER_MIN} tokens in a minute; reuse a token until it expires.`, issued.retryAfterS);
  }
  const body: TokenResponse = {
    access_token: issued.token,
    token_type: "Bearer",
    expires_in: CLI_TOKEN_TTL_SECONDS,
    scope: issued.scopes.join(" "),
    key_expires_at: issued.expiresAt.toISOString(),
  };
  const warning = expiryWarning(issued.expiresAt, ctx.now);
  if (warning) body.warning = warning;
  return { status: 200, body, headers: TOKEN_HEADERS };
}

function assertionIssuer(assertion: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(assertion.split(".")[1] ?? "", "base64url").toString("utf8")) as { iss?: unknown };
    return typeof payload.iss === "string" && UUID_RE.test(payload.iss) ? payload.iss.toLowerCase() : null;
  } catch {
    return null;
  }
}

// ── Each request (CD4, CD5) ──

/** A token that passed every check. */
export interface VerifiedCli {
  userId: string;
  keyId: string;
  keyName: string;
  scopes: CliScope[];
}

export type CliCheck = VerifiedCli | { refused: "unauthorized" | "forbidden"; message: string };

/**
 * Checks a `flc_` token for a route that asks `scope`: the token row (live), the key (paired, not
 * revoked, not expired), its user (still an authorized admin) and the scope. Read fresh each time.
 */
export async function verifyCliToken(db: Pick<CliDb, "select">, token: string, scope: CliScopeRequirement, now: Date): Promise<CliCheck> {
  const [row] = await db
    .select({
      tokenExpiresAt: cliTokens.expiresAt,
      tokenScopes: cliTokens.scopes,
      keyId: cliKeys.id,
      keyName: cliKeys.name,
      keyScopes: cliKeys.scopes,
      revokedAt: cliKeys.revokedAt,
      publicJwk: cliKeys.publicJwk,
      expiresAt: cliKeys.expiresAt,
      userId: cliKeys.userId,
    })
    .from(cliTokens)
    .innerJoin(cliKeys, eq(cliKeys.id, cliTokens.keyId))
    .where(eq(cliTokens.tokenHash, hashAccessToken(token)))
    .limit(1);
  if (!row || row.tokenExpiresAt.getTime() <= now.getTime()) return { refused: "unauthorized", message: CLI_MESSAGES.tokenUnknown };
  if (row.revokedAt) return { refused: "unauthorized", message: CLI_MESSAGES.revoked };
  if (!row.publicJwk) return { refused: "unauthorized", message: CLI_MESSAGES.notPaired };
  if (row.expiresAt.getTime() <= now.getTime()) return { refused: "unauthorized", message: CLI_MESSAGES.expired(row.expiresAt) };
  const owner = await ownerState(db, row.userId);
  if (!owner.activeAdmin) return { refused: "unauthorized", message: CLI_MESSAGES.notAdmin };
  const scopes = row.keyScopes.filter((s): s is CliScope => isCliScope(s) && row.tokenScopes.includes(s));
  if (!scopeAllows(scopes, scope)) return { refused: "forbidden", message: missingScopeMessage(scope) };
  return { userId: row.userId, keyId: row.keyId, keyName: row.keyName, scopes };
}

// ── The key's own view (`whoami`, `logout`) ──

export async function selfKeyView(db: CliDb, keyId: string, now: Date): Promise<CliKeyView> {
  const row = await loadKey(db, keyId);
  if (!row) throw new JobApiError(404, "No such key");
  return (await viewsOf(db, [row], now))[0];
}

/** `firstline logout`: the key revokes itself (logged as its admin). */
export async function revokeSelf(db: CliDb, caller: VerifiedCli, opts: { now: Date; notifier?: Notifier }): Promise<CliKeyView> {
  const names = await namesOf(db, [caller.userId]);
  return revokeCliKey(db, { userId: caller.userId, name: names.get(caller.userId) ?? null }, caller.keyId, opts);
}
