// lib/fhir/remote/http.ts
// Every request to the connected server goes through here (D12):
//   - the URL passes urlRules.checkServerUrl and has the same origin as the connection's base URL
//     (discovered endpoints, export status and file URLs included), or it is refused;
//   - the host name is resolved by our own lookup, which runs urlRules.classifyHost on every
//     address it resolves to and refuses the request if any is refused. The socket connects to
//     the addresses that were checked, so a name can't switch to another address in between;
//   - redirects are never followed (a 3xx comes back as a response; callers treat it as an error);
//   - time-outs: until the response headers arrive (timeoutMs), and between body chunks
//     (idleTimeoutMs), so a slow export file keeps going while it sends;
//   - certificates are always verified. A connection may add its organization's own certificate
//     authority (`caCertificate`, Q54; caCert.ts): it joins the default roots for this client's
//     requests only (they all go to the connection's origin, above). Never process-wide.
//   - or, instead, a connection may trust one server certificate by its SHA-256 fingerprint
//     (`pinnedCertificateSha256`, Q35; pinnedCert.ts): Firstline opens the TLS connection itself
//     and hands it to the request only after the presented certificate has exactly that
//     fingerprint, names the host and is within its dates; otherwise nothing is sent and the
//     request fails with the reason. The local-test skip (`insecureLocalTls`) doesn't apply then.
// Built on node:http / node:https (works in Node and Bun) so the lookup can be ours.

import dns from "node:dns";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import tls, { type TLSSocket } from "node:tls";
import { caCertificateList } from "./caCert";
import {
  matchPinnedCertificate,
  normalizeFingerprint,
  openTlsSocket,
  peerCertificateRaw,
  PinnedCertificateError,
  PIN_MESSAGES,
} from "./pinnedCert";
import { addressAllowed as addressAllowedByRules, checkServerUrl, classifyHost } from "./urlRules";
import { RemoteError } from "./types";
import { errorFromNetwork } from "./errors";

export interface ResolvedAddress {
  address: string;
  family: number;
}

export interface RemoteHttpConfig {
  /** The connection's FHIR base URL. */
  baseUrl: string;
  /** The admin said the server is on the organization's private network. */
  allowPrivate?: boolean;
  /** Defaults to process.env.NODE_ENV. Localhost is allowed only outside production. */
  nodeEnv?: string;
  /** Until the response headers arrive. Default 30 s. */
  timeoutMs?: number;
  /** Longest pause between body chunks. Default 60 s. */
  idleTimeoutMs?: number;
  /** Largest body text()/json() reads. Default 50 MB (stream bigger files with `body`). */
  maxBodyBytes?: number;
  /** Name resolution (tests). Default: dns.lookup with all addresses. */
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
  /**
   * Accept a self-signed certificate. Honoured only for a loopback host outside production (the
   * local test OpenEMR); ignored everywhere else.
   */
  insecureLocalTls?: boolean;
  /**
   * The organization's own certificate authority (PEM, checked with caCert.ts when saved), trusted
   * in addition to the default roots for this connection's requests only (Q54).
   */
  caCertificate?: string | null;
  /**
   * The one server certificate this connection trusts, by SHA-256 fingerprint (Q35;
   * pinnedCert.ts). Can't be combined with `caCertificate`.
   */
  pinnedCertificateSha256?: string | null;
}

export interface RemoteResponse {
  status: number;
  headers: Headers;
  url: string;
  /** The body as a stream (read it once: body, text() or json()). */
  body: ReadableStream<Uint8Array>;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T | null>;
}

export interface RequestInit {
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  timeoutMs?: number;
}

export interface RemoteHttp {
  readonly baseUrl: string;
  readonly origin: string;
  /** A path relative to the base URL ("Patient/1", "$export") or an absolute URL → checked URL. */
  url(pathOrUrl: string, what?: string): URL;
  request(method: string, url: string | URL, init?: RequestInit): Promise<RemoteResponse>;
}

class AddressRefused extends Error {
  readonly code = "FL_ADDRESS_REFUSED";
}

function defaultResolve(hostname: string): Promise<ResolvedAddress[]> {
  return dns.promises.lookup(hostname, { all: true, verbatim: true });
}

export function createRemoteHttp(cfg: RemoteHttpConfig): RemoteHttp {
  const nodeEnv = cfg.nodeEnv ?? process.env.NODE_ENV;
  const ruleOpts = { allowPrivate: !!cfg.allowPrivate, nodeEnv };
  const checked = checkServerUrl(cfg.baseUrl, ruleOpts);
  if (!checked.ok) throw new RemoteError("connection", checked.message);
  const base = checked.url;
  const baseUrl = base.toString().replace(/\/+$/, "");
  const origin = base.origin;
  const timeoutMs = cfg.timeoutMs ?? 30_000;
  const idleTimeoutMs = cfg.idleTimeoutMs ?? 60_000;
  const maxBodyBytes = cfg.maxBodyBytes ?? 50 * 1024 * 1024;
  const resolve = cfg.resolve ?? defaultResolve;
  const extraCas = caCertificateList(cfg.caCertificate);
  // Node replaces its trust store when `ca` is given, so the default roots go first.
  const trusted = extraCas.length ? [...defaultRoots(), ...extraCas] : null;
  const pin = cfg.pinnedCertificateSha256 ? normalizeFingerprint(cfg.pinnedCertificateSha256) : null;
  // A stored value that isn't a fingerprint is refused, never ignored (that would mean no check).
  if (cfg.pinnedCertificateSha256 && !pin) throw new PinnedCertificateError("changed", PIN_MESSAGES.changed);
  if (pin && extraCas.length) throw new RemoteError("connection", PIN_MESSAGES.bothChoices);

  /** May the socket connect to this address for this host name? */
  function addressAllowed(ip: string, hostname: string): boolean {
    return addressAllowedByRules(ip, hostname, ruleOpts);
  }

  const lookup: LookupFunction = (hostname, options, callback) => {
    const wantAll = typeof options === "object" && options !== null && !!options.all;
    resolve(hostname)
      .then((addrs) => {
        if (!addrs.length) throw Object.assign(new Error("no address"), { code: "ENOTFOUND" });
        if (addrs.some((a) => !addressAllowed(a.address, hostname))) {
          throw new AddressRefused("The server's name points to an address that can't be used.");
        }
        if (wantAll) (callback as (e: null, a: ResolvedAddress[]) => void)(null, addrs);
        else callback(null, addrs[0].address, addrs[0].family);
      })
      .catch((e) => callback(e as NodeJS.ErrnoException, "", 0));
  };

  function url(pathOrUrl: string, what = "request"): URL {
    let u: URL;
    try {
      u = /^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl) ? new URL(pathOrUrl) : new URL(`${baseUrl}/${pathOrUrl.replace(/^\/+/, "")}`);
    } catch {
      throw new RemoteError("connection", `${what}: not a usable address`);
    }
    const c = checkServerUrl(u.toString(), ruleOpts);
    if (!c.ok) throw new RemoteError("connection", `${what}: ${c.message}`);
    if (u.origin !== origin) {
      throw new RemoteError("connection", `${what}: the server pointed to another address; only ${origin} is used`);
    }
    return u;
  }

  function request(method: string, target: string | URL, init: RequestInit = {}): Promise<RemoteResponse> {
    const u = typeof target === "string" ? url(target) : url(target.toString());
    const isHttps = u.protocol === "https:";
    const pinned = isHttps && !!pin;
    const insecure =
      !pinned && !!cfg.insecureLocalTls && isHttps && classifyHost(u.hostname) === "loopback" && nodeEnv !== "production";
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    const body = init.body === undefined ? undefined : typeof init.body === "string" ? Buffer.from(init.body, "utf8") : Buffer.from(init.body);
    if (body) headers["Content-Length"] = String(body.length);
    const what = `${method} ${u.pathname.split("/").slice(-1)[0] || "/"}`;

    return new Promise<RemoteResponse>((resolveRes, reject) => {
      const mod = isHttps ? https : http;
      let settled = false;
      const fail = (e: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (e instanceof AddressRefused || (e as { code?: string })?.code === "FL_ADDRESS_REFUSED") {
          reject(new RemoteError("connection", (e as Error).message));
        } else {
          reject(errorFromNetwork(what, e));
        }
      };
      let pinnedSocket: TLSSocket | null = null;
      // Pinned (Q35): no agent; the request gets a socket only once its certificate has passed.
      const connection = pinned
        ? {
            createConnection: (_opts: unknown, done: (err: Error | null, socket?: TLSSocket) => void) => {
              openTlsSocket({
                hostname: u.hostname,
                port: Number(u.port) || 443,
                allowPrivate: ruleOpts.allowPrivate,
                nodeEnv,
                resolve,
                timeoutMs: init.timeoutMs ?? timeoutMs,
              })
                .then((socket) => {
                  pinnedSocket = socket;
                  const check = matchPinnedCertificate({ raw: peerCertificateRaw(socket), pin: pin!, hostname: u.hostname });
                  if (!check.ok) {
                    socket.destroy();
                    throw new PinnedCertificateError(check.reason, check.message);
                  }
                  if (settled) {
                    socket.destroy();
                    return;
                  }
                  done(null, socket);
                })
                .catch((e) => done(e instanceof Error ? e : new Error(String(e))));
              return undefined;
            },
          }
        : { lookup, agent: false as const };
      const req = mod.request(
        u,
        {
          method,
          headers,
          ...connection,
          ...(isHttps && !pinned ? { rejectUnauthorized: !insecure, ...(trusted ? { ca: trusted } : {}) } : {}),
        } as https.RequestOptions,
        (res) => {
          if (settled) {
            res.destroy();
            return;
          }
          settled = true;
          clearTimeout(timer);
          resolveRes(wrapResponse(res, u.toString(), idleTimeoutMs, maxBodyBytes, what));
        },
      );
      const timer = setTimeout(() => {
        req.destroy();
        (pinnedSocket as TLSSocket | null)?.destroy();
        fail(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }));
      }, init.timeoutMs ?? timeoutMs);
      req.on("error", fail);
      req.end(body);
    });
  }

  return { baseUrl, origin, url, request };
}

/** The roots Node trusts by default (bundled, plus NODE_EXTRA_CA_CERTS where Node reports them). */
function defaultRoots(): readonly string[] {
  const get = (tls as unknown as { getCACertificates?: (type?: string) => string[] }).getCACertificates;
  if (typeof get === "function") {
    try {
      return get("default");
    } catch {
      // fall through
    }
  }
  return tls.rootCertificates;
}

function headersOf(res: IncomingMessage): Headers {
  const h = new Headers();
  for (const [k, v] of Object.entries(res.headers)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) for (const x of v) h.append(k, x);
    else h.set(k, String(v));
  }
  return h;
}

function wrapResponse(
  res: IncomingMessage,
  url: string,
  idleTimeoutMs: number,
  maxBodyBytes: number,
  what: string,
): RemoteResponse {
  let used = false;
  const stream = (): ReadableStream<Uint8Array> => {
    if (used) throw new Error("Response body already read");
    used = true;
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return new ReadableStream<Uint8Array>({
      start(controller) {
        const finish = (e?: unknown) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (e) controller.error(e);
          else controller.close();
        };
        const arm = () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            res.destroy();
            finish(new RemoteError("transient", `${what}: the server stopped sending`));
          }, idleTimeoutMs);
        };
        arm();
        res.on("data", (chunk: Buffer) => {
          if (done) return;
          arm();
          controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
          if ((controller.desiredSize ?? 1) <= 0) res.pause();
        });
        res.on("end", () => finish());
        res.on("error", (e) => finish(errorFromNetwork(what, e)));
        res.on("aborted", () => finish(new RemoteError("transient", `${what}: the connection broke`)));
      },
      pull() {
        res.resume();
      },
      cancel() {
        done = true;
        clearTimeout(timer);
        res.destroy();
      },
    });
  };

  async function text(): Promise<string> {
    const reader = stream().getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        await reader.cancel();
        throw new RemoteError("validation", `${what}: the answer is larger than ${maxBodyBytes} bytes`);
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  return {
    status: res.statusCode ?? 0,
    headers: headersOf(res),
    url,
    get body() {
      return stream();
    },
    text,
    async json<T>() {
      const t = await text();
      if (!t) return null;
      try {
        return JSON.parse(t) as T;
      } catch {
        return null;
      }
    },
  };
}
