// lib/fhir/api/auth/token.ts
//
// POST /api/fhir/auth/token (Phase 7 → RD2, RD3, RD5, RD12, RD16; S1, S2; Q129, Q137). Its own
// route: nothing here touches the admin sign-in (/api/oidc/*).
//
//   form: grant_type=client_credentials, scope, client_assertion_type (jwt-bearer),
//         client_assertion (assertion.ts)
//   → jti unused for this client (a row in fhir_api_assertions, kept until the assertion could
//     no longer be accepted; works across containers)
//   → in one transaction with the client row locked: still unrevoked; at most TOKEN_RATE_PER_MIN
//     tokens in the last minute (429 `rate_limited` + Retry-After; checked after the signature,
//     so nobody else can use up a client's budget); granted = asked ∩ the client's types
//     (nothing left: invalid_scope); the token's SHA-256 stored with the grant and a
//     TOKEN_TTL_S expiry
//   → 200 { access_token, token_type: "bearer", expires_in, scope }. No refresh token.
// Expired tokens and used assertions are deleted in small batches on each request; usage rows
// older than USAGE_KEEP_DAYS at most once a minute per process (usage.ts maybeSweepUsage).
// Every answer is counted in fhir_api_usage once the client is known. Errors are OAuth JSON
// (`error`, `error_description`), never key material; the console gets the error class only.

import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { fhirApiClients, fhirApiTokens } from "@/db/schema";
import type { db as appDb } from "@/db";
import { CLIENT_ASSERTION_TYPE, type TokenError, type TokenResponse } from "../api";
import { TOKEN_PATH, TOKEN_RATE_PER_MIN, TOKEN_TTL_S } from "../constants";
import { hashToken, type UsageEvent } from "../guard";
import type { ApiHandler, HandlerContext } from "../handlers";
import { tokenExpiresAt } from "../rules";
import { grantScopes } from "../scopes";
import type { RefusalReason } from "../types";
import { assertionMessage, verifyClientAssertion, type AssertionClient, type AssertionFailure } from "./assertion";
import { keysFromUrl, type UrlKeysResult } from "./jwks";
import { maybeSweepUsage, recordUsage } from "../usage";

export type TokenDb = Pick<typeof appDb, "select" | "insert" | "update" | "execute" | "transaction">;

/** Largest token request body read. */
export const TOKEN_BODY_MAX_BYTES = 32_768;
/** Expired rows deleted per request, per table. */
export const PRUNE_BATCH = 200;

export interface TokenDeps {
  db: TokenDb;
  /** Keys at a key set URL; default jwks.ts `keysFromUrl`. */
  urlKeys?: (url: string, opts: { allowPrivate: boolean; refresh?: boolean }) => Promise<UrlKeysResult>;
  /** Usage counting; default usage.ts `recordUsage` (the one counter every route uses). */
  usage?: (event: UsageEvent) => Promise<void>;
  /** Old usage rows; default usage.ts `maybeSweepUsage` (at most once a minute per process). */
  sweepUsage?: (now: Date) => Promise<void>;
}

/** The token URL for a FHIR base: also the `aud` every assertion must carry. */
export function tokenUrlFor(fhirBase: string): string {
  return `${fhirBase.replace(/\/+$/, "")}/${TOKEN_PATH}`;
}

const TOKEN_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  Pragma: "no-cache",
};

function tokenError(status: number, error: TokenError["error"], description?: string, retryAfterS?: number): Response {
  const body: TokenError = description ? { error, error_description: description } : { error };
  const headers: Record<string, string> = { ...TOKEN_HEADERS };
  if (retryAfterS !== undefined) headers["Retry-After"] = String(Math.max(1, Math.ceil(retryAfterS)));
  return new Response(JSON.stringify(body), { status, headers });
}

/** invalid_client answers 401 (RFC 6749 §5.2 allows 400 or 401; 401 says "authentication"). */
function invalidClient(failure: AssertionFailure, tokenUrl: string): Response {
  return tokenError(401, "invalid_client", assertionMessage(failure, tokenUrl));
}

type FormResult = { ok: true; form: URLSearchParams } | { ok: false; response: Response };

async function readForm(request: Request): Promise<FormResult> {
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!type.startsWith("application/x-www-form-urlencoded")) {
    return { ok: false, response: tokenError(400, "invalid_request", "Send the request as application/x-www-form-urlencoded.") };
  }
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > TOKEN_BODY_MAX_BYTES) {
    return { ok: false, response: tokenError(400, "invalid_request", "The request is too large.") };
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > TOKEN_BODY_MAX_BYTES) {
    return { ok: false, response: tokenError(400, "invalid_request", "The request is too large.") };
  }
  const form = new URLSearchParams(text);
  // RFC 6749 §3.2: parameters must not be repeated.
  for (const name of ["grant_type", "scope", "client_assertion_type", "client_assertion"]) {
    if (form.getAll(name).length > 1) {
      return { ok: false, response: tokenError(400, "invalid_request", `${name} is given more than once.`) };
    }
  }
  return { ok: true, form };
}

async function loadClient(db: TokenDb, id: string): Promise<AssertionClient | null> {
  const [row] = await db
    .select({
      id: fhirApiClients.id,
      revokedAt: fhirApiClients.revokedAt,
      jwks: fhirApiClients.jwks,
      jwksUrl: fhirApiClients.jwksUrl,
      allowPrivateAddress: fhirApiClients.allowPrivateAddress,
    })
    .from(fhirApiClients)
    .where(eq(fhirApiClients.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * Records a used `jti` (RD5). False when this client already used it within its lifetime. An
 * old row whose assertion can no longer be accepted is taken over (the id may be reused then).
 */
export async function useJti(db: Pick<TokenDb, "execute">, clientId: string, jti: string, keepUntil: Date, now: Date): Promise<boolean> {
  const result = await db.execute(sql`
    INSERT INTO fhir_api_assertions (client_id, jti, expires_at)
    VALUES (${clientId}, ${jti}, ${keepUntil.toISOString()}::timestamptz)
    ON CONFLICT (client_id, jti) DO UPDATE SET expires_at = EXCLUDED.expires_at
      WHERE fhir_api_assertions.expires_at <= ${now.toISOString()}::timestamptz
    RETURNING jti
  `);
  return result.rows.length === 1;
}

/** Deletes up to PRUNE_BATCH expired tokens and used assertions (best effort). */
export async function pruneExpired(db: Pick<TokenDb, "execute">, now: Date): Promise<void> {
  const at = now.toISOString();
  await db.execute(sql`
    DELETE FROM fhir_api_tokens WHERE token_hash IN (
      SELECT token_hash FROM fhir_api_tokens WHERE expires_at <= ${at}::timestamptz LIMIT ${PRUNE_BATCH})
  `);
  await db.execute(sql`
    DELETE FROM fhir_api_assertions a USING (
      SELECT client_id, jti FROM fhir_api_assertions WHERE expires_at <= ${at}::timestamptz LIMIT ${PRUNE_BATCH}) old
    WHERE a.client_id = old.client_id AND a.jti = old.jti
  `);
}

type IssueResult =
  | { kind: "issued"; token: string; scope: string }
  | { kind: "revoked" }
  | { kind: "rate"; retryAfterS: number }
  | { kind: "scope" };

/** The transaction that hands out a token (budget, scopes, stored hash). */
async function issueToken(db: TokenDb, clientId: string, requested: string, now: Date): Promise<IssueResult> {
  return db.transaction(async (tx) => {
    const [client] = await tx
      .select({ revokedAt: fhirApiClients.revokedAt, resourceTypes: fhirApiClients.resourceTypes })
      .from(fhirApiClients)
      .where(eq(fhirApiClients.id, clientId))
      .for("update");
    if (!client || client.revokedAt) return { kind: "revoked" } as const;

    // Q137: TOKEN_RATE_PER_MIN tokens a minute. The lock above makes the count exact per client.
    const windowStart = new Date(now.getTime() - 60_000);
    const [limitRow] = await tx
      .select({ createdAt: fhirApiTokens.createdAt })
      .from(fhirApiTokens)
      .where(and(eq(fhirApiTokens.clientId, clientId), gt(fhirApiTokens.createdAt, windowStart)))
      .orderBy(desc(fhirApiTokens.createdAt))
      .offset(TOKEN_RATE_PER_MIN - 1)
      .limit(1);
    if (limitRow) {
      // Free again once the oldest of the last TOKEN_RATE_PER_MIN tokens is a minute old.
      const retryAfterS = (limitRow.createdAt.getTime() + 60_000 - now.getTime()) / 1000;
      return { kind: "rate", retryAfterS } as const;
    }

    const granted = grantScopes(requested, client.resourceTypes);
    if (!granted) return { kind: "scope" } as const;

    const token = randomBytes(32).toString("base64url");
    await tx.insert(fhirApiTokens).values({
      tokenHash: hashToken(token),
      clientId,
      scopes: granted.text,
      expiresAt: tokenExpiresAt(now),
      createdAt: now,
    });
    // A token is a use too: the admin list's "Last used" is the later of a request and a token.
    await tx.update(fhirApiClients).set({ lastTokenAt: now, lastUsedAt: now }).where(eq(fhirApiClients.id, clientId));
    return { kind: "issued", token, scope: granted.text } as const;
  });
}

/** The token route's handler, with its dependencies (tests pass their own). */
export function createTokenHandler(depsFor: () => TokenDeps): ApiHandler<"token"> {
  return async (request: Request, _route, ctx: HandlerContext) => {
    const deps = depsFor();
    const now = ctx.now();
    const tokenUrl = tokenUrlFor(ctx.fhirBase);
    const usage = deps.usage ?? ((e: UsageEvent) => recordUsage(deps.db, e));
    const count = async (clientId: string | undefined, refused?: RefusalReason) => {
      if (!clientId) return;
      try {
        await usage({ clientId, interaction: "token", resourceType: null, resources: 0, refused, at: now });
      } catch (err) {
        console.error("[fhir-api] token usage count failed:", err instanceof Error ? err.name : "error");
      }
    };

    try {
      await pruneExpired(deps.db, now);
    } catch (err) {
      console.error("[fhir-api] token prune failed:", err instanceof Error ? err.name : "error");
    }
    // Usage rows older than USAGE_KEEP_DAYS go on sign-in too, not only on bulk requests.
    await (deps.sweepUsage ?? ((at: Date) => maybeSweepUsage(deps.db, at)))(now);

    const read = await readForm(request);
    if (!read.ok) return read.response;
    const { form } = read;
    const grantType = form.get("grant_type");
    if (!grantType) return tokenError(400, "invalid_request", "grant_type is required.");
    if (grantType !== "client_credentials") {
      return tokenError(400, "unsupported_grant_type", "Only client_credentials is supported.");
    }
    if (form.get("client_assertion_type") !== CLIENT_ASSERTION_TYPE) {
      return tokenError(401, "invalid_client", `client_assertion_type must be ${CLIENT_ASSERTION_TYPE}`);
    }
    const assertion = form.get("client_assertion") ?? "";
    if (!assertion) return tokenError(401, "invalid_client", "client_assertion is required.");

    const checked = await verifyClientAssertion(assertion, {
      tokenUrl,
      now,
      loadClient: (id) => loadClient(deps.db, id),
      urlKeys: deps.urlKeys ?? ((url, opts) => keysFromUrl(url, opts)),
    });
    if (!checked.ok) {
      await count(checked.clientId, "auth");
      return invalidClient(checked.failure, tokenUrl);
    }
    const clientId = checked.client.id;

    if (!(await useJti(deps.db, clientId, checked.claims.jti, checked.keepUntil, now))) {
      await count(clientId, "auth");
      return invalidClient("replayed", tokenUrl);
    }

    const scope = (form.get("scope") ?? "").trim();
    if (!scope) {
      await count(clientId, "bad_request");
      return tokenError(400, "invalid_scope", "scope is required (for example system/*.rs).");
    }

    const issued = await issueToken(deps.db, clientId, scope, now);
    if (issued.kind === "revoked") {
      await count(clientId, "auth");
      return invalidClient("unknown_client", tokenUrl);
    }
    if (issued.kind === "rate") {
      await count(clientId, "rate");
      // `rate_limited` is an extension code (P7-RATE-ERR): OAuth has none for a rate limit.
      return tokenError(
        429,
        "rate_limited",
        `More than ${TOKEN_RATE_PER_MIN} token requests in a minute; reuse a token until it expires, or wait Retry-After seconds.`,
        issued.retryAfterS,
      );
    }
    if (issued.kind === "scope") {
      await count(clientId, "scope");
      return tokenError(400, "invalid_scope", "None of the requested scopes is allowed for this client.");
    }

    await count(clientId);
    const body: TokenResponse = {
      access_token: issued.token,
      token_type: "bearer",
      expires_in: TOKEN_TTL_S,
      scope: issued.scope,
    };
    return new Response(JSON.stringify(body), { status: 200, headers: TOKEN_HEADERS });
  };
}
