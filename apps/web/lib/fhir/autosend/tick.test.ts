// Pure parts of P6-A: the tick route's key check, what a stopped send means for the connection,
// and the version rule. No database.
import { describe, expect, test } from "bun:test";
import { PinnedCertificateError } from "../remote/pinnedCert";
import { RemoteError } from "../remote/types";
import { SendStopped } from "../send/execute";
import { classifyStop } from "./drain";
import { serviceKeyMatches } from "./serviceKey";
import { versionTooOld } from "./tick";

const KEY = "made-up-service-key-0123456789";

describe("tick route key (constant-time compare)", () => {
  test("only the exact bearer key passes", () => {
    expect(serviceKeyMatches(`Bearer ${KEY}`, KEY)).toBe(true);
    expect(serviceKeyMatches(`Bearer ${KEY}x`, KEY)).toBe(false);
    expect(serviceKeyMatches(KEY, KEY)).toBe(false);
    expect(serviceKeyMatches(null, KEY)).toBe(false);
    expect(serviceKeyMatches("Bearer ", KEY)).toBe(false);
  });
  test("an unset or short server key refuses everything", () => {
    expect(serviceKeyMatches("Bearer ", "")).toBe(false);
    expect(serviceKeyMatches("Bearer short", "short")).toBe(false);
    expect(serviceKeyMatches("Bearer anything", undefined)).toBe(false);
  });
});

describe("a stopped send: back off, pause, or a patient problem", () => {
  test("sign-in refused pauses with sign_in", () => {
    expect(classifyStop(new SendStopped("auth"))).toEqual({ kind: "pause", reason: "sign_in" });
    expect(classifyStop(new RemoteError("auth", "x"))).toEqual({ kind: "pause", reason: "sign_in" });
  });
  test("a refused trusted certificate pauses with certificate", () => {
    expect(classifyStop(new SendStopped("connection", null, "The server's certificate changed"))).toEqual({
      kind: "pause",
      reason: "certificate",
    });
    expect(classifyStop(new PinnedCertificateError("changed", "x"))).toEqual({ kind: "pause", reason: "certificate" });
  });
  test("unreachable (network, 5xx, other connection failures) backs off", () => {
    expect(classifyStop(new SendStopped("connection"))?.kind).toBe("unreachable");
    expect(classifyStop(new RemoteError("transient", "x", { status: 503 }))?.kind).toBe("unreachable");
  });
  test("anything else is the patient's own problem (row retry)", () => {
    expect(classifyStop(new Error("x"))).toBeNull();
    expect(classifyStop(new RemoteError("validation", "x"))).toBeNull();
  });
});

describe("version pause (below 8.5)", () => {
  test("known OpenEMR versions", () => {
    expect(versionTooOld({ serverSoftware: "OpenEMR", serverVersion: "8.4.1" })).toBe(true);
    expect(versionTooOld({ serverSoftware: "OpenEMR", serverVersion: "7.0.3" })).toBe(true);
    expect(versionTooOld({ serverSoftware: "OpenEMR", serverVersion: "8.5.0" })).toBe(false);
    expect(versionTooOld({ serverSoftware: "OpenEMR", serverVersion: "8.6.0" })).toBe(false);
    expect(versionTooOld({ serverSoftware: "OpenEMR", serverVersion: "9.0.0" })).toBe(false);
  });
  test("unknown version or other software: no pause", () => {
    expect(versionTooOld({ serverSoftware: "OpenEMR", serverVersion: null })).toBe(false);
    expect(versionTooOld({ serverSoftware: "Other FHIR", serverVersion: "1.0.0" })).toBe(false);
  });
});
