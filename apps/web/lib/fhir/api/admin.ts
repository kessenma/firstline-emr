// lib/fhir/api/admin.ts
//
// What the admin routes for API clients do (Phase 7 → P7-D, "Admin screen"; shapes in ./api.ts):
// register, list, edit and revoke the systems that may read this server over the FHIR API. The
// routes in app/api/admin/data-exchange/api-clients check the session and admin first and parse
// the body with `parseApiClientRequest` here.
//
// - Nothing secret is stored or shown: a client gives its PUBLIC key set (pasted, or the URL it
//   is published at, RD4). A pasted set is checked and stored with its public members only; the
//   view shows key ids and short thumbprints, never the key. A key set URL is checked against the
//   same address rules as the OpenEMR connection (D12, remote/urlRules.ts) and fetched once on
//   save through remote/http.ts (which applies the rules to every resolved address too).
// - One key rule: pasted sets and fetched sets are read with the token route's own parser
//   (auth/keys.ts `parseKeySet`, strict for pasted sets, lenient for fetched ones as at token
//   time) and fetched with its fetcher (auth/jwks.ts), so what saves is what signs in.
// - Record types: Practitioner and CareTeam are offered unticked (Q132; the panel's default).
// - Patients: chosen missions (at least one), or all patients, which needs `confirmAllPatients`
//   (Q131). A patient with no mission is read only under All (RD6).
// - Editing: narrowing applies to the next request (the guard reads the client row each time,
//   RD3). On PUT, leaving out both `jwks` and `jwksUrl` keeps the current key; a changed key
//   removes the client's live tokens. Revoked clients can't be changed or re-enabled.
// - Revoke: at once. Tokens deleted; then the bulk package's `cancelClientExports` cancels
//   unfinished API exports and deletes the files of every export of the client (finished ones
//   too), under `fhir-api-export/<job>/`. The row stays (greyed in the list) so the exchange log
//   still reads.
// - Log rows (RD13): `api_client` with detail registered / edited / key_changed / revoked, the
//   admin as who, counts only. Reads write none.
// - Usage in the list: fhir_api_usage of the last 24 hours, counts only (no patient ids, Q133).

import { createHash } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db as appDb } from "@/db";
import { missions } from "@/db/schema";
import { dataExchangeLog, fhirApiClients, fhirApiTokens, fhirApiUsage, fhirJobs, type FhirApiClientRow } from "@/db/schema/dataExchange";
import { JobApiError } from "../jobs/confirm";
import type { JobsDb } from "../jobs/runner";
import { checkServerUrl } from "../remote/urlRules";
import type { ApiClientListResponse, ApiClientRequest, ApiClientView } from "./api";
import { MAX_KEYS, MAX_KID_LENGTH, KEY_SET_MESSAGES, parseKeySet } from "./auth/keys";
import { FHIR_API_PATH, TOKEN_PATH } from "./constants";
import { API_RESOURCE_TYPES, PATIENT_SCOPES, type ApiResourceType, type PatientScope } from "./types";

/** The exchange log action for every admin change to an API client (RD13). */
export const API_CLIENT_LOG_ACTION = "api_client";
export type ApiClientLogDetail = "registered" | "edited" | "key_changed" | "revoked";

export const MAX_NAME_LENGTH = 120;
export const MAX_CONTACT_LENGTH = 300;
export const MAX_CLIENT_MISSIONS = 200;
export { MAX_KEYS, MAX_KID_LENGTH };
export const MAX_URL_LENGTH = 2000;
const DAY_MS = 24 * 60 * 60_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Words the panel and the routes share (the key rules' words come from auth/keys.ts). */
export const KEY_MESSAGES = {
  privateKey: KEY_SET_MESSAGES.private_key,
  notJson: KEY_SET_MESSAGES.not_json,
  noKeys: KEY_SET_MESSAGES.empty,
  tooMany: KEY_SET_MESSAGES.too_many_keys,
  tooLarge: KEY_SET_MESSAGES.too_large,
  needKid: KEY_SET_MESSAGES.missing_kid,
  duplicateKid: KEY_SET_MESSAGES.duplicate_kid,
  kty: KEY_SET_MESSAGES.unsupported_key,
  curve: KEY_SET_MESSAGES.wrong_curve,
  rsaSize: KEY_SET_MESSAGES.weak_key,
  alg: KEY_SET_MESSAGES.wrong_alg,
  use: KEY_SET_MESSAGES.not_for_signing,
  unreadable: KEY_SET_MESSAGES.bad_key,
  oneSource: "Paste the public key or give the key set URL, not both.",
  noSource: "Paste the public key or give the key set URL.",
} as const;

export interface AdminCtx {
  db?: JobsDb;
  now?: () => Date;
  /** The server's own address (getServerBaseUrl()); the panel shows URLs under it. */
  serverUrl?: string;
  /** Fetches a key set URL once (tests pass a stand-in). */
  fetchKeySet?: (url: string, allowPrivateAddress: boolean) => Promise<unknown>;
  /** Cancels a revoked client's exports and deletes their files (tests pass a stand-in). */
  cancelExports?: (db: JobsDb, clientId: string, now: Date) => Promise<void>;
}

interface Ctx {
  d: JobsDb;
  now: Date;
  serverUrl: string;
  fetchKeySet: (url: string, allowPrivateAddress: boolean) => Promise<unknown>;
  cancelExports: (db: JobsDb, clientId: string, now: Date) => Promise<void>;
}

async function ctxOf(ctx: AdminCtx = {}): Promise<Ctx> {
  let serverUrl = ctx.serverUrl;
  if (!serverUrl) serverUrl = (await import("@/lib/org/serverUrl")).getServerBaseUrl();
  return {
    d: ctx.db ?? (appDb as unknown as JobsDb),
    now: (ctx.now ?? (() => new Date()))(),
    serverUrl: serverUrl.replace(/\/+$/, ""),
    fetchKeySet: ctx.fetchKeySet ?? fetchKeySetOnce,
    cancelExports: ctx.cancelExports ?? cancelRevokedClientExports,
  };
}

// ── Key sets (pure) ──

export interface PublicJwk {
  kty: "RSA" | "EC";
  kid: string;
  [member: string]: unknown;
}

export type KeySetCheck = { ok: true; jwks: { keys: PublicJwk[] } } | { ok: false; message: string };

/**
 * Checks a pasted key set (a JWKS, or one JWK) with the token route's parser in strict mode:
 * public keys only, each with a unique `kid`, RSA of RSA_MIN_BITS or more or EC P-384, `alg` (if
 * given) RS384/ES384 for its key type, `use` (if given) sig. Returns the set with public members
 * only. Never echoes key material in its messages.
 */
export function checkKeySet(input: unknown): KeySetCheck {
  const parsed = parseKeySet(input, { strict: true });
  if (!parsed.ok) return { ok: false, message: parsed.message };
  return { ok: true, jwks: parsed.set.jwks as { keys: PublicJwk[] } };
}

/**
 * Checks a fetched key set the way the token route will read it (lenient: keys this server can't
 * use are skipped, a private member refuses the set), plus at least one usable key and no `kid`
 * used twice among the usable keys (an assertion naming it would be refused).
 */
export function checkFetchedKeySet(input: unknown): { ok: true } | { ok: false; message: string } {
  const parsed = parseKeySet(input, { strict: false });
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const kids = parsed.set.keys.map((k) => `${k.kty} ${k.kid}`);
  if (new Set(kids).size !== kids.length) return { ok: false, message: KEY_SET_MESSAGES.duplicate_kid };
  return { ok: true };
}

/** RFC 7638 thumbprint (SHA-256, base64url) of a public RSA or EC key. */
export function jwkThumbprint(jwk: Record<string, unknown>): string {
  const members = jwk.kty === "RSA" ? ["e", "kty", "n"] : ["crv", "kty", "x", "y"];
  const canonical = `{${members.map((m) => `${JSON.stringify(m)}:${JSON.stringify(jwk[m])}`).join(",")}}`;
  return createHash("sha256").update(canonical, "utf8").digest("base64url");
}

/** Short thumbprint prefixes, in key order: enough to tell keys apart, never the key. */
export function keyHintOf(jwks: { keys: Array<Record<string, unknown>> } | null | undefined): string | null {
  const keys = jwks?.keys ?? [];
  if (!keys.length) return null;
  return keys.map((k) => jwkThumbprint(k).slice(0, 8)).join(", ");
}

/** The D12 address rules for a key set URL (same messages as the OpenEMR connection). */
export function checkKeySetUrl(
  input: string,
  allowPrivateAddress: boolean,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): { ok: true; url: string } | { ok: false; message: string } {
  const text = input.trim();
  if (!text) return { ok: false, message: KEY_MESSAGES.noSource };
  if (text.length > MAX_URL_LENGTH) return { ok: false, message: "That address is too long." };
  const checked = checkServerUrl(text, { allowPrivate: allowPrivateAddress, nodeEnv });
  if (!checked.ok) return { ok: false, message: checked.message };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, message: "That isn't a web address." };
  }
  // The rules normalise the path for server addresses; a key set URL is kept as given (a query
  // can be part of it), without a fragment.
  url.hash = "";
  return { ok: true, url: url.toString() };
}

/**
 * Fetches a key set URL once (save time) with the token route's fetcher (auth/jwks.ts): D12 rules
 * on every resolved address, JWKS_FETCH_MS, JWKS_MAX_BYTES, no redirects. Throws RemoteError on a
 * refused or failed request, JobApiError(400) on another status or non-JSON.
 */
export async function fetchKeySetOnce(url: string, allowPrivateAddress: boolean): Promise<unknown> {
  const { fetchKeySetText } = await import("./auth/jwks");
  const res = await fetchKeySetText(url, allowPrivateAddress);
  if (res.status !== 200) {
    throw new JobApiError(400, "Couldn't fetch the key set", [`The address answered ${res.status}.`]);
  }
  try {
    return JSON.parse(res.body);
  } catch {
    throw new JobApiError(400, "Couldn't fetch the key set", ["The address didn't answer with JSON."]);
  }
}

// ── Parsing (400s) ──

export interface ParsedClientRequest {
  name: string;
  contact: string | null;
  /** Undefined on PUT = keep the current key. */
  key?: { kind: "jwks"; jwks: { keys: PublicJwk[] } } | { kind: "url"; url: string; allowPrivateAddress: boolean };
  resourceTypes: ApiResourceType[];
  bulkAllowed: boolean;
  patientScope: PatientScope;
  missionIds: string[];
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  return true;
}

/**
 * Checks a POST or PUT body (ApiClientRequest). `forUpdate`: both key fields may be left out
 * (keep the key). Throws JobApiError(400) with plain words and details.
 */
export function parseApiClientRequest(body: unknown, opts: { forUpdate?: boolean; nodeEnv?: string } = {}): ParsedClientRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new JobApiError(400, "Send JSON (ApiClientRequest)");
  const b = body as Partial<ApiClientRequest> & Record<string, unknown>;
  const details: string[] = [];

  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name) details.push("Give the system a name.");
  else if (name.length > MAX_NAME_LENGTH) details.push(`The name can be at most ${MAX_NAME_LENGTH} characters.`);
  let contact: string | null = null;
  if (b.contact !== undefined && b.contact !== null) {
    if (typeof b.contact !== "string") details.push("Contact must be text.");
    else {
      contact = b.contact.trim() || null;
      if (contact && contact.length > MAX_CONTACT_LENGTH) details.push(`Contact can be at most ${MAX_CONTACT_LENGTH} characters.`);
    }
  }

  let key: ParsedClientRequest["key"];
  const hasJwks = present(b.jwks);
  const hasUrl = present(b.jwksUrl);
  if (b.allowPrivateAddress !== undefined && typeof b.allowPrivateAddress !== "boolean") {
    details.push("allowPrivateAddress must be true or false.");
  }
  if (hasJwks && hasUrl) details.push(KEY_MESSAGES.oneSource);
  else if (hasJwks) {
    const c = checkKeySet(b.jwks);
    if (c.ok) key = { kind: "jwks", jwks: c.jwks };
    else details.push(c.message);
  } else if (hasUrl) {
    if (typeof b.jwksUrl !== "string") details.push("The key set URL must be text.");
    else {
      const allow = b.allowPrivateAddress === true;
      const c = checkKeySetUrl(b.jwksUrl, allow, opts.nodeEnv);
      if (c.ok) key = { kind: "url", url: c.url, allowPrivateAddress: allow };
      else details.push(c.message);
    }
  } else if (!opts.forUpdate) details.push(KEY_MESSAGES.noSource);

  let resourceTypes: ApiResourceType[] = [];
  if (!Array.isArray(b.resourceTypes)) details.push("Choose the record types it may read.");
  else {
    const unknown = b.resourceTypes.filter((t) => typeof t !== "string" || !(API_RESOURCE_TYPES as readonly string[]).includes(t));
    if (unknown.length) details.push("Unknown record type.");
    const set = new Set(b.resourceTypes as string[]);
    resourceTypes = API_RESOURCE_TYPES.filter((t) => set.has(t));
    if (!unknown.length && resourceTypes.length === 0) details.push("Choose at least one record type.");
  }

  if (typeof b.bulkAllowed !== "boolean") details.push("bulkAllowed must be true or false.");

  let patientScope: PatientScope = "missions";
  let missionIds: string[] = [];
  if (typeof b.patientScope !== "string" || !(PATIENT_SCOPES as readonly string[]).includes(b.patientScope)) {
    details.push("Choose all patients or chosen missions.");
  } else {
    patientScope = b.patientScope as PatientScope;
    if (patientScope === "missions") {
      if (!Array.isArray(b.missionIds) || b.missionIds.length === 0) details.push("Choose at least one mission.");
      else if (!b.missionIds.every((m) => typeof m === "string" && UUID_RE.test(m))) details.push("Unknown mission.");
      else {
        missionIds = [...new Set((b.missionIds as string[]).map((m) => m.toLowerCase()))];
        if (missionIds.length > MAX_CLIENT_MISSIONS) details.push(`Choose at most ${MAX_CLIENT_MISSIONS} missions.`);
      }
    } else if (b.confirmAllPatients !== true) {
      details.push("Confirm that this system may read every patient on this server.");
    }
  }

  if (details.length) throw new JobApiError(400, details.length === 1 ? details[0] : "Check the form", details);
  return { name, contact, key, resourceTypes, bulkAllowed: b.bulkAllowed as boolean, patientScope, missionIds };
}

export function assertClientId(id: string): string {
  if (!UUID_RE.test(id)) throw new JobApiError(404, "No such API client");
  return id.toLowerCase();
}

// ── View ──

interface UsageCounts {
  requests: number;
  refused: number;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The FHIR base and token URL to give the other system (RF12: same base as meta.source). */
export function apiUrls(serverUrl: string): { fhirBaseUrl: string; tokenUrl: string } {
  const fhirBaseUrl = `${serverUrl.replace(/\/+$/, "")}${FHIR_API_PATH}`;
  return { fhirBaseUrl, tokenUrl: `${fhirBaseUrl}/${TOKEN_PATH}` };
}

export function toApiClientView(row: FhirApiClientRow, usage: UsageCounts | undefined, serverUrl: string): ApiClientView {
  const keys = row.jwks?.keys ?? [];
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    keySource: row.jwksUrl ? "url" : "jwks",
    keyIds: keys.map((k) => String(k.kid ?? "")).filter(Boolean),
    keyHint: keyHintOf(row.jwks),
    jwksUrl: row.jwksUrl,
    allowPrivateAddress: row.allowPrivateAddress,
    resourceTypes: API_RESOURCE_TYPES.filter((t) => row.resourceTypes.includes(t)),
    bulkAllowed: row.bulkAllowed,
    patientScope: row.patientScope,
    missionIds: row.patientScope === "missions" ? (row.missionIds ?? []) : [],
    state: row.revokedAt ? "revoked" : "active",
    createdAt: iso(row.createdAt) ?? "",
    revokedAt: iso(row.revokedAt),
    lastUsedAt: iso(row.lastUsedAt),
    lastTokenAt: iso(row.lastTokenAt),
    requests24h: usage?.requests ?? 0,
    refused24h: usage?.refused ?? 0,
    ...apiUrls(serverUrl),
  };
}

async function usageSince(d: JobsDb, since: Date, clientIds: string[]): Promise<Map<string, UsageCounts>> {
  const out = new Map<string, UsageCounts>();
  if (!clientIds.length) return out;
  const rows = await d
    .select({
      clientId: fhirApiUsage.clientId,
      requests: sql<string>`COALESCE(SUM(${fhirApiUsage.requests}), 0)`,
      refused: sql<string>`COALESCE(SUM((SELECT COALESCE(SUM(v.value::numeric), 0) FROM jsonb_each_text(${fhirApiUsage.refused}) AS v WHERE v.value ~ '^[0-9]+$')), 0)`,
    })
    .from(fhirApiUsage)
    .where(and(gte(fhirApiUsage.hour, since), inArray(fhirApiUsage.clientId, clientIds)))
    .groupBy(fhirApiUsage.clientId);
  for (const r of rows) out.set(r.clientId, { requests: Number(r.requests) || 0, refused: Number(r.refused) || 0 });
  return out;
}

async function viewOf(c: Ctx, row: FhirApiClientRow): Promise<ApiClientView> {
  // The current hour's row counts from its start, so "24 hours" reaches back to the hour 24 h ago.
  const since = new Date(Math.floor((c.now.getTime() - DAY_MS) / 3_600_000) * 3_600_000);
  const usage = await usageSince(c.d, since, [row.id]);
  return toApiClientView(row, usage.get(row.id), c.serverUrl);
}

// ── Work ──

async function logClient(c: Ctx, actor: ApiClientActor, clientId: string, detail: ApiClientLogDetail, counts?: Record<string, number>) {
  try {
    await c.d.insert(dataExchangeLog).values({
      action: API_CLIENT_LOG_ACTION,
      outcome: "succeeded",
      userId: actor.userId,
      userName: actor.name,
      apiClientId: clientId,
      counts: counts ?? null,
      detail,
      cliKeyId: actor.cli?.keyId ?? null,
    });
  } catch {
    console.error(`[fhir-api] could not write the exchange log for ${detail}`);
  }
}

export interface ApiClientActor {
  userId: string;
  name: string | null;
  /** The command-line key that made the change (Phase 8, CD9). */
  cli?: { keyId: string };
}

async function assertMissionsExist(d: JobsDb, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const rows = await d.select({ id: missions.id }).from(missions).where(inArray(missions.id, ids));
  if (rows.length !== ids.length) throw new JobApiError(400, "Unknown mission", ["One of the chosen missions doesn't exist any more."]);
}

/** Fetch a URL key set once and check it; turns every failure into a 400 with plain words. */
async function checkUrlKeySet(c: Ctx, url: string, allowPrivateAddress: boolean): Promise<void> {
  let fetched: unknown;
  try {
    fetched = await c.fetchKeySet(url, allowPrivateAddress);
  } catch (err) {
    if (err instanceof JobApiError) throw err;
    const raw = err instanceof Error && err.name === "RemoteError" ? err.message : null;
    // remote/http.ts prefixes "<what>: "; the admin only needs the reason.
    const msg = raw ? raw.replace(/^[^:]{1,80}:\s*/, "").replace(/^./, (ch) => ch.toUpperCase()) : null;
    throw new JobApiError(400, "Couldn't fetch the key set", msg ? [msg] : ["Check the address and that this server can reach it."]);
  }
  const check = checkFetchedKeySet(fetched);
  if (!check.ok) throw new JobApiError(400, "The key set at that address can't be used", [check.message]);
}

export async function listApiClients(ctx: AdminCtx = {}): Promise<ApiClientListResponse> {
  const c = await ctxOf(ctx);
  const rows = await c.d
    .select()
    .from(fhirApiClients)
    .orderBy(sql`${fhirApiClients.revokedAt} IS NOT NULL`, desc(fhirApiClients.createdAt));
  const since = new Date(Math.floor((c.now.getTime() - DAY_MS) / 3_600_000) * 3_600_000);
  const usage = await usageSince(c.d, since, rows.map((r) => r.id));
  return { clients: rows.map((r) => toApiClientView(r, usage.get(r.id), c.serverUrl)) };
}

export async function createApiClient(actor: ApiClientActor, body: ParsedClientRequest, ctx: AdminCtx = {}): Promise<ApiClientView> {
  const c = await ctxOf(ctx);
  if (!body.key) throw new JobApiError(400, KEY_MESSAGES.noSource);
  await assertMissionsExist(c.d, body.missionIds);
  if (body.key.kind === "url") await checkUrlKeySet(c, body.key.url, body.key.allowPrivateAddress);
  const [row] = await c.d
    .insert(fhirApiClients)
    .values({
      name: body.name,
      contact: body.contact,
      jwks: body.key.kind === "jwks" ? body.key.jwks : null,
      jwksUrl: body.key.kind === "url" ? body.key.url : null,
      allowPrivateAddress: body.key.kind === "url" ? body.key.allowPrivateAddress : false,
      resourceTypes: body.resourceTypes,
      bulkAllowed: body.bulkAllowed,
      patientScope: body.patientScope,
      missionIds: body.missionIds,
      createdById: actor.userId,
      createdAt: c.now,
      updatedAt: c.now,
    })
    .returning();
  await logClient(c, actor, row.id, "registered", {
    resourceTypes: body.resourceTypes.length,
    missions: body.patientScope === "all" ? 0 : body.missionIds.length,
    allPatients: body.patientScope === "all" ? 1 : 0,
  });
  return viewOf(c, row);
}

async function loadClient(d: JobsDb, id: string): Promise<FhirApiClientRow> {
  const [row] = await d.select().from(fhirApiClients).where(eq(fhirApiClients.id, id)).limit(1);
  if (!row) throw new JobApiError(404, "No such API client");
  return row;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

export async function updateApiClient(actor: ApiClientActor, id: string, body: ParsedClientRequest, ctx: AdminCtx = {}): Promise<ApiClientView> {
  const c = await ctxOf(ctx);
  const prev = await loadClient(c.d, id);
  if (prev.revokedAt) throw new JobApiError(409, "This client is revoked. Register it again to give it access.");
  await assertMissionsExist(c.d, body.missionIds);

  let keyChanged = false;
  const keyCols: Partial<Pick<FhirApiClientRow, "jwks" | "jwksUrl" | "allowPrivateAddress">> = {};
  if (body.key?.kind === "jwks") {
    keyChanged = !prev.jwks || JSON.stringify(prev.jwks) !== JSON.stringify(body.key.jwks);
    Object.assign(keyCols, { jwks: body.key.jwks, jwksUrl: null, allowPrivateAddress: false });
  } else if (body.key?.kind === "url") {
    keyChanged = prev.jwksUrl !== body.key.url || prev.allowPrivateAddress !== body.key.allowPrivateAddress;
    if (keyChanged) await checkUrlKeySet(c, body.key.url, body.key.allowPrivateAddress);
    Object.assign(keyCols, { jwks: null, jwksUrl: body.key.url, allowPrivateAddress: body.key.allowPrivateAddress });
  }

  const edited =
    prev.name !== body.name ||
    (prev.contact ?? null) !== body.contact ||
    !sameSet(prev.resourceTypes, body.resourceTypes) ||
    prev.bulkAllowed !== body.bulkAllowed ||
    prev.patientScope !== body.patientScope ||
    (body.patientScope === "missions" && !sameSet(prev.missionIds ?? [], body.missionIds));

  if (!edited && !keyChanged) return viewOf(c, prev);

  const row = await c.d.transaction(async (tx) => {
    const [updated] = await tx
      .update(fhirApiClients)
      .set({
        name: body.name,
        contact: body.contact,
        resourceTypes: body.resourceTypes,
        bulkAllowed: body.bulkAllowed,
        patientScope: body.patientScope,
        missionIds: body.patientScope === "missions" ? body.missionIds : [],
        ...(keyChanged ? keyCols : {}),
        updatedAt: c.now,
      })
      // A revoke between the read and here wins.
      .where(and(eq(fhirApiClients.id, id), isNull(fhirApiClients.revokedAt)))
      .returning();
    if (!updated) throw new JobApiError(409, "This client is revoked. Register it again to give it access.");
    // Tokens issued under the old key stop at once.
    if (keyChanged) await tx.delete(fhirApiTokens).where(eq(fhirApiTokens.clientId, id));
    return updated;
  });

  if (edited) {
    await logClient(c, actor, id, "edited", {
      resourceTypes: body.resourceTypes.length,
      missions: body.patientScope === "all" ? 0 : body.missionIds.length,
      allPatients: body.patientScope === "all" ? 1 : 0,
    });
  }
  if (keyChanged) await logClient(c, actor, id, "key_changed", { keys: body.key?.kind === "jwks" ? body.key.jwks.keys.length : 0 });
  return viewOf(c, row);
}

/**
 * A revoked client's exports, through the bulk package (one place for export files): running
 * ones cancelled, every one's files deleted. Without object storage only the jobs are cancelled.
 * Best effort: the bulk sweep and the client's next (refused) poll catch anything left.
 */
export async function cancelRevokedClientExports(d: JobsDb, clientId: string, now: Date): Promise<void> {
  try {
    const [{ cancelClientExports }, { storageConfigured }] = await Promise.all([import("./bulk/jobs"), import("../jobs/files")]);
    const storage = storageConfigured() ? await (await import("./bulk/storage")).storageServiceBulkStorage() : null;
    await cancelClientExports(d, storage, clientId, now);
  } catch {
    console.error("[fhir-api] could not cancel a revoked client's exports");
  }
}

const OPEN_EXPORT = ["queued", "running"] as const;

export async function revokeApiClient(actor: ApiClientActor, id: string, ctx: AdminCtx = {}): Promise<ApiClientView> {
  const c = await ctxOf(ctx);
  await loadClient(c.d, id);
  const result = await c.d.transaction(async (tx) => {
    const [row] = await tx
      .update(fhirApiClients)
      .set({ revokedAt: c.now, revokedById: actor.userId, updatedAt: c.now })
      .where(and(eq(fhirApiClients.id, id), isNull(fhirApiClients.revokedAt)))
      .returning();
    if (!row) return null;
    const tokens = await tx.delete(fhirApiTokens).where(eq(fhirApiTokens.clientId, id)).returning({ h: fhirApiTokens.tokenHash });
    const open = await tx
      .select({ id: fhirJobs.id })
      .from(fhirJobs)
      .where(and(eq(fhirJobs.apiClientId, id), eq(fhirJobs.kind, "api_export"), inArray(fhirJobs.status, [...OPEN_EXPORT])));
    return { row, tokens: tokens.length, open: open.length };
  });
  if (!result) throw new JobApiError(409, "This client is already revoked.");
  // After the commit: no new export can start (the client is revoked), so this catches them all.
  await c.cancelExports(c.d, id, c.now);
  await logClient(c, actor, id, "revoked", { tokens: result.tokens, exportsCancelled: result.open });
  return viewOf(c, result.row);
}
