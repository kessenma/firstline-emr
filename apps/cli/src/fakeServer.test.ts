// apps/cli/src/fakeServer.test.ts
// Test support, no tests of its own: a fake Firstline server on Bun.serve that speaks the CLI's
// wire types (@firstline/shared/cli), and an Io whose clock and sleeps are fake. P8-A builds
// the real routes; these answers follow phase-8-cli.md → Routes. All data is made up.

import { createPublicKey, verify as verifySignature, type JsonWebKey } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CLI_CONTRACT,
  CLI_TOKEN_FORM,
  CLI_TOKEN_PREFIX,
  normalizePairCode,
  type CliKeySelfResponse,
  type CliKeyView,
  type CliScope,
  type PairRequest,
  type PairResponse,
  type TokenResponse,
} from "@firstline/shared/cli";
import type { Io } from "./main";

export interface Call {
  method: string;
  path: string;
  search: string;
  headers: Headers;
  body: string;
}

export type Route = (req: Request, url: URL, body: string) => Response | Promise<Response>;

export interface Fake {
  url: string;
  calls: Call[];
  routes: Map<string, Route>;
  /** Replace or add a route ("POST /api/cli/token"). */
  on(key: string, route: Route): void;
  stop(): void;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

export function startFake(routes: Record<string, Route> = {}): Fake {
  const map = new Map(Object.entries(routes));
  const calls: Call[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const url = new URL(req.url);
      const body = await req.text();
      calls.push({ method: req.method, path: url.pathname, search: url.search, headers: req.headers, body });
      const route = map.get(`${req.method} ${url.pathname}`);
      if (!route) return json({ error: "Not found" }, 404);
      return route(req, url, body);
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    calls,
    routes: map,
    on: (key, route) => void map.set(key, route),
    stop: () => void server.stop(true),
  };
}

// ── A fake Firstline with pairing, tokens and keys/self ──

export const PAIR_CODE_TYPED = "k7qm-2xrd5-pahn4";
const DAY = 24 * 60 * 60 * 1000;

export interface FirstlineState {
  keyId: string;
  publicJwk: JsonWebKey | null;
  scopes: CliScope[];
  expiresAt: string;
  jtis: Set<string>;
  tokens: Set<string>;
  revoked: boolean;
  /** The last assertion's decoded parts, for tests. */
  lastAssertion: { header: Record<string, unknown>; payload: Record<string, unknown> } | null;
  tokenCount: number;
}

function b64urlJson(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

/**
 * A fake that pairs, issues tokens after checking the ES384 assertion like CD4 says, and answers
 * keys/self. `now` decides key expiry. Every data-exchange route must be added by the test.
 */
export function startFirstline(opts: { now?: () => Date; expiresInDays?: number; scopes?: CliScope[]; contract?: string } = {}) {
  const now = opts.now ?? (() => new Date());
  const state: FirstlineState = {
    keyId: "key-made-up-1",
    publicJwk: null,
    scopes: opts.scopes ?? ["export", "import"],
    expiresAt: new Date(now().getTime() + (opts.expiresInDays ?? 90) * DAY).toISOString(),
    jtis: new Set(),
    tokens: new Set(),
    revoked: false,
    lastAssertion: null,
    tokenCount: 0,
  };
  const fake = startFake();
  const server = fake.url;

  const keyView = (): CliKeyView => ({
    id: state.keyId,
    name: "test laptop",
    userId: "user-made-up-1",
    userName: "Amira Test",
    scopes: state.scopes,
    state: state.revoked ? "revoked" : "active",
    createdAt: "2026-12-01T10:00:00.000Z",
    createdByName: "Amira Test",
    pairExpiresAt: null,
    pairedAt: "2026-12-01T10:05:00.000Z",
    fingerprint: "sha256:made-up",
    lastUsedAt: "2026-12-14T09:00:00.000Z",
    lastUsedIp: "192.0.2.10",
    lastCliVersion: "0.1.0",
    expiresAt: state.expiresAt,
    expiryNoticeStage: 0,
    revokedAt: null,
    revokedByName: null,
  });

  const bearerOk = (req: Request): boolean => {
    const m = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "");
    return !!m && state.tokens.has(m[1]) && !state.revoked;
  };

  fake.on("GET /api/cli/info", () => json({ contract: opts.contract ?? CLI_CONTRACT, commit: "abc1234" }));
  fake.on("POST /api/cli/pair", (_req, _url, body) => {
    const p = JSON.parse(body) as PairRequest;
    const code = normalizePairCode(p.code);
    const want = normalizePairCode(PAIR_CODE_TYPED)!;
    if (!code || code.handle !== want.handle || code.secret !== want.secret) {
      return json({ error: "That code isn't valid. Make a new key in Data exchange." }, 401);
    }
    if ("d" in p.publicJwk) return json({ error: "Send the public key only" }, 400);
    state.publicJwk = p.publicJwk as JsonWebKey;
    const res: PairResponse = {
      keyId: state.keyId,
      server,
      keyName: "test laptop",
      userName: "Amira Test",
      scopes: state.scopes,
      expiresAt: state.expiresAt,
    };
    return json(res);
  });
  fake.on("POST /api/cli/token", (_req, _url, body) => {
    const form = new URLSearchParams(body);
    if (form.get("grant_type") !== CLI_TOKEN_FORM.grantType) return json({ error: "unsupported_grant_type" }, 400);
    if (form.get("client_assertion_type") !== CLI_TOKEN_FORM.assertionType) return json({ error: "invalid_client" }, 400);
    const jwt = form.get("client_assertion") ?? "";
    const [h, p, s] = jwt.split(".");
    if (!h || !p || !s || !state.publicJwk) return json({ error: "invalid_client" }, 401);
    const header = b64urlJson(h);
    const payload = b64urlJson(p);
    state.lastAssertion = { header, payload };
    const ok = verifySignature(
      "sha384",
      Buffer.from(`${h}.${p}`),
      { key: createPublicKey({ key: state.publicJwk, format: "jwk" }), dsaEncoding: "ieee-p1363" },
      Buffer.from(s, "base64url"),
    );
    if (!ok || header.alg !== "ES384") return json({ error: "Bad signature" }, 401);
    if (payload.iss !== state.keyId || payload.sub !== state.keyId) return json({ error: "Unknown key" }, 401);
    if (payload.aud !== `${server}/api/cli/token`) return json({ error: "Wrong audience. Run firstline login again." }, 401);
    const t = Math.floor(now().getTime() / 1000);
    const exp = Number(payload.exp);
    if (!(exp > t - 60 && exp <= t + 300 + 60)) return json({ error: "Assertion expired: check the clock" }, 401);
    const jti = String(payload.jti ?? "");
    if (!jti || state.jtis.has(jti)) return json({ error: "Assertion replayed" }, 401);
    state.jtis.add(jti);
    // Refused keys answer as the real token route does (lib/cli/keys/store.ts → tokenError): the
    // OAuth code in `error`, the sentence for the person in `error_description`.
    const refuse = (description: string) => json({ error: "invalid_client", error_description: description }, 401);
    if (state.revoked) return refuse("This key was revoked. Make a new key in Data exchange and run firstline login again.");
    if (new Date(state.expiresAt).getTime() <= now().getTime()) {
      return refuse(`This key expired on ${state.expiresAt.slice(0, 10)}. Make a new key in Data exchange and run firstline login again.`);
    }
    state.tokenCount++;
    const token = `${CLI_TOKEN_PREFIX}made-up-${state.tokenCount}`;
    state.tokens.add(token);
    const res: TokenResponse = {
      access_token: token,
      token_type: "Bearer",
      expires_in: 300,
      scope: state.scopes.join(" "),
      key_expires_at: state.expiresAt,
    };
    return json(res);
  });
  fake.on("GET /api/cli/keys/self", (req) => {
    if (!bearerOk(req)) return json({ error: "Sign in first" }, 401);
    return json({ server, key: keyView() } satisfies CliKeySelfResponse);
  });
  fake.on("DELETE /api/cli/keys/self", (req) => {
    if (!bearerOk(req)) return json({ error: "Sign in first" }, 401);
    state.revoked = true;
    return new Response(null, { status: 204 });
  });

  return { fake, state, server, bearerOk, keyView };
}

// ── Io for run() with a fake clock ──

export interface TestIo {
  io: Io;
  out: string[];
  err: string[];
  stdout(): string;
  stderr(): string;
  sleeps: number[];
  clock: { now: number };
  abort: AbortController;
}

export function testIo(
  opts: {
    env?: Record<string, string | undefined>;
    tty?: boolean;
    stdin?: string;
    answers?: string[];
    start?: Date;
    /** Called on every fake sleep (e.g. to abort on the third). */
    onSleep?: (ms: number, n: number) => void;
  } = {},
): TestIo {
  const out: string[] = [];
  const err: string[] = [];
  const sleeps: number[] = [];
  const clock = { now: (opts.start ?? new Date("2026-12-14T12:00:00.000Z")).getTime() };
  const abort = new AbortController();
  const answers = [...(opts.answers ?? [])];
  const io: Io = {
    out: (t) => void out.push(t),
    err: (t) => void err.push(t),
    env: opts.env ?? {},
    now: () => new Date(clock.now),
    sleep: async (ms, signal) => {
      sleeps.push(ms);
      clock.now += ms;
      opts.onSleep?.(ms, sleeps.length);
      if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
    },
    signal: abort.signal,
    stdinIsTTY: opts.tty ?? false,
    readStdin: async () => opts.stdin ?? "",
    prompt: async (q) => {
      err.push(q);
      return answers.length ? answers.shift()! : null;
    },
  };
  return {
    io,
    out,
    err,
    stdout: () => out.join(""),
    stderr: () => err.join(""),
    sleeps,
    clock,
    abort,
  };
}

/** A fresh private config folder (0700) under the scratch temp dir; removed by cleanup(). */
export function tempConfig(): { dir: string; cleanup(): void } {
  const root = mkdtempSync(join(tmpdir(), "fl-cli-"));
  const dir = join(root, "firstline");
  return { dir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
