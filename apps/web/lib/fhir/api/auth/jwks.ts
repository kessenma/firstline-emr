// lib/fhir/api/auth/jwks.ts
//
// Key sets published at a URL (Phase 7 → RD4, S2, Q130). The URL follows the same address rules
// as an OpenEMR connection (D12, lib/fhir/remote/urlRules.ts through createRemoteHttp): HTTPS, no
// metadata or link-local address, a private address only when the admin ticked it, every address
// the name resolves to checked, no redirects. JWKS_FETCH_MS overall, JWKS_MAX_BYTES at most.
//
// Cache: per process, per URL, for as long as the answer's Cache-Control allows and never longer
// than JWKS_CACHE_MAX_S (S2: SHALL NOT cache longer than Cache-Control allows). `no-store` and
// `no-cache` mean no caching; without a Cache-Control header the set is kept DEFAULT_CACHE_S. An
// assertion naming a `kid` the cached set doesn't have refetches once (key rotation), at most
// every REFETCH_MIN_MS per URL so unknown `kid`s can't make this server fetch over and over.
// Two containers each keep their own cache; nothing here is shared or stored.

import { createRemoteHttp } from "@/lib/fhir/remote/http";
import { JWKS_CACHE_MAX_S, JWKS_FETCH_MS, JWKS_MAX_BYTES } from "../constants";
import { parseKeySet, type ClientKey, type KeySetProblem } from "./keys";

/** How long a set served without Cache-Control is kept. */
export const DEFAULT_CACHE_S = 300;
/** A refetch for an unknown `kid` happens at most this often per URL. */
export const REFETCH_MIN_MS = 10_000;

export type UrlKeysProblem = "fetch_failed" | KeySetProblem;

export type UrlKeysResult = { ok: true; keys: ClientKey[]; fromCache: boolean } | { ok: false; problem: UrlKeysProblem };

/** What a fetch returned (the parts the cache needs). */
export interface FetchedKeySet {
  status: number;
  cacheControl: string | null;
  body: string;
}

export interface UrlKeysOptions {
  allowPrivate: boolean;
  /** The caller saw an unknown `kid`: fetch again unless the set was fetched very recently. */
  refresh?: boolean;
  /** Tests: the clock (ms) and the fetch. */
  now?: () => number;
  fetch?: (url: string, allowPrivate: boolean) => Promise<FetchedKeySet>;
  nodeEnv?: string;
}

interface CacheEntry {
  keys: ClientKey[];
  fetchedAt: number;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<UrlKeysResult>>();

/** Forget every cached set (tests). */
export function clearKeySetCache(): void {
  cache.clear();
  inflight.clear();
}

/** Seconds a fetched set may be kept, from its Cache-Control header (S2, RD4). */
export function cacheSeconds(cacheControl: string | null | undefined): number {
  if (cacheControl === null || cacheControl === undefined || !cacheControl.trim()) {
    return Math.min(DEFAULT_CACHE_S, JWKS_CACHE_MAX_S);
  }
  const directives = cacheControl
    .toLowerCase()
    .split(",")
    .map((d) => d.trim());
  if (directives.some((d) => d === "no-store" || d === "no-cache" || d.startsWith("no-cache="))) return 0;
  const maxAge = directives.map((d) => /^max-age\s*=\s*"?(\d+)"?$/.exec(d)).find(Boolean);
  if (maxAge) return Math.min(Number(maxAge[1]), JWKS_CACHE_MAX_S);
  // A header without max-age (for example only "public"): the default, still capped.
  return Math.min(DEFAULT_CACHE_S, JWKS_CACHE_MAX_S);
}

/** GET the URL under the D12 rules (also the admin save check). Throws on any refusal or network failure. */
export async function fetchKeySetText(url: string, allowPrivate: boolean, nodeEnv?: string): Promise<FetchedKeySet> {
  const http = createRemoteHttp({
    baseUrl: url,
    allowPrivate,
    nodeEnv,
    timeoutMs: JWKS_FETCH_MS,
    idleTimeoutMs: JWKS_FETCH_MS,
    maxBodyBytes: JWKS_MAX_BYTES,
  });
  const res = await http.request("GET", url, {
    headers: { Accept: "application/jwk-set+json, application/json" },
  });
  const body = res.status === 200 ? await res.text() : "";
  if (res.status !== 200) await res.body.cancel().catch(() => undefined);
  return { status: res.status, cacheControl: res.headers.get("cache-control"), body };
}

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("deadline")), ms);
  });
  return Promise.race([p, deadline]).finally(() => clearTimeout(timer));
}

async function load(url: string, opts: UrlKeysOptions, now: number, key: string): Promise<UrlKeysResult> {
  let fetched: FetchedKeySet;
  try {
    const doFetch = opts.fetch ?? ((u: string, p: boolean) => fetchKeySetText(u, p, opts.nodeEnv));
    fetched = await withDeadline(doFetch(url, opts.allowPrivate), JWKS_FETCH_MS);
  } catch (err) {
    console.warn("[fhir-api] key set fetch failed:", err instanceof Error ? err.name : "error");
    cache.delete(key);
    return { ok: false, problem: "fetch_failed" };
  }
  if (fetched.status !== 200) {
    cache.delete(key);
    return { ok: false, problem: "fetch_failed" };
  }
  const parsed = parseKeySet(fetched.body, { strict: false });
  if (!parsed.ok) {
    cache.delete(key);
    return { ok: false, problem: parsed.problem };
  }
  const keepS = cacheSeconds(fetched.cacheControl);
  // Kept even with 0 s, only to remember when it was fetched (REFETCH_MIN_MS); never served then.
  cache.set(key, { keys: parsed.set.keys, fetchedAt: now, expiresAt: now + keepS * 1000 });
  return { ok: true, keys: parsed.set.keys, fromCache: false };
}

/**
 * The usable keys at a client's key set URL: from the cache while Cache-Control allows, otherwise
 * fetched (one fetch per URL at a time). With `refresh`, a cached set older than REFETCH_MIN_MS is
 * fetched again. A failed fetch drops the cached set: keys are only used within their time.
 */
export async function keysFromUrl(url: string, opts: UrlKeysOptions): Promise<UrlKeysResult> {
  const now = (opts.now ?? Date.now)();
  const key = `${opts.allowPrivate ? "p" : "-"} ${url}`;
  const entry = cache.get(key);
  if (entry) {
    const fresh = now < entry.expiresAt;
    const recentlyFetched = now - entry.fetchedAt < REFETCH_MIN_MS;
    if (fresh && (!opts.refresh || recentlyFetched)) return { ok: true, keys: entry.keys, fromCache: true };
    // Not cacheable (0 s) but fetched a moment ago for an unknown kid: don't fetch again yet.
    if (!fresh && opts.refresh && recentlyFetched && entry.expiresAt === entry.fetchedAt) {
      return { ok: true, keys: [], fromCache: true };
    }
  }
  const running = inflight.get(key);
  if (running) return running;
  const p = load(url, opts, now, key).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
