// scripts/fhir-api-client/client.ts
//
// A small client for Firstline's read-only FHIR API (OpenEMR plan, Phase 7): SMART Backend
// Services (client_credentials with a signed JWT, private_key_jwt) and Bulk Data export. Bun or
// Node with nothing but node:crypto and fetch, so another team can read it as an example.
//
//   1. makeKeyPair("ES384" | "RS384")  → a key pair; paste `publicJwks(key)` into Firstline
//      (Admin → Data exchange → API clients → Register a client) and note the client id it shows.
//   2. new FhirApiClient({ fhirBase, clientId, key }).token()  → signs an assertion and gets a
//      5-minute access token from the token URL that discovery names.
//   3. client.read / client.search / client.searchAll (follows `next` links)
//   4. client.bulkExport({ level, since, types }) → kick-off, polls the status URL, then
//      client.download(manifest, folder) writes the output, deleted and error files.
//
// The private key never leaves this machine: only the signed assertion is sent.

import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign, type KeyObject } from "node:crypto";

export type Alg = "ES384" | "RS384";

export interface KeyPair {
  alg: Alg;
  kid: string;
  privateKey: KeyObject;
  /** The public key as a JWK, with kid, alg and use. */
  publicJwk: Record<string, unknown>;
}

/** RFC 7638 thumbprint of a public JWK (used as its `kid`). */
export function thumbprint(jwk: Record<string, unknown>): string {
  const members = jwk.kty === "RSA" ? ["e", "kty", "n"] : ["crv", "kty", "x", "y"];
  const canonical = `{${members.map((m) => `${JSON.stringify(m)}:${JSON.stringify(jwk[m])}`).join(",")}}`;
  return createHash("sha256").update(canonical, "utf8").digest("base64url");
}

/** A new key pair: EC P-384 for ES384, RSA 3072 for RS384. */
export function makeKeyPair(alg: Alg): KeyPair {
  const pair =
    alg === "ES384"
      ? generateKeyPairSync("ec", { namedCurve: "P-384" })
      : generateKeyPairSync("rsa", { modulusLength: 3072 });
  const jwk = pair.publicKey.export({ format: "jwk" }) as Record<string, unknown>;
  const kid = thumbprint(jwk);
  return { alg, kid, privateKey: pair.privateKey, publicJwk: { ...jwk, kid, alg, use: "sig" } };
}

/** What to paste into Firstline: a JWK Set with the public key only. */
export function publicJwks(...keys: KeyPair[]): { keys: Array<Record<string, unknown>> } {
  return { keys: keys.map((k) => k.publicJwk) };
}

/** The private key as a JWK with its kid and alg (for saving to a file only you can read). */
export function privateJwk(key: KeyPair): Record<string, unknown> {
  return { ...(key.privateKey.export({ format: "jwk" }) as Record<string, unknown>), kid: key.kid, alg: key.alg };
}

/** A key pair back from `privateJwk`. */
export function keyFromPrivateJwk(jwk: Record<string, unknown>): KeyPair {
  const alg = jwk.alg as Alg;
  if (alg !== "ES384" && alg !== "RS384") throw new Error("The saved key has no alg ES384 or RS384.");
  const { alg: _a, kid, ...material } = jwk;
  const privateKey = createPrivateKey({ key: material as never, format: "jwk" });
  const pub = createPublicKey(privateKey).export({ format: "jwk" }) as Record<string, unknown>;
  return { alg, kid: String(kid), privateKey, publicJwk: { ...pub, kid, alg, use: "sig" } };
}

const b64url = (v: unknown) => Buffer.from(JSON.stringify(v), "utf8").toString("base64url");

/**
 * The client assertion (SMART Backend Services): iss = sub = client id, aud = the token URL, a
 * unique jti, exp at most 5 minutes ahead, signed with the private key.
 */
export function signAssertion(key: KeyPair, clientId: string, tokenUrl: string, now = Date.now()): string {
  const header = { alg: key.alg, kid: key.kid, typ: "JWT" };
  const iat = Math.floor(now / 1000);
  const payload = { iss: clientId, sub: clientId, aud: tokenUrl, jti: randomUUID(), iat, exp: iat + 240 };
  const input = `${b64url(header)}.${b64url(payload)}`;
  const signature =
    key.alg === "ES384"
      ? sign("sha384", Buffer.from(input), { key: key.privateKey, dsaEncoding: "ieee-p1363" })
      : sign("sha384", Buffer.from(input), key.privateKey);
  return `${input}.${signature.toString("base64url")}`;
}

export interface FhirResponse<T = any> {
  status: number;
  headers: Headers;
  body: T;
  text: string;
}

export interface BulkManifest {
  transactionTime: string;
  request: string;
  requiresAccessToken: boolean;
  output: Array<{ type: string; url: string; count?: number }>;
  deleted?: Array<{ type: string; url: string; count?: number }>;
  error: Array<{ type: string; url: string; count?: number }>;
}

export interface BulkExportOptions {
  /** "system" ($export), "patient" (Patient/$export) or "group" (Group/<id>/$export). */
  level: "system" | "patient" | "group";
  group?: string;
  types?: string[];
  since?: Date | string;
  /** Called after each status poll with the status code and X-Progress. */
  onPoll?: (status: number, progress: string | null) => void;
  /** Stop polling after this many polls (default 200). */
  maxPolls?: number;
}

export interface ClientOptions {
  /** `<server>/api/fhir` */
  fhirBase: string;
  clientId: string;
  key: KeyPair;
  /** Scopes to ask for (default system/*.rs). */
  scope?: string;
}

/** A FHIR API client with one key: tokens, reads, searches, bulk export. */
export class FhirApiClient {
  readonly fhirBase: string;
  private accessToken: string | null = null;
  private expiresAt = 0;
  grantedScope: string | null = null;

  constructor(private readonly opts: ClientOptions) {
    this.fhirBase = opts.fhirBase.replace(/\/+$/, "");
  }

  /** SMART discovery (`.well-known/smart-configuration`). */
  async discovery(): Promise<Record<string, any>> {
    const res = await fetch(`${this.fhirBase}/.well-known/smart-configuration`, { headers: { Accept: "application/json" } });
    if (res.status !== 200) throw new Error(`Discovery answered ${res.status}.`);
    return (await res.json()) as Record<string, any>;
  }

  /** Asks for a token; returns the raw answer (status and JSON) without keeping it. */
  async requestToken(scope = this.opts.scope ?? "system/*.rs"): Promise<{ status: number; body: any; retryAfter: string | null }> {
    const tokenUrl = (await this.discovery()).token_endpoint as string;
    const res = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        scope,
        client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        client_assertion: signAssertion(this.opts.key, this.opts.clientId, tokenUrl),
      }),
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, body, retryAfter: res.headers.get("retry-after") };
  }

  /** A live access token (a new one shortly before the old one expires). */
  async token(): Promise<string> {
    if (this.accessToken && Date.now() < this.expiresAt - 30_000) return this.accessToken;
    const res = await this.requestToken();
    if (res.status !== 200 || typeof res.body?.access_token !== "string") {
      throw new Error(`Token request answered ${res.status}: ${res.body?.error ?? ""} ${res.body?.error_description ?? ""}`.trim());
    }
    this.accessToken = res.body.access_token;
    this.grantedScope = res.body.scope ?? null;
    this.expiresAt = Date.now() + Number(res.body.expires_in ?? 300) * 1000;
    return this.accessToken!;
  }

  /** Forget the current token (the next call asks for a new one). */
  forgetToken(): void {
    this.accessToken = null;
  }

  /** GET a FHIR path (relative to the base) or a full URL, with the access token. */
  async get<T = any>(pathOrUrl: string, headers: Record<string, string> = {}): Promise<FhirResponse<T>> {
    const url = /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${this.fhirBase}/${pathOrUrl.replace(/^\/+/, "")}`;
    const res = await fetch(url, {
      headers: { Accept: "application/fhir+json", Authorization: `Bearer ${await this.token()}`, ...headers },
    });
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: res.status, headers: res.headers, body, text };
  }

  async delete(url: string): Promise<number> {
    const res = await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${await this.token()}` } });
    await res.arrayBuffer();
    return res.status;
  }

  /** One resource by type and id. */
  read(type: string, id: string): Promise<FhirResponse> {
    return this.get(`${type}/${encodeURIComponent(id)}`);
  }

  /** One page of a search. */
  search(type: string, params: Record<string, string> = {}): Promise<FhirResponse> {
    const q = new URLSearchParams(params).toString();
    return this.get(`${type}${q ? `?${q}` : ""}`);
  }

  /** Every page of a search (follows `next` links); returns the pages. */
  async searchAll(type: string, params: Record<string, string> = {}, maxPages = 100): Promise<any[]> {
    const pages: any[] = [];
    let res = await this.search(type, params);
    for (;;) {
      if (res.status !== 200) throw new Error(`Search answered ${res.status}.`);
      pages.push(res.body);
      const next = (res.body?.link ?? []).find((l: { relation: string }) => l.relation === "next")?.url;
      if (!next || pages.length >= maxPages) return pages;
      res = await this.get(next);
    }
  }

  /** A patient's problems (Condition search by patient, every page). */
  async problems(patientId: string): Promise<any[]> {
    const pages = await this.searchAll("Condition", { patient: patientId });
    return pages.flatMap((p) => (p.entry ?? []).map((e: { resource: unknown }) => e.resource));
  }

  /** Starts a bulk export; returns the status URL (Content-Location). */
  async startExport(o: BulkExportOptions): Promise<{ status: number; statusUrl: string | null; body: any; retryAfter: string | null }> {
    const path = o.level === "system" ? "$export" : o.level === "patient" ? "Patient/$export" : `Group/${encodeURIComponent(o.group ?? "")}/$export`;
    const params = new URLSearchParams();
    if (o.types?.length) params.set("_type", o.types.join(","));
    if (o.since) params.set("_since", typeof o.since === "string" ? o.since : o.since.toISOString());
    const q = params.toString();
    const res = await this.get(`${path}${q ? `?${q}` : ""}`, { Prefer: "respond-async" });
    return { status: res.status, statusUrl: res.headers.get("content-location"), body: res.body, retryAfter: res.headers.get("retry-after") };
  }

  /** Polls a status URL until the manifest is there (waits Retry-After between polls). */
  async waitForExport(statusUrl: string, o: Pick<BulkExportOptions, "onPoll" | "maxPolls"> = {}): Promise<BulkManifest> {
    for (let i = 0; i < (o.maxPolls ?? 200); i++) {
      const res = await this.get(statusUrl);
      o.onPoll?.(res.status, res.headers.get("x-progress"));
      if (res.status === 200) return res.body as BulkManifest;
      if (res.status !== 202 && res.status !== 429) throw new Error(`Export status answered ${res.status}.`);
      const wait = Math.max(1, Number(res.headers.get("retry-after") ?? "5"));
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
    throw new Error("The export didn't finish in time.");
  }

  /** Kick-off and wait: the finished manifest and its status URL. */
  async bulkExport(o: BulkExportOptions): Promise<{ manifest: BulkManifest; statusUrl: string }> {
    const started = await this.startExport(o);
    if (started.status !== 202 || !started.statusUrl) throw new Error(`Export kick-off answered ${started.status}.`);
    return { manifest: await this.waitForExport(started.statusUrl, o), statusUrl: started.statusUrl };
  }

  /** Downloads one export file (NDJSON text). */
  async downloadFile(url: string): Promise<{ status: number; text: string }> {
    const res = await fetch(url, { headers: { Accept: "application/fhir+ndjson", Authorization: `Bearer ${await this.token()}` } });
    return { status: res.status, text: await res.text() };
  }

  /**
   * Downloads every file of a manifest into `folder` (when given) as `<kind>-<n>-<Type>.ndjson`;
   * returns the lines per kind and type.
   */
  async download(manifest: BulkManifest, folder?: string): Promise<Record<"output" | "deleted" | "error", Record<string, any[]>>> {
    const out = { output: {}, deleted: {}, error: {} } as Record<"output" | "deleted" | "error", Record<string, any[]>>;
    let n = 0;
    for (const kind of ["output", "deleted", "error"] as const) {
      for (const item of manifest[kind] ?? []) {
        const file = await this.downloadFile(item.url);
        if (file.status !== 200) throw new Error(`Download of a ${item.type} file answered ${file.status}.`);
        const lines = file.text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
        (out[kind][item.type] ??= []).push(...lines);
        if (folder) {
          const { mkdirSync, writeFileSync } = await import("node:fs");
          mkdirSync(folder, { recursive: true });
          writeFileSync(`${folder}/${kind}-${++n}-${item.type}.ndjson`, file.text);
        }
      }
    }
    return out;
  }
}
