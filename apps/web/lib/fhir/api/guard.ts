// lib/fhir/api/guard.ts
//
// The check in front of every FHIR API request except the token route and discovery (Phase 7,
// RD3, RD6, RD15): bearer token → hashed → a live token row of an unrevoked client (one query,
// so revoking or narrowing a client applies to the next request) → the rate budget → the type
// the request reads is in both the token's scopes and the client's current types → a filter
// with the client's patient scope for the handler.
//
// The rate budget and usage counts are hooks P7-B fills (RD12, RD13); until then they do nothing.

import { createHash } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { fhirApiClients, fhirApiTokens } from "@/db/schema";
import type { db as appDb } from "@/db";
import { RATE_BURST, RATE_PER_MIN } from "./constants";
import { apiErrorResponse } from "./errors";
import { allows, parseGranted } from "./scopes";
import type {
  ApiClient,
  ApiFilter,
  ApiInteraction,
  ApiPermission,
  ApiResourceType,
  ApiScope,
  RefusalReason,
} from "./types";

export type GuardDb = Pick<typeof appDb, "select" | "execute">;

/** One counted request (RD13). Counts only; never a patient id. */
export interface UsageEvent {
  clientId: string;
  interaction: ApiInteraction;
  resourceType: string | null;
  /** Resources returned (search entries, export lines, 1 for a read). */
  resources: number;
  refused?: RefusalReason;
  at: Date;
}

/** Filled by P7-B; absent = no limit and no counting. */
export interface GuardHooks {
  /** Takes one request from the client's budget; a refusal carries Retry-After seconds. */
  rate?(args: { db: GuardDb; clientId: string; now: Date }): Promise<{ retryAfterS: number } | null>;
  usage?(event: UsageEvent): Promise<void>;
}

/** Added to a data route's 429 OperationOutcome (issue code `throttled`), after "Too many requests…". */
export const RATE_LIMIT_DETAIL = `This client may send ${RATE_PER_MIN} requests a minute (bursts of ${RATE_BURST}); wait Retry-After seconds.`;

export const guardHooks: GuardHooks = {};

export interface GuardDeps {
  db: GuardDb;
  now?: () => Date;
  hooks?: GuardHooks;
}

export interface ApiRequestContext {
  client: ApiClient;
  granted: ApiScope[];
  /** The client's patient scope; handlers add patient ids and time windows. */
  filter: ApiFilter;
  tokenHash: string;
  /** Counts the request (calls the usage hook; never throws). */
  count(resourceType: string | null, resources: number, refused?: RefusalReason): Promise<void>;
}

export type GuardResult = { ok: true; ctx: ApiRequestContext } | { ok: false; response: Response };

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The bearer token of a request, or null. */
export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const m = /^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/i.exec(header.trim());
  return m ? m[1] : null;
}

/** The permission an interaction needs on its type (S3). */
export function permissionFor(interaction: ApiInteraction): ApiPermission | null {
  if (interaction === "read") return "r";
  if (interaction === "search") return "s";
  return null;
}

/** RD15: the API exists only while at least one unrevoked client does. */
export async function apiIsOn(db: GuardDb): Promise<boolean> {
  const result = await db.execute(sql`SELECT EXISTS (SELECT 1 FROM fhir_api_clients WHERE revoked_at IS NULL) AS on`);
  return !!(result.rows as Array<{ on: boolean }>)[0]?.on;
}

/** The client's patient scope as a filter (RD6). */
export function scopeFilter(client: Pick<ApiClient, "patientScope" | "missionIds">): ApiFilter {
  return { missionIds: client.patientScope === "all" ? null : [...client.missionIds] };
}

/**
 * Checks a request's token and what it may read. `type` is the resource type the request reads
 * (read, search), or null for bulk routes, which check their types themselves.
 */
export async function requireApiClient(
  request: Request,
  interaction: ApiInteraction,
  type: ApiResourceType | null,
  deps: GuardDeps,
): Promise<GuardResult> {
  const now = (deps.now ?? (() => new Date()))();
  const hooks = deps.hooks ?? guardHooks;
  const token = bearerToken(request);
  if (!token) return { ok: false, response: apiErrorResponse("invalid_token") };
  const tokenHash = hashToken(token);
  const [row] = await deps.db
    .select({
      scopes: fhirApiTokens.scopes,
      id: fhirApiClients.id,
      name: fhirApiClients.name,
      resourceTypes: fhirApiClients.resourceTypes,
      bulkAllowed: fhirApiClients.bulkAllowed,
      patientScope: fhirApiClients.patientScope,
      missionIds: fhirApiClients.missionIds,
      revokedAt: fhirApiClients.revokedAt,
    })
    .from(fhirApiTokens)
    .innerJoin(fhirApiClients, eq(fhirApiClients.id, fhirApiTokens.clientId))
    .where(and(eq(fhirApiTokens.tokenHash, tokenHash), gt(fhirApiTokens.expiresAt, now), isNull(fhirApiClients.revokedAt)))
    .limit(1);
  if (!row) return { ok: false, response: apiErrorResponse("invalid_token") };

  const client: ApiClient = {
    id: row.id,
    name: row.name,
    resourceTypes: row.resourceTypes as ApiResourceType[],
    bulkAllowed: row.bulkAllowed,
    patientScope: row.patientScope,
    missionIds: row.missionIds ?? [],
    revokedAt: row.revokedAt,
  };
  const granted = parseGranted(row.scopes);
  const count = async (resourceType: string | null, resources: number, refused?: RefusalReason) => {
    if (!hooks.usage) return;
    try {
      await hooks.usage({ clientId: client.id, interaction, resourceType, resources, refused, at: now });
    } catch (err) {
      console.error("[fhir-api] usage count failed:", err instanceof Error ? err.name : "error");
    }
  };

  if (hooks.rate) {
    const refusal = await hooks.rate({ db: deps.db, clientId: client.id, now });
    if (refusal) {
      await count(type, 0, "rate");
      return {
        ok: false,
        response: apiErrorResponse("too_many_requests", { retryAfterS: refusal.retryAfterS, detail: RATE_LIMIT_DETAIL }),
      };
    }
  }

  const permission = permissionFor(interaction);
  if (type && permission && !allows(granted, client.resourceTypes, type, permission)) {
    await count(type, 0, "scope");
    return { ok: false, response: apiErrorResponse("forbidden") };
  }

  return { ok: true, ctx: { client, granted, filter: scopeFilter(client), tokenHash, count } };
}
