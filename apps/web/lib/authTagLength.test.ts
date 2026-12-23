// Decrypting with AES-GCM checks the whole 16-byte tag: a stored value or a
// backup file whose tag was cut short is refused, whatever its first bytes are.
//
//   lib/backup/encryptionService.ts   decryptBackup, BackupDecryptStream
//   lib/fhir/secrets.ts               decryptSecret

import { describe, expect, test } from "bun:test";
import crypto from "crypto";
import { BACKUP_AES, BACKUP_HEADER_SIZE } from "@firstline/shared/backup";
import { BackupDecryptStream, decryptBackup, encryptBackup } from "./backup/encryptionService";
import { decryptSecret, encryptSecret } from "./fhir/secrets";

const REFUSED = /incorrect passphrase or corrupted file/;

describe("backup files", () => {
  const passphrase = "correct horse battery";
  const plain = Buffer.from(JSON.stringify({ version: 1, tables: { a: { records: [1, 2, 3] } } }));
  const file = encryptBackup(plain, passphrase);
  // The tag is the header's last field: a 4-byte length, then the tag.
  const tagAt = BACKUP_HEADER_SIZE - BACKUP_AES.authTagLength;

  /** The same file with only the first `keep` bytes of its tag, and a header that says so. */
  function withShortTag(keep: number): Buffer {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(keep, 0);
    return Buffer.concat([
      file.subarray(0, tagAt - 4),
      length,
      file.subarray(tagAt, tagAt + keep),
      file.subarray(BACKUP_HEADER_SIZE),
    ]);
  }

  test("the file as written has a 16-byte tag and decrypts", () => {
    expect(file.readUInt32BE(tagAt - 4)).toBe(16);
    expect(decryptBackup(file, passphrase).equals(plain)).toBe(true);
  });

  test("a tag cut to 4, 8, 12 or 15 bytes is refused, in one piece and piece by piece", () => {
    for (const keep of [4, 8, 12, 15]) {
      const cut = withShortTag(keep);
      expect(() => decryptBackup(cut, passphrase)).toThrow(REFUSED);
      expect(() => {
        const stream = new BackupDecryptStream(passphrase);
        stream.update(cut);
        stream.final();
      }).toThrow(REFUSED);
    }
  });
});

describe("stored connection secrets", () => {
  const key = crypto.createHash("sha256").update("a key for this test").digest();

  test("a value as stored decrypts; its tag is 16 bytes", () => {
    const stored = encryptSecret("the client secret", key);
    expect(Buffer.from(stored.split(":")[2], "base64")).toHaveLength(16);
    expect(decryptSecret(stored, key)).toBe("the client secret");
  });

  test("the same value with its tag cut short is refused", () => {
    const [version, iv, tag, body] = encryptSecret("the client secret", key).split(":");
    for (const keep of [4, 8, 12, 15]) {
      const shortTag = Buffer.from(tag, "base64").subarray(0, keep).toString("base64");
      expect(() => decryptSecret([version, iv, shortTag, body].join(":"), key)).toThrow();
    }
  });
});
