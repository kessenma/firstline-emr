// apps/cli/src/auth.ts
// Keys and tokens (OpenEMR plan, Phase 8 → CD3, CD4, CD13). `firstline login` makes an ES384 key
// pair here; every other command signs a short assertion (iss = sub = key id, aud = the token
// URL, exp ≤ 5 minutes, a fresh jti) and trades it for a 5-minute `flc_` token, kept in memory
// only. The version handshake (`GET /api/cli/info`) runs before pairing and before each command.

import { createPrivateKey, generateKeyPairSync, randomUUID, sign, type JsonWebKey } from "node:crypto";
import {
  CLI_ASSERTION_MAX_SECONDS,
  CLI_CONTRACT,
  CLI_DOWNLOAD_PATH,
  CLI_TOKEN_FORM,
  ExitCode,
  contractsMatch,
  type CliInfo,
  type CliPublicJwk,
  type TokenResponse,
} from "@firstline/shared/cli";
import { configDir, findServer, normalizeServer, type FoundServer, type ServerConfig } from "./config";
import { HttpClient } from "./http";
import { CliError, expiryWarning, type CommandContext, type Runtime } from "./output";
import { CLI_VERSION } from "./version";

/** Signed assertions live this long: under the 5-minute cap, with room for a slow server clock. */
const ASSERTION_SECONDS = Math.min(240, CLI_ASSERTION_MAX_SECONDS);
/** A cached token is replaced this long before it runs out. */
const TOKEN_MARGIN_MS = 30_000;

/** The server reads the CLI version from `cli_version` (token form) or `firstline/<v>` here. */
export const USER_AGENT = `firstline/${CLI_VERSION}`;

export function makeKeyPair(): { publicJwk: CliPublicJwk; privateJwk: JsonWebKey } {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-384" });
  const pub = publicKey.export({ format: "jwk" }) as JsonWebKey;
  return {
    publicJwk: { kty: "EC", crv: "P-384", x: String(pub.x), y: String(pub.y) },
    privateJwk: privateKey.export({ format: "jwk" }) as JsonWebKey,
  };
}

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The client assertion for POST /api/cli/token (CD4). */
export function signAssertion(
  privateJwk: JsonWebKey,
  claims: { keyId: string; audience: string; now: Date },
): string {
  const iat = Math.floor(claims.now.getTime() / 1000);
  const header = b64url({ alg: "ES384", typ: "JWT", kid: claims.keyId });
  const payload = b64url({
    iss: claims.keyId,
    sub: claims.keyId,
    aud: claims.audience,
    iat,
    exp: iat + ASSERTION_SECONDS,
    jti: randomUUID(),
  });
  const key = createPrivateKey({ key: privateJwk, format: "jwk" });
  const signature = sign("sha384", Buffer.from(`${header}.${payload}`), { key, dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${signature.toString("base64url")}`;
}

/** The token URL the assertion names: always the server's public address (CD4, P8-E). */
export function tokenAudience(config: Pick<ServerConfig, "server">): string {
  return `${config.server}/api/cli/token`;
}

export interface Handshake {
  info: CliInfo;
  /** The server's Date header, for the clock check. */
  date: string | null;
}

/** GET /api/cli/info; a different contract major stops with exit 2 (CD13). */
export async function handshake(client: HttpClient, server: string): Promise<Handshake> {
  const res = await client.request<CliInfo>("/api/cli/info", { auth: false });
  const info = res.body;
  if (!info || typeof info.contract !== "string") {
    throw new CliError(ExitCode.Failed, `${server} didn't answer like a Firstline server.`);
  }
  if (!contractsMatch(CLI_CONTRACT, info.contract)) {
    throw new CliError(
      ExitCode.Usage,
      `This firstline speaks contract ${CLI_CONTRACT}; ${server} speaks ${info.contract}. Download the CLI again: ${server}${CLI_DOWNLOAD_PATH}`,
    );
  }
  return { info, date: res.headers.get("date") };
}

/** Access tokens in memory, renewed before they run out (CD4). */
export class TokenSource {
  private cached: { token: string; validUntil: number } | null = null;
  last: TokenResponse | null = null;

  constructor(
    private readonly client: HttpClient,
    private readonly config: ServerConfig,
    private readonly rt: Runtime,
    private readonly onAnswer: (answer: TokenResponse) => void,
  ) {}

  async get(force: boolean): Promise<string> {
    const now = this.rt.now().getTime();
    if (!force && this.cached && now < this.cached.validUntil) return this.cached.token;
    const res = await this.client.request<TokenResponse>("/api/cli/token", {
      method: "POST",
      auth: false,
      // A new jti per call: retried only when the request can't have reached the app, or after a
      // 429 or a proxy's 502/503. The server records a jti before its rate limit answers, so
      // every attempt signs a new assertion (a repeated one is refused as already used).
      idempotent: false,
      form: () => ({
        grant_type: CLI_TOKEN_FORM.grantType,
        client_assertion_type: CLI_TOKEN_FORM.assertionType,
        client_assertion: signAssertion(this.config.privateJwk, {
          keyId: this.config.keyId,
          audience: tokenAudience(this.config),
          now: this.rt.now(),
        }),
        // Shown to admins as the key's CLI version (CD18 → last used).
        cli_version: CLI_VERSION,
      }),
    });
    const answer = res.body;
    if (!answer || typeof answer.access_token !== "string") {
      throw new CliError(ExitCode.Failed, "The server's token answer was incomplete.");
    }
    const ttlMs = Math.max(0, (Number(answer.expires_in) || 0) * 1000 - TOKEN_MARGIN_MS);
    this.cached = { token: answer.access_token, validUntil: now + ttlMs };
    this.last = answer;
    this.onAnswer(answer);
    return answer.access_token;
  }
}

/** Where requests go: FIRSTLINE_CONNECT_URL (inside the web container, P8-E), else the typed address. */
export function connectBase(config: Pick<ServerConfig, "address">, env: Record<string, string | undefined>): string {
  return normalizeServer(env.FIRSTLINE_CONNECT_URL || config.address);
}

export interface Session {
  found: FoundServer;
  config: ServerConfig;
  /** Authorized client for the server's routes. */
  api: HttpClient;
  tokens: TokenSource;
  handshake: Handshake;
}

/**
 * Loads the key for --server (or the only one), checks the contract, and returns a client that
 * sends a token. Each token answer feeds the expiry warning (CD15).
 */
export async function openSession(ctx: CommandContext, opts: { retryBudgetMs?: number } = {}): Promise<Session> {
  const dir = configDir(ctx.options, ctx.io.env);
  const found = findServer(dir, typeof ctx.options.server === "string" ? ctx.options.server : undefined);
  const config = found.config;
  const base = connectBase(config, ctx.io.env);
  const onRetry = (m: string) => ctx.out.progress(m);
  const plain = new HttpClient(base, ctx.rt, { retryBudgetMs: opts.retryBudgetMs, onRetry, userAgent: USER_AGENT });
  const hs = await handshake(plain, config.server);
  const tokens = new TokenSource(plain, config, ctx.rt, (answer) => {
    ctx.out.warn(expiryWarning(answer.key_expires_at, ctx.rt.now()));
  });
  const api = new HttpClient(base, ctx.rt, {
    retryBudgetMs: opts.retryBudgetMs,
    onRetry,
    userAgent: USER_AGENT,
    authorize: (force) => tokens.get(force),
  });
  return { found, config, api, tokens, handshake: hs };
}
