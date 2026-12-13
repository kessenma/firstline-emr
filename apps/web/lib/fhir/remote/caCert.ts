// lib/fhir/remote/caCert.ts
// The organization's own certificate authority for the OpenEMR connection (Kyle, Q54). An admin
// may paste a CA certificate (PEM) when the OpenEMR server's certificate comes from the
// organization's own CA. Firstline then trusts that CA *in addition to* the usual public roots,
// and only for requests to that connection's address (http.ts); verification is never turned off
// and nothing changes for any other request this server makes.
//
// What is accepted: 1 to MAX_CA_CERTIFICATES certificates in PEM, each a CA (basic constraints
// CA:TRUE) and not expired; nothing else in the text (a private key is refused outright). A
// self-signed server certificate that says CA:TRUE about itself is accepted too, and then works
// as its own CA: that trusts exactly that server certificate, which is what the admin asked for.
// Pure: node:crypto only; no network, no database.

import { X509Certificate } from "node:crypto";

/** Longest pasted text accepted (a certificate is about 2 KB; a chain of a few fits easily). */
export const MAX_CA_PEM_CHARS = 20_000;
export const MAX_CA_CERTIFICATES = 5;

const BLOCK = /-----BEGIN ([A-Z0-9 ]+)-----\r?\n([\s\S]*?)\r?\n?-----END \1-----/g;

export const CA_CERT_ERRORS = {
  empty: "Paste the certificate authority's certificate (the text from -----BEGIN CERTIFICATE----- to -----END CERTIFICATE-----).",
  tooLong: `That is too long for a certificate. Paste at most ${MAX_CA_CERTIFICATES} certificates.`,
  privateKey: "That is a private key. Never paste a private key here: paste the certificate authority's certificate.",
  notPem: "That isn't a certificate in PEM form. It starts with -----BEGIN CERTIFICATE-----.",
  otherBlock: (label: string) => `Only certificates can go here, not \"${label.toLowerCase()}\".`,
  tooMany: `At most ${MAX_CA_CERTIFICATES} certificates.`,
  unreadable: (n: number) => `Certificate ${n} can't be read. Copy it again, including the BEGIN and END lines.`,
  notCa: (n: number) =>
    `Certificate ${n} isn't a certificate authority (it doesn't say CA:TRUE). Paste your organization's CA certificate, not the server's own certificate.`,
  expired: (n: number, when: string) => `Certificate ${n} expired on ${when}.`,
  notYetValid: (n: number, when: string) => `Certificate ${n} is only valid from ${when}.`,
} as const;

export interface CaCertificateInfo {
  /** The subject's common name (or the whole subject when it has none). */
  subject: string;
  issuer: string;
  /** ISO date-time. */
  validTo: string;
  /** SHA-256 fingerprint, colon-separated hex. */
  fingerprint256: string;
  selfSigned: boolean;
}

export type CaCertificateCheck =
  | { ok: true; pem: string; certificates: CaCertificateInfo[] }
  | { ok: false; error: string };

function commonName(dn: string): string {
  const cn = dn.split(/\r?\n|,\s*(?=[A-Z]+=)/).find((p) => p.startsWith("CN="));
  return cn ? cn.slice(3) : dn.replace(/\r?\n/g, ", ");
}

function info(cert: X509Certificate): CaCertificateInfo {
  return {
    subject: commonName(cert.subject),
    issuer: commonName(cert.issuer),
    validTo: new Date(cert.validTo).toISOString(),
    fingerprint256: cert.fingerprint256,
    selfSigned: cert.subject === cert.issuer && cert.checkIssued(cert),
  };
}

/**
 * Checks pasted text and returns it normalised (each certificate re-encoded, one after another),
 * or a plain reason the admin can act on. Never echoes the pasted text.
 */
export function checkCaCertificate(input: unknown, now: Date = new Date()): CaCertificateCheck {
  if (typeof input !== "string" || !input.trim()) return { ok: false, error: CA_CERT_ERRORS.empty };
  if (input.length > MAX_CA_PEM_CHARS) return { ok: false, error: CA_CERT_ERRORS.tooLong };
  if (/PRIVATE KEY-----/.test(input)) return { ok: false, error: CA_CERT_ERRORS.privateKey };
  const blocks = [...input.matchAll(BLOCK)];
  if (!blocks.length) return { ok: false, error: CA_CERT_ERRORS.notPem };
  // Nothing but whitespace between and around the blocks.
  if (input.replace(BLOCK, "").trim()) return { ok: false, error: CA_CERT_ERRORS.notPem };
  const other = blocks.find((b) => b[1] !== "CERTIFICATE");
  if (other) return { ok: false, error: CA_CERT_ERRORS.otherBlock(other[1]) };
  if (blocks.length > MAX_CA_CERTIFICATES) return { ok: false, error: CA_CERT_ERRORS.tooMany };

  const pems: string[] = [];
  const certificates: CaCertificateInfo[] = [];
  for (const [i, b] of blocks.entries()) {
    const n = i + 1;
    let cert: X509Certificate;
    try {
      cert = new X509Certificate(`-----BEGIN CERTIFICATE-----\n${b[2].replace(/\s+/g, "\n")}\n-----END CERTIFICATE-----\n`);
    } catch {
      return { ok: false, error: CA_CERT_ERRORS.unreadable(n) };
    }
    if (!cert.ca) return { ok: false, error: CA_CERT_ERRORS.notCa(n) };
    const from = new Date(cert.validFrom);
    const to = new Date(cert.validTo);
    if (to.getTime() < now.getTime()) return { ok: false, error: CA_CERT_ERRORS.expired(n, to.toISOString().slice(0, 10)) };
    if (from.getTime() > now.getTime()) return { ok: false, error: CA_CERT_ERRORS.notYetValid(n, from.toISOString().slice(0, 10)) };
    pems.push(cert.toString().trim());
    certificates.push(info(cert));
  }
  return { ok: true, pem: `${pems.join("\n")}\n`, certificates };
}

/** Display facts for a stored value (already checked when saved); null when unreadable. */
export function caCertificateInfo(pem: string | null | undefined): CaCertificateInfo[] | null {
  if (!pem) return null;
  const out: CaCertificateInfo[] = [];
  for (const b of pem.matchAll(BLOCK)) {
    try {
      out.push(info(new X509Certificate(b[0])));
    } catch {
      return null;
    }
  }
  return out.length ? out : null;
}

/** The stored PEM text split into one string per certificate, for TLS `ca`. */
export function caCertificateList(pem: string | null | undefined): string[] {
  if (!pem) return [];
  return [...pem.matchAll(BLOCK)].map((b) => `${b[0]}\n`);
}
