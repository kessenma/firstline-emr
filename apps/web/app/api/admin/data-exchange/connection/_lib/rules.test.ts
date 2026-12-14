// Pure parts of the OpenEMR connection routes: addresses, the sign-in cookie, the view the
// screen gets (never a secret), the document category and the words for failed checks.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FhirConnection } from "@/db/schema/dataExchange";
import { RemoteError } from "@/lib/fhir/remote/types";
import { OPENEMR_CLIENTS_PATH } from "@/lib/fhir/remote/connection";
import { PinnedCertificateError, PIN_LABEL, PIN_MESSAGES } from "@/lib/fhir/remote/pinnedCert";
import { encryptSecret, keyForTesting } from "@/lib/fhir/secrets";
import {
  CALLBACK_PATH,
  CLIENTS_PATH,
  OWN_CA_LABEL,
  certificateMessage,
  checkTrustChoice,
  parsePinChoice,
  OPENEMR_SETTINGS,
  SIGN_IN_COOKIE_MAX_AGE_S,
  callbackUrl,
  checkDocumentCategory,
  explainFailure,
  failedTest,
  normalizeOpenEmrAddress,
  openSignIn,
  publicBaseUrl,
  sealSignIn,
  sectionUrl,
  sendOkMessage,
  signInCookieOptions,
  statusForRemote,
  toConnectionView,
  withClientsPath,
} from "./rules";

const KEY = keyForTesting("test-only-key-0123456789-abcdefghijklmnop");
const OTHER_KEY = keyForTesting("another-test-key-0123456789-abcdefghijkl");

describe("addresses", () => {
  test("normalizeOpenEmrAddress adds https and the FHIR path", () => {
    expect(normalizeOpenEmrAddress("emr.example.org")).toBe("https://emr.example.org/apis/default/fhir");
    expect(normalizeOpenEmrAddress(" https://emr.example.org/ ")).toBe("https://emr.example.org/apis/default/fhir");
    expect(normalizeOpenEmrAddress("https://emr.example.org/openemr")).toBe("https://emr.example.org/openemr/apis/default/fhir");
    expect(normalizeOpenEmrAddress("https://emr.example.org/apis/clinic2")).toBe("https://emr.example.org/apis/clinic2/fhir");
    expect(normalizeOpenEmrAddress("https://emr.example.org/apis/default/fhir/")).toBe("https://emr.example.org/apis/default/fhir");
    expect(normalizeOpenEmrAddress("https://emr.example.org:9300/apis/default/fhir?x=1#y")).toBe(
      "https://emr.example.org:9300/apis/default/fhir",
    );
    // Not a URL: left alone for the URL rules to refuse.
    expect(normalizeOpenEmrAddress("http://[bad")).toBe("http://[bad");
    expect(normalizeOpenEmrAddress("   ")).toBe("");
  });

  test("publicBaseUrl prefers PUBLIC_URL, then NEXTAUTH_URL, and never guesses", () => {
    expect(publicBaseUrl({ PUBLIC_URL: "https://fl.example.org/", NEXTAUTH_URL: "https://other.example.org" })).toBe(
      "https://fl.example.org",
    );
    expect(publicBaseUrl({ NEXTAUTH_URL: "https://auth.example.org" })).toBe("https://auth.example.org");
    expect(publicBaseUrl({ PUBLIC_URL: "not a url", NEXTAUTH_URL: "" })).toBeNull();
    expect(publicBaseUrl({})).toBeNull();
  });

  test("callback and section addresses", () => {
    expect(callbackUrl("https://fl.example.org")).toBe(`https://fl.example.org${CALLBACK_PATH}`);
    expect(sectionUrl("https://fl.example.org", { signedIn: true })).toBe(
      "https://fl.example.org/admin?section=data-exchange&signedIn=1",
    );
    expect(sectionUrl("https://fl.example.org", { signInError: "state" })).toBe(
      "https://fl.example.org/admin?section=data-exchange&signInError=state",
    );
  });
});

describe("sign-in cookie", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  const sealed = sealSignIn({ state: "state-abc", verifier: "verifier-xyz", userId: "u1", now }, KEY);

  test("opens for the same admin, state and within ten minutes", () => {
    expect(openSignIn(sealed, { state: "state-abc", userId: "u1", now: new Date(now.getTime() + 60_000) }, KEY)).toBe(
      "verifier-xyz",
    );
  });

  test("refuses another admin, another state, an old cookie, a changed cookie or another key", () => {
    const later = new Date(now.getTime() + 1000);
    expect(openSignIn(sealed, { state: "state-abc", userId: "u2", now: later }, KEY)).toBeNull();
    expect(openSignIn(sealed, { state: "state-abd", userId: "u1", now: later }, KEY)).toBeNull();
    expect(openSignIn(sealed, { state: "state-ab", userId: "u1", now: later }, KEY)).toBeNull();
    expect(openSignIn(sealed, { state: null, userId: "u1", now: later }, KEY)).toBeNull();
    expect(
      openSignIn(sealed, { state: "state-abc", userId: "u1", now: new Date(now.getTime() + (SIGN_IN_COOKIE_MAX_AGE_S + 1) * 1000) }, KEY),
    ).toBeNull();
    expect(openSignIn(sealed, { state: "state-abc", userId: "u1", now: new Date(now.getTime() - 5000) }, KEY)).toBeNull();
    expect(openSignIn(`${sealed.slice(0, -4)}AAAA`, { state: "state-abc", userId: "u1", now: later }, KEY)).toBeNull();
    expect(openSignIn(sealed, { state: "state-abc", userId: "u1", now: later }, OTHER_KEY)).toBeNull();
    expect(openSignIn(undefined, { state: "state-abc", userId: "u1", now: later }, KEY)).toBeNull();
  });

  test("the browser can't read it: encrypted, httpOnly, Lax, scoped to the callback, Secure in production", () => {
    expect(sealed).not.toContain("verifier-xyz");
    expect(signInCookieOptions(true)).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: CALLBACK_PATH,
      maxAge: SIGN_IN_COOKIE_MAX_AGE_S,
    });
    expect(signInCookieOptions(false).secure).toBe(false);
  });
});

function row(over: Partial<FhirConnection> = {}): FhirConnection {
  const enc = (s: string) => encryptSecret(s, KEY);
  return {
    id: "00000000-0000-4000-8000-000000000001",
    singleton: true,
    baseUrl: "https://emr.example.org/apis/default/fhir",
    privateNetwork: false,
    caCertificate: null,
    pinnedCertificateSha256: null,
    pinnedCertificateExpiresAt: null,
    serverSoftware: "OpenEMR",
    serverVersion: "8.6.0",
    fhirVersion: "4.0.1",
    capabilities: { Patient: ["read", "create", "update"] },
    pullClientId: "pull-client",
    pullKeyId: "kid-1",
    pullPrivateKeyEnc: enc(JSON.stringify({ d: "PRIVATE-PART", kty: "RSA" })),
    pullPublicJwk: { kty: "RSA", n: "public-n", e: "AQAB", kid: "kid-1" },
    sendClientId: "send-client",
    sendClientSecretEnc: enc("CLIENT-SECRET-VALUE"),
    refreshTokenEnc: enc("REFRESH-TOKEN-VALUE"),
    refreshTokenExpiresAt: null,
    grantedScopes: "openid offline_access",
    sendSignedInAs: "Made-up Admin",
    documentCategory: "medical_record",
    lastPullAt: null,
    lastSendAt: new Date("2026-12-12T08:00:00Z"),
    lastOkAt: new Date("2026-12-12T08:00:00Z"),
    lastError: null,
    createdById: null,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...over,
  };
}

describe("certificate refusals in plain words (Q54)", () => {
  test("untrusted: names the switch; wrong name, expired: what to fix instead", () => {
    const untrusted = explainFailure(new RemoteError("connection", "GET metadata: the server's certificate wasn't accepted (DEPTH_ZERO_SELF_SIGNED_CERT)"), "connect");
    expect(untrusted.message).toContain(`turn on "${OWN_CA_LABEL}"`);
    expect(untrusted.message).toContain("(DEPTH_ZERO_SELF_SIGNED_CERT)");
    expect(untrusted.fix).toBeUndefined();
    expect(certificateMessage("x: the server's certificate wasn't accepted (ERR_TLS_CERT_ALTNAME_INVALID)")).toContain("different name");
    expect(certificateMessage("x: the server's certificate wasn't accepted (CERT_HAS_EXPIRED)")).toContain("expired");
    expect(certificateMessage("x: the server's certificate wasn't accepted (UNABLE_TO_VERIFY_LEAF_SIGNATURE)")).toContain(OWN_CA_LABEL);
  });

  test("a certificate the server made for itself: the reason names the trust option too (Q35)", () => {
    const untrusted = explainFailure(new RemoteError("connection", "GET metadata: the server's certificate wasn't accepted (DEPTH_ZERO_SELF_SIGNED_CERT)"), "connect");
    expect(untrusted.message).toContain(`turn on "${PIN_LABEL}" instead`);
    expect(untrusted.message).toContain("doesn't trust OpenEMR's certificate");
  });
});

describe("trusted server certificate (Q35)", () => {
  const FP = "E8:84:E3:57:CB:4A:0B:A6:79:D4:28:94:07:9F:D2:DA:E6:1F:10:BC:16:CC:A0:F7:25:B9:DC:16:5F:E5:1C:12";

  test("parsePinChoice: absent, removed, a fingerprint (normalised), or refused", () => {
    expect(parsePinChoice(undefined)).toEqual({ ok: true, value: undefined });
    expect(parsePinChoice(null)).toEqual({ ok: true, value: null });
    expect(parsePinChoice({ fingerprint256: FP.toLowerCase().replace(/:/g, "") })).toEqual({ ok: true, value: FP });
    for (const bad of [FP, {}, { fingerprint256: "AB:CD" }, { fingerprint256: 7 }, "yes", true]) {
      expect(parsePinChoice(bad)).toEqual({ ok: false, error: PIN_MESSAGES.badFingerprint });
    }
  });

  test("own certificate authority and a trusted server certificate exclude each other", () => {
    expect(checkTrustChoice({ caCertificate: "-----BEGIN CERTIFICATE-----", pinnedSha256: FP })).toBe(PIN_MESSAGES.bothChoices);
    expect(checkTrustChoice({ caCertificate: null, pinnedSha256: FP })).toBeNull();
    expect(checkTrustChoice({ caCertificate: "-----BEGIN CERTIFICATE-----", pinnedSha256: null })).toBeNull();
    expect(checkTrustChoice({ caCertificate: undefined, pinnedSha256: undefined })).toBeNull();
  });

  test("the view shows the fingerprint and expiry only; a refusal's reason reaches the admin as is", () => {
    const counts = { patients: 0, listItems: 0, notes: 0, orders: 0 };
    expect(toConnectionView(row(), { counts, tokenHint: null }).pinnedCertificate).toBeNull();
    const view = toConnectionView(row({ pinnedCertificateSha256: FP, pinnedCertificateExpiresAt: new Date("2027-12-01T00:00:00Z") }), {
      counts,
      tokenHint: null,
    });
    expect(view.pinnedCertificate).toEqual({ fingerprint256: FP, expiresAt: "2027-12-01T00:00:00.000Z" });
    expect(explainFailure(new PinnedCertificateError("changed", PIN_MESSAGES.changed), "connect")).toEqual({ message: PIN_MESSAGES.changed });
    expect(failedTest(new PinnedCertificateError("changed", PIN_MESSAGES.changed), "pull")).toEqual({ ok: false, message: PIN_MESSAGES.changed });
  });
});

describe("toConnectionView", () => {
  const counts = { patients: 2, listItems: 4, notes: 1, orders: 0 };

  test("the organization's own certificate authority shows as facts, never as the PEM (Q54)", () => {
    expect(toConnectionView(row(), { counts, tokenHint: null }).caCertificates).toBeNull();
    const pem = readFileSync(join(import.meta.dir, "../../../../../../lib/fhir/remote/__fixtures__/ca/ca.crt"), "utf8");
    const view = toConnectionView(row({ caCertificate: pem }), { counts, tokenHint: null });
    expect(view.caCertificates).toEqual([
      expect.objectContaining({ subject: "Example Org Test Root CA", validTo: "2036-12-01T00:00:00.000Z", selfSigned: true }),
    ]);
    expect(JSON.stringify(view)).not.toContain("BEGIN CERTIFICATE");
  });

  test("shows ids, the public key and a hint, never a secret or anything encrypted", () => {
    const view = toConnectionView(row(), { counts, tokenHint: "RE••••UE" });
    const text = JSON.stringify(view);
    for (const secret of ["PRIVATE-PART", "CLIENT-SECRET-VALUE", "REFRESH-TOKEN-VALUE", "v1:", "refreshTokenEnc", "Enc\""]) {
      expect(text).not.toContain(secret);
    }
    expect(view.pull.publicJwk).toEqual({ kty: "RSA", n: "public-n", e: "AQAB", kid: "kid-1" });
    expect(view.pull.setupPath).toBe(CLIENTS_PATH);
    expect(view.send).toEqual({
      clientId: "send-client",
      signedIn: true,
      signedInAs: "Made-up Admin",
      refreshTokenExpiresAt: null,
      tokenHint: "RE••••UE",
      lastSendAt: "2026-12-12T08:00:00.000Z",
      // Signed in before Firstline asked for OpenEMR's prescription permission (Q109).
      prescriptions: false,
    });
    expect(view.counts).toEqual(counts);
  });

  test("prescriptions: true once the sign-in carries OpenEMR's prescription permission (Q109)", () => {
    const granted = "openid offline_access user/Patient.cud user/prescription.crds";
    expect(toConnectionView(row({ grantedScopes: granted }), { counts, tokenHint: null }).send.prescriptions).toBe(true);
    // Signed out: nothing to send with, whatever was granted before.
    expect(toConnectionView(row({ grantedScopes: granted, refreshTokenEnc: null }), { counts, tokenHint: null }).send.prescriptions).toBe(false);
  });

  test("signed out: no hint even if one is passed", () => {
    const view = toConnectionView(row({ refreshTokenEnc: null, sendSignedInAs: null }), { counts, tokenHint: "xx••••yy" });
    expect(view.send.signedIn).toBe(false);
    expect(view.send.tokenHint).toBeNull();
  });
});

describe("document category", () => {
  test("normalised the way OpenEMR's path takes it (V13)", () => {
    expect(checkDocumentCategory("medical_record")).toEqual({ ok: true, value: "medical_record" });
    expect(checkDocumentCategory("  Medical Record ")).toEqual({ ok: true, value: "medical_record" });
    expect(checkDocumentCategory("Lab-Report.v2")).toEqual({ ok: true, value: "lab-report.v2" });
  });

  test("refuses empty, too long, and path characters", () => {
    expect(checkDocumentCategory("").ok).toBe(false);
    expect(checkDocumentCategory(42).ok).toBe(false);
    expect(checkDocumentCategory("x".repeat(101)).ok).toBe(false);
    expect(checkDocumentCategory("../etc").ok).toBe(false);
    expect(checkDocumentCategory("a/b").ok).toBe(false);
  });
});

describe("failed checks name the OpenEMR setting", () => {
  test("pull refused: enable the pull client, or system scopes for a scope error", () => {
    const refused = new RemoteError("auth", "OpenEMR refused Firstline's pull key (401 invalid_client)", { status: 401 });
    expect(failedTest(refused, "pull")).toEqual({
      ok: false,
      message: "OpenEMR refused Firstline's pull key.",
      fix: OPENEMR_SETTINGS.pullClient,
    });
    const scope = new RemoteError("auth", "pull token (400 invalid_scope)", { status: 400 });
    expect(failedTest(scope, "pull").fix).toBe(OPENEMR_SETTINGS.systemScopes);
  });

  test("send: not signed in vs refused sign-in", () => {
    expect(failedTest(new RemoteError("auth", "Not signed in to OpenEMR for sending: sign in first"), "send")).toEqual({
      ok: false,
      message: "Sign in to OpenEMR first.",
    });
    expect(failedTest(new RemoteError("auth", "send token refresh (400 invalid_grant)"), "send").fix).toBe(
      OPENEMR_SETTINGS.sendClient,
    );
  });

  test("connect: not a FHIR server or no SMART registration → the FHIR API setting", () => {
    expect(explainFailure(new RemoteError("connection", "server metadata: the answer isn't JSON; is this a FHIR server address?"), "connect").fix).toBe(
      OPENEMR_SETTINGS.fhirApi,
    );
    const noSmart = new RemoteError(
      "version",
      "The server doesn't offer SMART sign-in and client registration. In OpenEMR, turn on Administration → Config → Connectors → \"Enable OpenEMR Standard FHIR REST API\".",
    );
    const r = explainFailure(noSmart, "connect");
    expect(r.message).toBe("The server doesn't offer SMART sign-in and client registration.");
    expect(r.fix).toBe(OPENEMR_SETTINGS.fhirApi);
    expect(explainFailure(new RemoteError("connection", "x: the server pointed to another address; only https://a is used"), "connect").fix).toBe(
      OPENEMR_SETTINGS.siteAddress,
    );
    expect(explainFailure(new RemoteError("not_found", "server metadata: not found (404)", { status: 404 }), "connect")).toEqual({
      message: "This address didn't answer like an OpenEMR FHIR server.",
      fix: OPENEMR_SETTINGS.fhirApi,
    });
  });

  test("busy servers and unknown errors stay content-free", () => {
    expect(explainFailure(new RemoteError("transient", "503 from server"), "pull").message).toContain("Try again");
    expect(explainFailure(new Error("Patient Jane Doe broke it"), "send").message).not.toContain("Jane");
  });

  test("HTTP status: version problems are the admin's to fix (400), the rest are the other server (502)", () => {
    expect(statusForRemote(new RemoteError("version", "x"))).toBe(400);
    expect(statusForRemote(new RemoteError("connection", "x"))).toBe(502);
    expect(statusForRemote(new RemoteError("validation", "x"))).toBe(502);
  });

  test("OpenEMR 8.6.0 menu names: Admin, not Administration", () => {
    expect(CLIENTS_PATH).toBe("Admin → System → API Clients");
    expect(withClientsPath(`Enable both Firstline clients in OpenEMR: ${OPENEMR_CLIENTS_PATH}.`)).toBe(
      "Enable both Firstline clients in OpenEMR: Admin → System → API Clients.",
    );
    expect(withClientsPath("turn on Administration → Config → Connectors")).toBe("turn on Admin → Config → Connectors");
    for (const fix of Object.values(OPENEMR_SETTINGS)) expect(fix.startsWith("Admin → ")).toBe(true);
  });

  test("send ok message", () => {
    expect(sendOkMessage({ signedInAs: "Made-up Admin", version: "8.6.0" })).toBe(
      "Sending works: signed in as Made-up Admin. OpenEMR 8.6.0.",
    );
    expect(sendOkMessage({ signedInAs: null, version: null })).toBe("Sending works: signed in.");
  });
});
