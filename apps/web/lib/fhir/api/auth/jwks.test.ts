// Key set URLs (Phase 7 → RD4, S2): Cache-Control, refetch on an unknown kid, the D12 address
// rules, size and status limits. A local HTTP server stands in for the client's host.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { JWKS_CACHE_MAX_S, JWKS_MAX_BYTES } from "../constants";
import { cacheSeconds, clearKeySetCache, DEFAULT_CACHE_S, keysFromUrl, REFETCH_MIN_MS, type FetchedKeySet } from "./jwks";
import { makeTestKey } from "./testKeys";

const a = makeTestKey("ES384");
const b = makeTestKey("RS384");
const setOf = (...keys: Array<{ publicJwk: Record<string, unknown> }>) => JSON.stringify({ keys: keys.map((k) => k.publicJwk) });

describe("cacheSeconds", () => {
  test("Cache-Control rules", () => {
    expect(cacheSeconds("max-age=60")).toBe(60);
    expect(cacheSeconds("public, max-age=120, must-revalidate")).toBe(120);
    expect(cacheSeconds("max-age=86400")).toBe(JWKS_CACHE_MAX_S);
    expect(cacheSeconds("no-store")).toBe(0);
    expect(cacheSeconds("no-cache, max-age=600")).toBe(0);
    expect(cacheSeconds("max-age=0")).toBe(0);
    expect(cacheSeconds(null)).toBe(DEFAULT_CACHE_S);
    expect(cacheSeconds("public")).toBe(DEFAULT_CACHE_S);
  });
});

describe("keysFromUrl with a stand-in fetch", () => {
  beforeEach(() => clearKeySetCache());
  const URL1 = "https://keys.example.test/jwks.json";

  function fakeFetch(answers: FetchedKeySet[]) {
    const calls: string[] = [];
    const fetch = async (url: string) => {
      calls.push(url);
      const next = answers.shift();
      if (!next) throw new Error("no more answers");
      return next;
    };
    return { calls, fetch };
  }

  test("cached for max-age, then fetched again", async () => {
    let now = 1_000_000;
    const f = fakeFetch([
      { status: 200, cacheControl: "max-age=60", body: setOf(a) },
      { status: 200, cacheControl: "max-age=60", body: setOf(a, b) },
    ]);
    const opts = { allowPrivate: false, fetch: f.fetch, now: () => now };
    const r1 = await keysFromUrl(URL1, opts);
    expect(r1.ok && !r1.fromCache && r1.keys.length).toBe(1);
    now += 59_000;
    const r2 = await keysFromUrl(URL1, opts);
    expect(r2.ok && r2.fromCache).toBe(true);
    now += 2_000;
    const r3 = await keysFromUrl(URL1, opts);
    expect(r3.ok && !r3.fromCache && r3.keys.length).toBe(2);
    expect(f.calls).toHaveLength(2);
  });

  test("no-store: every request fetches; an unknown-kid refresh right after doesn't fetch twice", async () => {
    let now = 5_000_000;
    const f = fakeFetch([
      { status: 200, cacheControl: "no-store", body: setOf(a) },
      { status: 200, cacheControl: "no-store", body: setOf(a) },
    ]);
    const opts = { allowPrivate: false, fetch: f.fetch, now: () => now };
    await keysFromUrl(URL1, opts);
    const refresh = await keysFromUrl(URL1, { ...opts, refresh: true });
    expect(refresh.ok && refresh.keys.length).toBe(0);
    expect(f.calls).toHaveLength(1);
    now += 1_000;
    await keysFromUrl(URL1, opts);
    expect(f.calls).toHaveLength(2);
  });

  test("refresh (unknown kid) refetches a cached set, at most every REFETCH_MIN_MS", async () => {
    let now = 9_000_000;
    const f = fakeFetch([
      { status: 200, cacheControl: "max-age=3600", body: setOf(a) },
      { status: 200, cacheControl: "max-age=3600", body: setOf(a, b) },
    ]);
    const opts = { allowPrivate: false, fetch: f.fetch, now: () => now };
    await keysFromUrl(URL1, opts);
    // Right after a fetch: the cached set is used even with refresh.
    expect((await keysFromUrl(URL1, { ...opts, refresh: true })).ok).toBe(true);
    expect(f.calls).toHaveLength(1);
    now += REFETCH_MIN_MS;
    const r = await keysFromUrl(URL1, { ...opts, refresh: true });
    expect(r.ok && r.keys.map((k) => k.kid)).toEqual([a.kid, b.kid]);
    expect(f.calls).toHaveLength(2);
  });

  test("a failed fetch drops the cached set; errors and bad sets are refusals", async () => {
    let now = 20_000_000;
    const f = fakeFetch([
      { status: 200, cacheControl: "max-age=10", body: setOf(a) },
      { status: 503, cacheControl: null, body: "" },
      { status: 200, cacheControl: null, body: "{not json" },
    ]);
    const opts = { allowPrivate: false, fetch: f.fetch, now: () => now };
    expect((await keysFromUrl(URL1, opts)).ok).toBe(true);
    now += 11_000;
    expect(await keysFromUrl(URL1, opts)).toEqual({ ok: false, problem: "fetch_failed" });
    expect(await keysFromUrl(URL1, opts)).toEqual({ ok: false, problem: "not_json" });
    expect(await keysFromUrl(URL1, opts)).toEqual({ ok: false, problem: "fetch_failed" });
  });

  test("the cache is per URL and per private-address tick", async () => {
    const f = fakeFetch([
      { status: 200, cacheControl: "max-age=600", body: setOf(a) },
      { status: 200, cacheControl: "max-age=600", body: setOf(b) },
    ]);
    const r1 = await keysFromUrl(URL1, { allowPrivate: false, fetch: f.fetch });
    const r2 = await keysFromUrl(URL1, { allowPrivate: true, fetch: f.fetch });
    expect(r1.ok && r1.keys[0].kid).toBe(a.kid);
    expect(r2.ok && r2.keys[0].kid).toBe(b.kid);
  });
});

describe("keysFromUrl against a local server (the real fetch)", () => {
  let server: http.Server;
  let base = "";
  let body = setOf(a);
  let hits = 0;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits++;
      if (req.url === "/redirect") {
        res.writeHead(302, { Location: "/jwks" });
        res.end();
      } else if (req.url === "/big") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ keys: [a.publicJwk], pad: "x".repeat(JWKS_MAX_BYTES + 10) }));
      } else if (req.url === "/missing") {
        res.writeHead(404);
        res.end();
      } else {
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "max-age=300" });
        res.end(body);
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));
  beforeEach(() => clearKeySetCache());

  test("fetches and caches the set (localhost over http only outside production)", async () => {
    hits = 0;
    body = setOf(a, b);
    const r = await keysFromUrl(`${base}/jwks`, { allowPrivate: false, nodeEnv: "test" });
    expect(r.ok && r.keys.map((k) => k.kid)).toEqual([a.kid, b.kid]);
    const again = await keysFromUrl(`${base}/jwks`, { allowPrivate: false, nodeEnv: "test" });
    expect(again.ok && again.fromCache).toBe(true);
    expect(hits).toBe(1);
  });

  test("the D12 rules: in production, http and loopback are refused before any request", async () => {
    hits = 0;
    const r = await keysFromUrl(`${base}/jwks`, { allowPrivate: true, nodeEnv: "production" });
    expect(r).toEqual({ ok: false, problem: "fetch_failed" });
    for (const url of ["https://169.254.169.254/jwks", "https://[fe80::1]/jwks", "https://10.0.0.5/jwks"]) {
      expect(await keysFromUrl(url, { allowPrivate: false, nodeEnv: "production" })).toEqual({ ok: false, problem: "fetch_failed" });
    }
    expect(hits).toBe(0);
  });

  test("redirects are not followed; non-200 and oversized answers fail", async () => {
    for (const path of ["/redirect", "/missing", "/big"]) {
      expect(await keysFromUrl(`${base}${path}`, { allowPrivate: false, nodeEnv: "test" })).toEqual({
        ok: false,
        problem: "fetch_failed",
      });
    }
  });
});
