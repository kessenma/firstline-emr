// apps/web/lib/backup/encryptionService.ts
// Server-side AES-256-GCM encryption/decryption for .firstline-backup files.

import crypto from 'crypto';
import {
  BACKUP_MAGIC,
  BACKUP_MAGIC_ACCEPTED,
  BACKUP_FORMAT_VERSION,
  BACKUP_ENCRYPTION_ALGO,
  BACKUP_KDF,
  BACKUP_AES,
} from '@firstline/shared/backup';

/**
 * Derive a 256-bit key from a passphrase using PBKDF2.
 */
function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(
    passphrase,
    salt,
    BACKUP_KDF.iterations,
    BACKUP_KDF.keyLength,
    BACKUP_KDF.hash,
  );
}

/** Write a 4-byte big-endian uint32 length prefix. */
function writeUint32(value: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32BE(value, 0);
  return buf;
}

/** Read a 4-byte big-endian uint32 from a buffer at the given offset. */
function readUint32(buf: Buffer, offset: number): number {
  return buf.readUInt32BE(offset);
}

/**
 * Encrypt a JSON backup payload into the .firstline-backup binary format.
 *
 * Layout:
 *   magic(4) | version(1) | algo(1)
 *   saltLen(4) | salt(16)
 *   ivLen(4) | iv(12)
 *   tagLen(4) | tag(16)
 *   ciphertext(remaining)
 */
export function encryptBackup(jsonPayload: Buffer, passphrase: string): Buffer {
  const salt = crypto.randomBytes(BACKUP_KDF.saltLength);
  const iv = crypto.randomBytes(BACKUP_AES.ivLength);
  const key = deriveKey(passphrase, salt);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(jsonPayload), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([
    Buffer.from(BACKUP_MAGIC),
    Buffer.from([BACKUP_FORMAT_VERSION]),
    Buffer.from([BACKUP_ENCRYPTION_ALGO.AES_256_GCM]),
    writeUint32(salt.length),
    salt,
    writeUint32(iv.length),
    iv,
    writeUint32(authTag.length),
    authTag,
    encrypted,
  ]);
}

interface ParsedHeader {
  salt: Buffer;
  iv: Buffer;
  authTag: Buffer;
  /** Where the ciphertext starts. */
  length: number;
}

/** Longest salt, IV or tag a header may declare. Real files use 16, 12 and 16. */
const MAX_HEADER_FIELD = 64;

/**
 * Read the header at the start of `data`. Returns null when `data` ends
 * before the header does; throws when the header is wrong.
 */
function parseHeader(data: Buffer): ParsedHeader | null {
  let offset = 0;
  const need = (n: number) => data.length >= offset + n;

  // Validate magic bytes
  if (!need(BACKUP_MAGIC.length)) return null;
  const magic = data.subarray(offset, offset + BACKUP_MAGIC.length);
  offset += BACKUP_MAGIC.length;
  // Accept the pre-rebrand magic too, so archives exported under the old
  // branding still restore. New files are always written with BACKUP_MAGIC.
  const magicRecognised = BACKUP_MAGIC_ACCEPTED.some((candidate) =>
    magic.every((b, i) => b === candidate[i]),
  );
  if (!magicRecognised) {
    throw new Error('Invalid file: not a .firstline-backup file');
  }

  if (!need(2)) return null;
  // Version
  const version = data[offset++];
  if (version !== BACKUP_FORMAT_VERSION) {
    throw new Error(`Unsupported format version: ${version}`);
  }

  // Algorithm
  const algo = data[offset++];
  if (algo !== BACKUP_ENCRYPTION_ALGO.AES_256_GCM) {
    throw new Error(`Unsupported encryption algorithm: ${algo}`);
  }

  const field = (): Buffer | null => {
    if (!need(4)) return null;
    const len = readUint32(data, offset);
    if (len > MAX_HEADER_FIELD) {
      throw new Error('Decryption failed: incorrect passphrase or corrupted file');
    }
    offset += 4;
    if (!need(len)) return null;
    const value = Buffer.from(data.subarray(offset, offset + len));
    offset += len;
    return value;
  };

  const salt = field();
  if (!salt) return null;
  const iv = field();
  if (!iv) return null;
  const authTag = field();
  if (!authTag) return null;
  // The format has one tag length; a file stating another is not one of ours.
  if (authTag.length !== BACKUP_AES.authTagLength) {
    throw new Error('Decryption failed: incorrect passphrase or corrupted file');
  }
  return { salt, iv, authTag, length: offset };
}

/**
 * Decrypt a .firstline-backup binary file back to the JSON payload.
 * Throws on wrong passphrase, corrupt file, or unsupported format.
 */
export function decryptBackup(encryptedData: Buffer, passphrase: string): Buffer {
  const header = parseHeader(encryptedData);
  if (!header) {
    throw new Error('Decryption failed: incorrect passphrase or corrupted file');
  }

  // Ciphertext
  const ciphertext = encryptedData.subarray(header.length);

  // Decrypt
  const key = deriveKey(passphrase, header.salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, header.iv, {
    authTagLength: BACKUP_AES.authTagLength,
  });
  decipher.setAuthTag(header.authTag);

  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('Decryption failed: incorrect passphrase or corrupted file');
  }
}

/**
 * Decrypts a .firstline-backup file piece by piece, for files too big to hold
 * in memory. The tag is in the header, but GCM can only check it at the end:
 * nothing `update` returns may be kept unless `final` succeeds.
 */
export class BackupDecryptStream {
  private head: Buffer[] = [];
  private headSize = 0;
  private decipher: crypto.DecipherGCM | null = null;
  private range: RangeKey | null = null;

  constructor(private readonly passphrase: string) {}

  update(chunk: Uint8Array): Buffer[] {
    if (this.decipher) return [this.decipher.update(chunk)];
    this.head.push(Buffer.from(chunk));
    this.headSize += chunk.length;
    const data = Buffer.concat(this.head, this.headSize);
    const header = parseHeader(data);
    if (!header) return [];
    this.head = [];
    const key = deriveKey(this.passphrase, header.salt);
    this.decipher = crypto.createDecipheriv('aes-256-gcm', key, header.iv, {
      authTagLength: BACKUP_AES.authTagLength,
    });
    this.decipher.setAuthTag(header.authTag);
    this.range = { key, iv: header.iv, headerLength: header.length };
    const rest = data.subarray(header.length);
    return rest.length > 0 ? [this.decipher.update(rest)] : [];
  }

  /**
   * What `rangeDecipher` needs to decrypt parts of this file again, once the
   * header has been read. Only for a file whose whole tag `final` has checked.
   */
  rangeKey(): RangeKey | null {
    return this.range;
  }

  final(): Buffer {
    if (!this.decipher) {
      throw new Error('Decryption failed: incorrect passphrase or corrupted file');
    }
    try {
      return this.decipher.final();
    } catch {
      throw new Error('Decryption failed: incorrect passphrase or corrupted file');
    }
  }
}

export interface RangeKey {
  key: Buffer;
  iv: Buffer;
  /** Where the ciphertext starts in the file. */
  headerLength: number;
}

/**
 * Decrypts the file from plaintext byte `plainStart` on, without reading what
 * comes before. GCM encrypts with AES in counter mode: with a 12-byte IV, block
 * n of the text uses the counter IV || (n + 2). Read the file from `cipherStart`
 * and drop the first `skip` bytes `decipher` returns. Checks no tag: use it only
 * on a file that was read once in full with BackupDecryptStream.
 */
export function rangeDecipher(
  range: RangeKey,
  plainStart: number,
): { cipherStart: number; skip: number; decipher: crypto.Decipheriv } {
  if (range.iv.length !== 12) throw new Error('Unsupported IV length for reading part of a backup');
  const block = Math.floor(plainStart / 16);
  // Past 2^32 - 2 blocks (64 GB) the 32-bit GCM counter wraps where CTR would carry.
  if (block + 2 > 0xffffffff) throw new Error('Backup too large to read in parts');
  const counter = Buffer.alloc(16);
  range.iv.copy(counter, 0);
  counter.writeUInt32BE(block + 2, 12);
  return {
    cipherStart: range.headerLength + block * 16,
    skip: plainStart - block * 16,
    decipher: crypto.createDecipheriv('aes-256-ctr', range.key, counter),
  };
}
