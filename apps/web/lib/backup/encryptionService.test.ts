import { describe, expect, test } from "bun:test";
import crypto from "crypto";
import { BackupDecryptStream, decryptBackup, encryptBackup, rangeDecipher } from "./encryptionService";

// PBKDF2 with the real iteration count takes a moment; one key per test is enough.
describe("BackupDecryptStream", () => {
  const plain = Buffer.from(JSON.stringify({ version: 1, tables: { a: { records: [1, 2, 3] } }, pad: "x".repeat(5000) }));
  const file = encryptBackup(plain, "correct horse battery");

  test("gives the same bytes as decryptBackup at any chunk size", () => {
    expect(decryptBackup(file, "correct horse battery").equals(plain)).toBe(true);
    for (const step of [1, 7, 61, 62, 63, 4096]) {
      const d = new BackupDecryptStream("correct horse battery");
      const out: Uint8Array[] = [];
      for (let i = 0; i < file.length; i += step) out.push(...d.update(file.subarray(i, i + step)));
      out.push(d.final());
      expect(Buffer.concat(out).equals(plain)).toBe(true);
    }
  });

  test("refuses a wrong passphrase at the end", () => {
    const d = new BackupDecryptStream("wrong passphrase here");
    d.update(file);
    expect(() => d.final()).toThrow(/incorrect passphrase or corrupted file/);
  });

  test("refuses a file that isn't a .firstline-backup", () => {
    const d = new BackupDecryptStream("correct horse battery");
    expect(() => d.update(crypto.randomBytes(100))).toThrow(/not a .firstline-backup file/);
  });

  test("decrypts any byte range again after the header was read", () => {
    const d = new BackupDecryptStream("correct horse battery");
    d.update(file.subarray(0, 100));
    const keyInfo = d.rangeKey()!;
    expect(keyInfo).not.toBeNull();
    const ranges = [[0, 1], [0, 16], [5, 21], [15, 17], [16, 32], [100, 4000], [plain.length - 3, plain.length], [0, plain.length]];
    for (let k = 0; k < 40; k++) {
      const a = crypto.randomInt(plain.length);
      ranges.push([a, a + crypto.randomInt(plain.length - a + 1)]);
    }
    for (const [start, end] of ranges) {
      const r = rangeDecipher(keyInfo, start);
      const cipher = file.subarray(r.cipherStart, keyInfo.headerLength + end);
      const out = r.decipher.update(cipher).subarray(r.skip);
      expect(out.equals(plain.subarray(start, end))).toBe(true);
    }
  });

  test("refuses a file cut off inside the header", () => {
    const d = new BackupDecryptStream("correct horse battery");
    d.update(file.subarray(0, 20));
    expect(() => d.final()).toThrow(/corrupted file/);
  });
});
