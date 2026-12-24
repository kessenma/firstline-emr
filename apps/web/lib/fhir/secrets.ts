// lib/fhir/secrets.ts
// Encrypts the OpenEMR connection's secrets at rest (D12): the pull private key, the send client
// secret and the refresh token. AES-256-GCM with a key from FHIR_CONNECTION_KEY, read the way
// lib/totp.ts reads TOTP_ENCRYPTION_KEY: 64 hex characters, or any random string of 32+ characters
// (its SHA-256 is the key). Without the setting, connecting is off and routes say which setting
// is missing; nothing else in the app needs it.

import crypto from "crypto";

export const FHIR_CONNECTION_KEY_SETTING = "FHIR_CONNECTION_KEY";
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
// The whole 128-bit tag is stored and the whole tag is checked.
const TAG_LENGTH = 16;
const MIN_LENGTH = 32;
const VERSION = "v1";

export type ConnectionKeyFormat = "hex" | "derived" | "missing" | "too-short";

export function connectionKeyFormat(raw: string | undefined): ConnectionKeyFormat {
  const value = (raw ?? "").trim();
  if (!value) return "missing";
  if (/^[0-9a-fA-F]{64}$/.test(value)) return "hex";
  return value.length >= MIN_LENGTH ? "derived" : "too-short";
}

function keyFrom(raw: string | undefined): Buffer {
  const value = (raw ?? "").trim();
  switch (connectionKeyFormat(value)) {
    case "hex":
      return Buffer.from(value, "hex");
    case "derived":
      return crypto.createHash("sha256").update(value, "utf8").digest();
    default:
      throw new SecretsNotConfiguredError();
  }
}

function currentKey(): Buffer {
  // Literal read so the setting shows up in the server-config checks.
  return keyFrom(process.env.FHIR_CONNECTION_KEY);
}

export class SecretsNotConfiguredError extends Error {
  readonly setting = FHIR_CONNECTION_KEY_SETTING;
  constructor() {
    super(
      `Connecting to another server isn't set up: set ${FHIR_CONNECTION_KEY_SETTING} (64 hex characters, or a random string of at least ${MIN_LENGTH} characters).`,
    );
    this.name = "SecretsNotConfiguredError";
  }
}

/** True when FHIR_CONNECTION_KEY is set to a usable value. */
export function isConfigured(): boolean {
  const format = connectionKeyFormat(process.env.FHIR_CONNECTION_KEY);
  return format === "hex" || format === "derived";
}

/** Encrypts a secret into one string: `v1:<iv>:<tag>:<ciphertext>` (base64 parts). */
export function encryptSecret(plain: string, key: Buffer = currentKey()): string {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), body.toString("base64")].join(":");
}

/** Decrypts a value made by encryptSecret. Throws on a wrong key or a changed value. */
export function decryptSecret(stored: string, key: Buffer = currentKey()): string {
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error("Unreadable stored secret");
  const [, iv, tag, body] = parts;
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, "base64"), {
    authTagLength: TAG_LENGTH,
  });
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString(
    "utf8",
  );
}

/** What a screen may show of a secret: first and last two characters (D12). */
export function secretHint(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 6) return "••••";
  return `${value.slice(0, 2)}••••${value.slice(-2)}`;
}

/** For tests: a key from a raw setting value. */
export function keyForTesting(raw: string): Buffer {
  return keyFrom(raw);
}
