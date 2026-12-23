// Docs: https://docs.firstline.care/openemr/it-admin-guide/
// app/api/admin/data-exchange/connection/_lib/rules.ts
// Pure pieces of the OpenEMR connection routes (shapes in lib/fhir/remote/api.ts): the address an
// admin types, the callback address, the short-lived sign-in cookie, the view the screen gets
// (never a secret), and plain words for failed checks naming the OpenEMR setting to turn on.
// No database here, so it can be unit tested.

import crypto from "crypto";
import type { FhirConnection } from "@/db/schema/dataExchange";
import type { ConnectionView, TestResponse } from "@/lib/fhir/remote/api";
import { caCertificateInfo } from "@/lib/fhir/remote/caCert";
import { OWN_CA_LABEL } from "@/lib/fhir/remote/ownCaLabel";
import { OPENEMR_CLIENTS_PATH } from "@/lib/fhir/remote/connection";
import { normalizeFingerprint } from "@/lib/fhir/remote/pinnedCert";
import { PIN_LABEL, PIN_MESSAGES } from "@/lib/fhir/remote/pinnedCertWords";
import { grantsPrescriptionApi, RemoteError } from "@/lib/fhir/remote/types";
import { decryptSecret, encryptSecret } from "@/lib/fhir/secrets";

// ── OpenEMR settings named on screen ──

/**
 * OpenEMR's menu path for enabling the registered clients. 8.6.0's top menu says "Admin", not
 * "Administration" (checked in its UI), so this is used instead of OPENEMR_CLIENTS_PATH until
 * that constant is corrected; `withClientsPath` rewrites notes that quote the old one.
 */
export const CLIENTS_PATH = "Admin → System → API Clients";

export function withClientsPath(text: string): string {
  return text.split(OPENEMR_CLIENTS_PATH).join(CLIENTS_PATH).replace(/Administration → Config/g, "Admin → Config");
}

const CONNECTORS = "Admin → Config → Connectors";

export const OPENEMR_SETTINGS = {
  fhirApi: `${CONNECTORS} → "Enable OpenEMR Standard FHIR REST API"`,
  systemScopes: `${CONNECTORS} → "Enable OpenEMR FHIR System Scopes"`,
  restApi: `${CONNECTORS} → "Enable OpenEMR Standard REST API"`,
  siteAddress: `${CONNECTORS} → "Site Address Override"`,
  pullClient: `${CLIENTS_PATH} → Edit "Firstline (pull)" → Enable Client`,
  sendClient: `${CLIENTS_PATH} → Edit "Firstline (send)" → Enable Client`,
} as const;

// ── Paths ──

export const CONNECTION_PATH = "/api/admin/data-exchange/connection";
export const CALLBACK_PATH = `${CONNECTION_PATH}/callback`;
/** Where the callback sends the admin back to (the admin dashboard opens the section). */
export const SECTION_PATH = "/admin";
export const SECTION_ID = "data-exchange";

/**
 * This server's public address: PUBLIC_URL, else NEXTAUTH_URL. The callback built from it is
 * registered with OpenEMR at connect, so it can't change later without connecting again.
 */
export function publicBaseUrl(env: { PUBLIC_URL?: string; NEXTAUTH_URL?: string }): string | null {
  for (const raw of [env.PUBLIC_URL, env.NEXTAUTH_URL]) {
    const v = raw?.trim();
    if (v && /^https?:\/\/[^\s/]+/i.test(v)) return v.replace(/\/+$/, "");
  }
  return null;
}

export function callbackUrl(base: string): string {
  return `${base}${CALLBACK_PATH}`;
}

/** Back to the section, with ?signedIn=1 or ?signInError=<code>. */
export function sectionUrl(base: string, result: { signedIn: true } | { signInError: SignInErrorCode }): string {
  const q = new URLSearchParams({ section: SECTION_ID });
  if ("signedIn" in result) q.set("signedIn", "1");
  else q.set("signInError", result.signInError);
  return `${base}${SECTION_PATH}?${q.toString()}`;
}

/**
 * The address an admin types → the FHIR base URL. "emr.example.org" and
 * "https://emr.example.org/" both become "https://emr.example.org/apis/default/fhir"; an address
 * that already ends in /fhir is kept. The URL rules run on the result (http only for localhost).
 */
export function normalizeOpenEmrAddress(input: string): string {
  let v = input.trim();
  if (!v) return v;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = `https://${v}`;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return input.trim();
  }
  url.hash = "";
  url.search = "";
  let path = url.pathname.replace(/\/+$/, "");
  if (!/\/fhir$/i.test(path)) {
    path = /\/apis\/[^/]+$/i.test(path) ? `${path}/fhir` : `${path}/apis/default/fhir`;
  }
  url.pathname = path;
  return url.toString().replace(/\/+$/, "");
}

// ── Sign-in cookie (PKCE state and verifier between sign-in and callback) ──

export const SIGN_IN_COOKIE = "fl_openemr_signin";
export const SIGN_IN_COOKIE_MAX_AGE_S = 600;

export type SignInErrorCode = "state" | "denied" | "exchange" | "not_connected" | "not_set_up" | "server";

interface SignInState {
  state: string;
  verifier: string;
  userId: string;
  at: number;
}

export function signInCookieOptions(production: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: production,
    path: CALLBACK_PATH,
    maxAge: SIGN_IN_COOKIE_MAX_AGE_S,
  };
}

/** Encrypted with the connection key, so the browser can neither read nor change it. */
export function sealSignIn(value: { state: string; verifier: string; userId: string; now: Date }, key?: Buffer): string {
  const body: SignInState = { state: value.state, verifier: value.verifier, userId: value.userId, at: value.now.getTime() };
  return encryptSecret(JSON.stringify(body), key);
}

/** The verifier when the cookie matches this admin, this state and is fresh; otherwise null. */
export function openSignIn(
  sealed: string | undefined,
  expect: { state: string | null; userId: string; now: Date },
  key?: Buffer,
): string | null {
  if (!sealed || !expect.state) return null;
  let parsed: SignInState;
  try {
    parsed = JSON.parse(decryptSecret(sealed, key)) as SignInState;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed.state !== "string" || typeof parsed.verifier !== "string") return null;
  if (parsed.userId !== expect.userId) return null;
  const age = expect.now.getTime() - Number(parsed.at);
  if (!Number.isFinite(age) || age < 0 || age > SIGN_IN_COOKIE_MAX_AGE_S * 1000) return null;
  const a = Buffer.from(parsed.state);
  const b = Buffer.from(expect.state);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return parsed.verifier;
}

// ── View ──

export interface ConnectionCounts {
  patients: number;
  listItems: number;
  notes: number;
  orders: number;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** The row as the screen sees it: public key, ids and hints only. */
export function toConnectionView(
  row: FhirConnection,
  extra: { counts: ConnectionCounts; tokenHint: string | null },
): ConnectionView {
  return {
    baseUrl: row.baseUrl,
    privateNetwork: row.privateNetwork,
    caCertificates: caCertificateInfo(row.caCertificate),
    pinnedCertificate: row.pinnedCertificateSha256
      ? { fingerprint256: row.pinnedCertificateSha256, expiresAt: iso(row.pinnedCertificateExpiresAt) }
      : null,
    serverSoftware: row.serverSoftware,
    serverVersion: row.serverVersion,
    fhirVersion: row.fhirVersion,
    capabilities: row.capabilities ?? {},
    pull: {
      clientId: row.pullClientId,
      publicJwk: row.pullPublicJwk ?? null,
      setupPath: CLIENTS_PATH,
      lastPullAt: iso(row.lastPullAt),
    },
    send: {
      clientId: row.sendClientId,
      signedIn: !!row.refreshTokenEnc,
      signedInAs: row.sendSignedInAs,
      refreshTokenExpiresAt: iso(row.refreshTokenExpiresAt),
      tokenHint: row.refreshTokenEnc ? extra.tokenHint : null,
      lastSendAt: iso(row.lastSendAt),
      prescriptions: !!row.refreshTokenEnc && grantsPrescriptionApi(row.grantedScopes),
    },
    documentCategory: row.documentCategory,
    lastOkAt: iso(row.lastOkAt),
    lastError: row.lastError,
    counts: extra.counts,
    createdAt: row.createdAt.toISOString(),
  };
}

// ── Document category ──

/**
 * The category as OpenEMR's document `path` takes it: lower case, spaces as underscores (V13:
 * "Medical Record" answers true but files nothing; "medical_record" works). The same rule P3-G's
 * notes sender applies, so what is saved is what is used.
 */
export function checkDocumentCategory(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string" || !value.trim()) return { ok: false, error: "Enter the document category" };
  const v = value.trim().toLowerCase().replace(/\s+/g, "_");
  if (v.length > 100) return { ok: false, error: "The category name is too long" };
  if (!/^[\p{L}\p{N}_\-.]+$/u.test(v)) return { ok: false, error: "Use letters, numbers, spaces, - or _ only" };
  return { ok: true, value: v };
}

// ── Failed checks in plain words ──

export type CheckStep = "connect" | "pull" | "send";

/** Message and the OpenEMR setting to turn on, for an error from a connection step. */
export { OWN_CA_LABEL };

/** A refused TLS certificate in plain words, with what the admin can do about it (Q54). */
export function certificateMessage(msg: string): string {
  const code = /\(([A-Z0-9_]+)\)\s*$/.exec(msg)?.[1] ?? "";
  if (/ALTNAME|HOSTNAME/.test(code)) {
    return `OpenEMR's certificate is for a different name than the address entered (${code}). Use the address the certificate was made for.`;
  }
  if (/EXPIRED/.test(code)) return `OpenEMR's certificate has expired (${code}). Renew it on the OpenEMR server.`;
  if (/NOT_YET_VALID/.test(code)) return `OpenEMR's certificate isn't valid yet (${code}). Check the server's clock and certificate.`;
  return (
    `Firstline doesn't trust OpenEMR's certificate${code ? ` (${code})` : ""}. If it comes from your organization's own ` +
    `certificate authority, turn on "${OWN_CA_LABEL}" and paste that authority's certificate. If the server made the ` +
    `certificate for itself, turn on "${PIN_LABEL}" instead.`
  );
}

/**
 * The admin's "trust this certificate" confirmation from a request body: undefined when absent,
 * null to remove it, a normalised fingerprint, or an error (Q35).
 */
export function parsePinChoice(value: unknown): { ok: true; value: string | null | undefined } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, value: undefined };
  if (value === null) return { ok: true, value: null };
  const fp = value && typeof value === "object" ? normalizeFingerprint((value as { fingerprint256?: unknown }).fingerprint256) : null;
  return fp ? { ok: true, value: fp } : { ok: false, error: PIN_MESSAGES.badFingerprint };
}

/** Own certificate authority and a trusted server certificate exclude each other (Q35). */
export function checkTrustChoice(state: { caCertificate: string | null | undefined; pinnedSha256: string | null | undefined }): string | null {
  return state.caCertificate && state.pinnedSha256 ? PIN_MESSAGES.bothChoices : null;
}

export function explainFailure(err: unknown, step: CheckStep): { message: string; fix?: string } {
  if (!(err instanceof RemoteError)) {
    return { message: "Something went wrong while talking to OpenEMR. Try again." };
  }
  const msg = err.message;
  const status = err.details.status;
  switch (err.kind) {
    case "connection":
      if (/certificate wasn't accepted/i.test(msg)) return { message: certificateMessage(msg) };
      if (/isn't JSON|CapabilityStatement|FHIR address/i.test(msg) || status === 404) {
        return { message: "This address didn't answer like an OpenEMR FHIR server.", fix: OPENEMR_SETTINGS.fhirApi };
      }
      if (/another address/i.test(msg)) {
        return {
          message: "OpenEMR pointed to a different address than the one entered.",
          fix: OPENEMR_SETTINGS.siteAddress,
        };
      }
      return { message: msg };
    case "version":
      if (/registration|SMART|authorize|token endpoint/i.test(msg)) {
        return { message: msg.replace(/\s*In OpenEMR, turn on .*$/, ""), fix: OPENEMR_SETTINGS.fhirApi };
      }
      if (/own API/i.test(msg)) return { message: msg, fix: OPENEMR_SETTINGS.restApi };
      return { message: msg };
    case "auth":
      if (step === "pull") {
        if (/invalid_scope|scope/i.test(msg)) {
          return { message: "OpenEMR refused the pull client's access.", fix: OPENEMR_SETTINGS.systemScopes };
        }
        return { message: "OpenEMR refused Firstline's pull key.", fix: OPENEMR_SETTINGS.pullClient };
      }
      if (step === "send") {
        if (/not signed in|sign in first/i.test(msg)) return { message: "Sign in to OpenEMR first." };
        return {
          message: "OpenEMR refused the stored sign-in. Sign in to OpenEMR again.",
          fix: OPENEMR_SETTINGS.sendClient,
        };
      }
      return { message: msg };
    case "transient":
      return { message: "OpenEMR didn't answer in time or is busy. Try again in a minute." };
    case "validation":
      return { message: msg };
    case "not_found":
      return step === "connect"
        ? { message: "This address didn't answer like an OpenEMR FHIR server.", fix: OPENEMR_SETTINGS.fhirApi }
        : { message: msg, fix: OPENEMR_SETTINGS.fhirApi };
    default:
      return { message: msg };
  }
}

export function failedTest(err: unknown, step: "pull" | "send"): TestResponse {
  const { message, fix } = explainFailure(err, step);
  return fix ? { ok: false, message, fix } : { ok: false, message };
}

/**
 * A pull test that worked. OpenEMR's search Bundle `total` counts the page, not the server, so no
 * number is shown.
 */
export function pullOkMessage(): string {
  return "Pulling works: OpenEMR let Firstline read its patient records.";
}

export function sendOkMessage(info: { signedInAs: string | null; version: string | null }): string {
  const who = info.signedInAs ? ` as ${info.signedInAs}` : "";
  const version = info.version ? ` OpenEMR ${info.version}.` : "";
  return `Sending works: signed in${who}.${version}`;
}

/** HTTP status for an error from a connection step (api.ts: 502 when the other server failed). */
export function statusForRemote(err: RemoteError): number {
  return err.kind === "version" ? 400 : 502;
}
