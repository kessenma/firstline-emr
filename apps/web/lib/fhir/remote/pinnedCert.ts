// lib/fhir/remote/pinnedCert.ts
// "Trust this server's certificate" (Kyle, Q35): for an OpenEMR server on a private network with
// a certificate it made for itself. The admin checks the server's certificate (a TLS handshake
// only, no request is sent), sees its name, issuer, expiry and SHA-256 fingerprint, and confirms
// it. The fingerprint is stored on the connection, and from then on every request to that server
// (http.ts) goes ahead only when the certificate the server presents has exactly that fingerprint
// and is made out to the connection's host name and is within its dates. The fingerprint replaces
// the certificate-authority check only; nothing falls back to an unchecked connection, and
// requests to any other address are unaffected.
//
// Pure helpers (normalizeFingerprint, fingerprintOf, matchPinnedCertificate, describeCertificate)
// plus the two network pieces: openTlsSocket (connects to an address the URL rules allow; used by
// http.ts) and checkServerCertificate (the admin's "Check certificate").

import { createHash, X509Certificate } from "node:crypto";
import dns from "node:dns";
import { isIP } from "node:net";
import tls, { type TLSSocket } from "node:tls";
import type { ResolvedAddress } from "./http";
import { PIN_MESSAGES } from "./pinnedCertWords";
import { RemoteError } from "./types";
import { addressAllowed, checkServerUrl } from "./urlRules";

export { PIN_EXPIRY_WARNING_DAYS, PIN_LABEL, PIN_MESSAGES } from "./pinnedCertWords";

export type PinRefusal = "changed" | "wrong_name" | "expired" | "not_yet_valid";

/** A request refused because the server's certificate doesn't pass the pinned check. */
export class PinnedCertificateError extends RemoteError {
  constructor(
    readonly reason: PinRefusal,
    message: string,
  ) {
    super("connection", message);
    this.name = "PinnedCertificateError";
  }
}

/** The plain reason when `err` is a refused pinned certificate, else null. */
export function pinRefusalMessage(err: unknown): string | null {
  return err instanceof PinnedCertificateError ? err.message : null;
}

/** "ab:cd…", "ABCD…" or with spaces → "AB:CD:…" (64 hex digits); null when it isn't one. */
export function normalizeFingerprint(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.replace(/[\s:]/g, "").toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hex)) return null;
  return hex.match(/../g)!.join(":");
}

/** SHA-256 of the certificate's DER bytes, as colon-separated upper-case hex. */
export function fingerprintOf(raw: Uint8Array): string {
  return createHash("sha256").update(raw).digest("hex").toUpperCase().match(/../g)!.join(":");
}

function bareHost(hostname: string): string {
  return hostname.replace(/^\[/, "").replace(/\]$/, "");
}

/** Is the certificate made out to this host? The subject's name counts only without DNS names. */
export function certificateNamesHost(cert: X509Certificate, hostname: string): boolean {
  const h = bareHost(hostname);
  return isIP(h) ? cert.checkIP(h) !== undefined : cert.checkHost(h) !== undefined;
}

function day(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function readCertificate(raw: Uint8Array | null | undefined): X509Certificate | null {
  if (!raw || !raw.length) return null;
  try {
    return new X509Certificate(raw);
  } catch {
    return null;
  }
}

export type PinCheck = { ok: true } | { ok: false; reason: PinRefusal; message: string };

/**
 * The check every request to a pinned server makes, on the certificate the server presented
 * (DER bytes), before anything is sent: the exact fingerprint, then the host name, then the dates.
 */
export function matchPinnedCertificate(input: {
  raw: Uint8Array | null | undefined;
  pin: string;
  hostname: string;
  now?: Date;
}): PinCheck {
  const pin = normalizeFingerprint(input.pin);
  const cert = readCertificate(input.raw);
  if (!pin || !cert || fingerprintOf(input.raw!) !== pin) {
    return { ok: false, reason: "changed", message: PIN_MESSAGES.changed };
  }
  if (!certificateNamesHost(cert, input.hostname)) {
    return { ok: false, reason: "wrong_name", message: PIN_MESSAGES.wrongName(bareHost(input.hostname)) };
  }
  const now = (input.now ?? new Date()).getTime();
  const to = new Date(cert.validTo);
  const from = new Date(cert.validFrom);
  if (to.getTime() < now) return { ok: false, reason: "expired", message: PIN_MESSAGES.expired(day(to)) };
  if (from.getTime() > now) return { ok: false, reason: "not_yet_valid", message: PIN_MESSAGES.notYetValid(day(from)) };
  return { ok: true };
}

function commonName(dn: string): string {
  const cn = dn.split(/\r?\n|,\s*(?=[A-Z]+=)/).find((p) => p.startsWith("CN="));
  return cn ? cn.slice(3) : dn.replace(/\r?\n/g, ", ");
}

/** What the admin sees before confirming (never the certificate itself). */
export interface ServerCertificateFacts {
  subject: string;
  issuer: string;
  /** ISO date-times. */
  validFrom: string;
  validTo: string;
  /** SHA-256, colon-separated upper-case hex. */
  fingerprint256: string;
  selfSigned: boolean;
  /** Made out to the connection's host name. */
  namesHost: boolean;
  /** Firstline would trust it without help (a public or already trusted authority, right name). */
  publiclyTrusted: boolean;
  /** Why it can't be trusted as it is (wrong name, expired, not valid yet), or null. */
  problem: string | null;
}

/** Facts and problems for a certificate presented by `hostname` (pure; `publiclyTrusted` given). */
export function describeCertificate(
  raw: Uint8Array,
  hostname: string,
  opts: { publiclyTrusted: boolean; now?: Date },
): ServerCertificateFacts | null {
  const cert = readCertificate(raw);
  if (!cert) return null;
  const fingerprint256 = fingerprintOf(raw);
  const check = matchPinnedCertificate({ raw, pin: fingerprint256, hostname, now: opts.now });
  const namesHost = certificateNamesHost(cert, hostname);
  return {
    subject: commonName(cert.subject),
    issuer: commonName(cert.issuer),
    validFrom: new Date(cert.validFrom).toISOString(),
    validTo: new Date(cert.validTo).toISOString(),
    fingerprint256,
    selfSigned: cert.subject === cert.issuer && cert.checkIssued(cert),
    namesHost,
    publiclyTrusted: opts.publiclyTrusted && namesHost,
    problem: check.ok ? null : check.message,
  };
}

// ── Network ──

export interface TlsPeerOptions {
  /** As in the URL (IPv6 in brackets is fine). */
  hostname: string;
  port: number;
  allowPrivate?: boolean;
  nodeEnv?: string;
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
  /** For the whole handshake, all addresses together. Default 15 s. */
  timeoutMs?: number;
}

const NEXT_ADDRESS = new Set(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "EADDRNOTAVAIL", "EAFNOSUPPORT"]);

function defaultResolve(hostname: string): Promise<ResolvedAddress[]> {
  return dns.promises.lookup(hostname, { all: true, verbatim: true });
}

/**
 * A TLS connection to the server, made by Firstline itself so it can look at the certificate
 * before any request is written: the name is resolved, every address must pass the URL rules
 * (addressAllowed), and the addresses are tried in order. The certificate authority check is
 * left to the caller (the socket comes back with `authorized` set either way), so the caller
 * must check the certificate before using the socket, or close it.
 */
export async function openTlsSocket(opts: TlsPeerOptions): Promise<TLSSocket> {
  const host = bareHost(opts.hostname);
  const rules = { allowPrivate: !!opts.allowPrivate, nodeEnv: opts.nodeEnv ?? process.env.NODE_ENV };
  const family = isIP(host);
  const addrs = family ? [{ address: host, family }] : await (opts.resolve ?? defaultResolve)(host);
  if (!addrs.length) throw Object.assign(new Error("no address"), { code: "ENOTFOUND" });
  if (addrs.some((a) => !addressAllowed(a.address, host, rules))) {
    throw new RemoteError("connection", "The server's name points to an address that can't be used.");
  }
  const deadline = Date.now() + (opts.timeoutMs ?? 15_000);
  let lastError: unknown = null;
  for (const a of addrs) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    try {
      return await new Promise<TLSSocket>((resolve, reject) => {
        const socket = tls.connect({
          host: a.address,
          port: opts.port,
          // SNI takes names only, never an address.
          ...(family ? {} : { servername: host }),
          rejectUnauthorized: false,
        });
        const timer = setTimeout(() => {
          socket.destroy();
          reject(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }));
        }, left);
        socket.once("secureConnect", () => {
          clearTimeout(timer);
          socket.removeAllListeners("error");
          resolve(socket);
        });
        socket.once("error", (e) => {
          clearTimeout(timer);
          socket.destroy();
          reject(e);
        });
      });
    } catch (e) {
      lastError = e;
      if (!NEXT_ADDRESS.has(String((e as { code?: unknown })?.code ?? ""))) throw e;
    }
  }
  throw lastError ?? Object.assign(new Error("timeout"), { code: "ETIMEDOUT" });
}

/** The DER bytes of the certificate the server presented, or null. */
export function peerCertificateRaw(socket: TLSSocket): Uint8Array | null {
  const cert = socket.getPeerCertificate();
  return cert && cert.raw && cert.raw.length ? cert.raw : null;
}

/**
 * "Check certificate": connects to the OpenEMR address (the same URL rules as the connection,
 * https only), reads the certificate it presents and closes the connection without sending a
 * request. Throws RemoteError (content-free) when the server can't be reached.
 */
export async function checkServerCertificate(input: {
  baseUrl: string;
  allowPrivate?: boolean;
  nodeEnv?: string;
  resolve?: (hostname: string) => Promise<ResolvedAddress[]>;
  timeoutMs?: number;
  now?: Date;
}): Promise<ServerCertificateFacts> {
  const nodeEnv = input.nodeEnv ?? process.env.NODE_ENV;
  const checked = checkServerUrl(input.baseUrl, { allowPrivate: !!input.allowPrivate, nodeEnv });
  if (!checked.ok) throw new RemoteError("connection", checked.message);
  const url = checked.url;
  if (url.protocol !== "https:") throw new RemoteError("connection", PIN_MESSAGES.httpsOnly);
  let socket: TLSSocket;
  try {
    socket = await openTlsSocket({
      hostname: url.hostname,
      port: Number(url.port) || 443,
      allowPrivate: input.allowPrivate,
      nodeEnv,
      resolve: input.resolve,
      timeoutMs: input.timeoutMs,
    });
  } catch (e) {
    if (e instanceof RemoteError) throw e;
    const code = String((e as { code?: unknown })?.code ?? "");
    throw new RemoteError("transient", `certificate check: no answer from the server${code ? ` (${code})` : ""}`);
  }
  try {
    const raw = peerCertificateRaw(socket);
    const facts = raw ? describeCertificate(raw, url.hostname, { publiclyTrusted: socket.authorized, now: input.now }) : null;
    if (!facts) throw new RemoteError("connection", "The server didn't present a certificate Firstline can read.");
    return facts;
  } finally {
    socket.destroy();
  }
}
