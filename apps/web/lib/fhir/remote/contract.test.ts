import { describe, expect, test } from "bun:test";
import {
  connectionKeyFormat,
  decryptSecret,
  encryptSecret,
  keyForTesting,
  secretHint,
} from "../secrets";
import { checkServerUrl, classifyHost } from "./urlRules";

describe("connection secrets", () => {
  const hexKey = keyForTesting("a".repeat(64));
  const derivedKey = keyForTesting("this-is-a-random-string-of-thirty-two+");

  test("round trip with a hex key and a derived key", () => {
    for (const key of [hexKey, derivedKey]) {
      const stored = encryptSecret("refresh-token-ünïcode-ключ", key);
      expect(stored.startsWith("v1:")).toBe(true);
      expect(stored).not.toContain("refresh-token");
      expect(decryptSecret(stored, key)).toBe("refresh-token-ünïcode-ключ");
    }
  });
  test("each encryption uses a new IV", () => {
    expect(encryptSecret("x", hexKey)).not.toBe(encryptSecret("x", hexKey));
  });
  test("a wrong key or a changed value fails", () => {
    const stored = encryptSecret("secret", hexKey);
    expect(() => decryptSecret(stored, derivedKey)).toThrow();
    const parts = stored.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join(":"), hexKey)).toThrow();
    expect(() => decryptSecret("garbage", hexKey)).toThrow();
  });
  test("key formats", () => {
    expect(connectionKeyFormat(undefined)).toBe("missing");
    expect(connectionKeyFormat("short")).toBe("too-short");
    expect(connectionKeyFormat("f".repeat(64))).toBe("hex");
    expect(connectionKeyFormat("x".repeat(40))).toBe("derived");
    expect(() => keyForTesting("short")).toThrow(/FHIR_CONNECTION_KEY/);
  });
  test("hints show two characters each end", () => {
    expect(secretHint("abcdefghij")).toBe("ab••••ij");
    expect(secretHint("abc")).toBe("••••");
    expect(secretHint(null)).toBeNull();
  });
});

describe("server address rules", () => {
  const ok = (u: string, o = {}) => checkServerUrl(u, { nodeEnv: "production", ...o });
  test("public https is fine and normalised", () => {
    const r = ok("https://emr.example.org/apis/default/fhir/?x=1#y");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.url.toString()).toBe("https://emr.example.org/apis/default/fhir");
  });
  test("http refused; credentials refused; junk refused", () => {
    expect(ok("http://emr.example.org").ok).toBe(false);
    expect(ok("https://u:p@emr.example.org").ok).toBe(false);
    expect(ok("not a url").ok).toBe(false);
  });
  test("loopback, link-local, metadata and unspecified refused", () => {
    for (const u of [
      "https://localhost/fhir",
      "https://127.0.0.1",
      "https://[::1]",
      "https://169.254.10.1",
      "https://169.254.169.254/latest",
      "https://metadata.google.internal",
      "https://[fe80::1]",
      "https://[fd00:ec2::254]",
      "https://0.0.0.0",
      "https://[::ffff:127.0.0.1]",
      "https://[::ffff:a9fe:a9fe]",
    ]) {
      const r = ok(u, { allowPrivate: true });
      expect([u, r.ok]).toEqual([u, false]);
    }
  });
  test("private needs the flag", () => {
    for (const u of ["https://10.0.0.5", "https://192.168.1.20", "https://172.20.0.4", "https://100.101.102.103", "https://[fd12::1]"]) {
      expect([u, ok(u).ok]).toEqual([u, false]);
      const r = ok(u, { allowPrivate: true });
      expect([u, r.ok]).toEqual([u, true]);
      if (r.ok) expect(r.isPrivate).toBe(true);
    }
  });
  test("localhost is allowed outside production only (test server)", () => {
    expect(checkServerUrl("http://localhost:8380/apis/default/fhir", { nodeEnv: "development" }).ok).toBe(true);
    expect(checkServerUrl("http://localhost:8380/apis/default/fhir", { nodeEnv: "production" }).ok).toBe(false);
    expect(checkServerUrl("http://10.0.0.5", { nodeEnv: "development", allowPrivate: true }).ok).toBe(false);
  });
  test("classifyHost", () => {
    expect(classifyHost("8.8.8.8")).toBe("public");
    expect(classifyHost("172.32.0.1")).toBe("public");
    expect(classifyHost("app.localhost")).toBe("loopback");
  });
});
