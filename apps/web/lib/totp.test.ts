import { afterEach, describe, expect, test } from "bun:test";
import crypto from "crypto";
import {
  decryptSecret,
  deriveTotpKey,
  encryptSecret,
  totpKeyFormat,
} from "./totp";

const HEX = "a".repeat(32) + "0123456789abcdef0123456789ABCDEF";
const original = process.env.TOTP_ENCRYPTION_KEY;

afterEach(() => {
  process.env.TOTP_ENCRYPTION_KEY = original;
});

describe("totpKeyFormat", () => {
  test("64 hex characters are read as hex, as before", () => {
    expect(totpKeyFormat(HEX)).toBe("hex");
    expect(deriveTotpKey(HEX).equals(Buffer.from(HEX, "hex"))).toBe(true);
  });

  test("hex followed by junk decodes the same 32 bytes earlier versions used", () => {
    // Buffer.from(hex) stops at the first non-hex character, so this key
    // worked before; it must keep producing the same key.
    expect(totpKeyFormat(HEX + "zz")).toBe("hex");
    expect(deriveTotpKey(HEX + "zz").equals(Buffer.from(HEX, "hex"))).toBe(true);
  });

  test("a generated alphanumeric value is hashed to 32 bytes", () => {
    const generated = "Xk2pQ9rT7vWmZs4bN8cL1dF6gH3jK5aY"; // 32 chars, not hex
    expect(totpKeyFormat(generated)).toBe("derived");
    const key = deriveTotpKey(generated);
    expect(key.length).toBe(32);
    expect(key.equals(crypto.createHash("sha256").update(generated).digest())).toBe(true);
  });

  test("66 hex characters (33 bytes) are derived, not truncated", () => {
    expect(totpKeyFormat(HEX + "ab")).toBe("derived");
  });

  test("missing and short values are refused", () => {
    expect(totpKeyFormat(undefined)).toBe("missing");
    expect(totpKeyFormat("   ")).toBe("missing");
    expect(totpKeyFormat("short-key")).toBe("too-short");
    expect(() => deriveTotpKey("short-key")).toThrow(/TOTP_ENCRYPTION_KEY/);
  });
});

describe("encrypt/decrypt", () => {
  for (const [name, value] of [
    ["hex", HEX],
    ["derived", "generated-by-coolify-0123456789abcdefXYZ"],
  ]) {
    test(`round-trips with a ${name} key`, () => {
      process.env.TOTP_ENCRYPTION_KEY = value;
      const box = encryptSecret("JBSWY3DPEHPK3PXP");
      expect(decryptSecret(box.encrypted, box.iv, box.tag)).toBe("JBSWY3DPEHPK3PXP");
    });
  }

  test("a secret encrypted with the old hex reading still decrypts", () => {
    process.env.TOTP_ENCRYPTION_KEY = HEX;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(HEX, "hex"), iv);
    let enc = cipher.update("OLDSECRET", "utf8", "base64");
    enc += cipher.final("base64");
    const tag = cipher.getAuthTag().toString("base64");
    expect(decryptSecret(enc, iv.toString("base64"), tag)).toBe("OLDSECRET");
  });
});
