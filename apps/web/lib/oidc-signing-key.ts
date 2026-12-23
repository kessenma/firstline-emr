// Docs: https://docs.firstline.care/services/auth/
// apps/web/lib/oidc-signing-key.ts
// The RSA key that signs admin sign-in (OIDC) ID tokens and is published at
// /api/oidc/jwks. It has to be the same in every web container and across
// restarts, or Zitadel can't check tokens against the published key set.
//
// Where it comes from:
// 1. OIDC_SIGNING_KEY, when set: an RSA private key (2048 bits or more) as PEM
//    (newlines may be written as \n), base64 of that PEM, or a JWK.
// 2. Otherwise a key generated on first use and stored in oidc_signing_keys,
//    encrypted with TOTP_ENCRYPTION_KEY. Every container reads the same row.

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type JsonWebKey,
  type KeyObject,
} from 'crypto';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as appDb } from '@/db/connection';
import { oidcSigningKeys } from '@/db/schema/oidc';
import { decryptSecret, encryptSecret, totpKeyFormat } from './totp';
import { OidcConfigError } from './oidc-config';

export interface OidcSigningKey {
  privateKeyPem: string;
  publicKeyPem: string;
  /** Key id in the JWT header and the published key set. */
  kid: string;
  /** Public key as published at /api/oidc/jwks. */
  jwk: JsonWebKey & { kid: string; use: 'sig'; alg: 'RS256' };
  source: 'env' | 'database';
}

/** Row id of the generated key in oidc_signing_keys. */
export const STORED_SIGNING_KEY_ID = 'id-token-rs256';

const MIN_RSA_BITS = 2048;

type Db = Pick<NodePgDatabase<Record<string, never>>, 'select' | 'insert'>;

/** Reads OIDC_SIGNING_KEY's value; throws OidcConfigError when it isn't a usable RSA key. */
export function parseSigningKeyValue(value: string): KeyObject {
  const text = value.trim();
  let key: KeyObject;
  try {
    if (text.startsWith('{')) {
      key = createPrivateKey({ key: JSON.parse(text), format: 'jwk' });
    } else {
      let pem = text.replace(/\\n/g, '\n');
      if (!pem.includes('-----BEGIN')) pem = Buffer.from(pem, 'base64').toString('utf8');
      key = createPrivateKey(pem);
    }
  } catch {
    throw new OidcConfigError(
      'OIDC_SIGNING_KEY could not be read. Use an RSA private key as PEM (newlines may be written as \\n), base64 of that PEM, or a JWK. Generate one with: openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048',
    );
  }
  if (key.asymmetricKeyType !== 'rsa') {
    throw new OidcConfigError('OIDC_SIGNING_KEY must be an RSA private key (ID tokens are signed with RS256).');
  }
  const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
  if (bits < MIN_RSA_BITS) {
    throw new OidcConfigError(`OIDC_SIGNING_KEY must be at least ${MIN_RSA_BITS} bits (this one is ${bits}).`);
  }
  return key;
}

/** The PEMs, key id and published JWK for a private key. */
export function describeSigningKey(privateKey: KeyObject, source: OidcSigningKey['source']): OidcSigningKey {
  const publicKey = createPublicKey(privateKey);
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  // Same key id derivation as before: the first 16 hex characters of the public PEM's SHA-256.
  const kid = createHash('sha256').update(publicKeyPem).digest('hex').substring(0, 16);
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid, use: 'sig' as const, alg: 'RS256' as const };
  return { privateKeyPem, publicKeyPem, kid, jwk, source };
}

/**
 * The stored key, generated and saved first if there is none. Two containers
 * starting together both insert with ON CONFLICT DO NOTHING and then read the
 * row back, so they end up with the same key.
 */
export async function loadOrCreateStoredSigningKey(db: Db = appDb): Promise<KeyObject> {
  const format = totpKeyFormat(process.env.TOTP_ENCRYPTION_KEY);
  if (format === 'missing' || format === 'too-short') {
    throw new OidcConfigError(
      'Admin sign-in (OIDC) needs OIDC_SIGNING_KEY, or TOTP_ENCRYPTION_KEY so it can generate a signing key and store it encrypted.',
    );
  }

  const read = async () =>
    (await db.select().from(oidcSigningKeys).where(eq(oidcSigningKeys.id, STORED_SIGNING_KEY_ID)).limit(1))[0];

  let row = await read();
  if (!row) {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: MIN_RSA_BITS });
    const sealed = encryptSecret(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
    await db
      .insert(oidcSigningKeys)
      .values({ id: STORED_SIGNING_KEY_ID, encryptedPrivateKey: sealed.encrypted, iv: sealed.iv, tag: sealed.tag })
      .onConflictDoNothing();
    row = await read();
  }
  if (!row) throw new Error('OIDC signing key row missing after insert');

  try {
    return createPrivateKey(decryptSecret(row.encryptedPrivateKey, row.iv, row.tag));
  } catch {
    throw new OidcConfigError(
      'The stored admin sign-in (OIDC) signing key could not be decrypted with the current TOTP_ENCRYPTION_KEY. Restore the previous TOTP_ENCRYPTION_KEY, or set OIDC_SIGNING_KEY.',
    );
  }
}

/** A stored-key row as carried in a backup (still encrypted). */
export interface BackedUpSigningKey {
  encryptedPrivateKey: string;
  iv: string;
  tag: string;
}

type RestoreDb = Pick<NodePgDatabase<Record<string, never>>, 'insert'>;

function decryptsToUsableKey(row: BackedUpSigningKey): boolean {
  try {
    const key = createPrivateKey(decryptSecret(row.encryptedPrivateKey, row.iv, row.tag));
    return key.asymmetricKeyType === 'rsa' && (key.asymmetricKeyDetails?.modulusLength ?? 0) >= MIN_RSA_BITS;
  } catch {
    return false;
  }
}

/**
 * Restore the stored signing key from a backup (the authentication bundle).
 * - 'kept': this server's TOTP_ENCRYPTION_KEY decrypts it, so it becomes the
 *   stored key again and earlier admin sign-ins stay valid.
 * - 'replaced': it can't be decrypted here; a new key is generated and stored
 *   instead (admin sign-in then publishes the new key).
 * - 'none': the backup has no signing key (made before it was included).
 */
export async function restoreStoredSigningKey(
  backedUp: BackedUpSigningKey | null | undefined,
  db: RestoreDb = appDb,
): Promise<'kept' | 'replaced' | 'none'> {
  if (!backedUp) return 'none';

  let row = backedUp;
  let outcome: 'kept' | 'replaced' = 'kept';
  if (!decryptsToUsableKey(backedUp)) {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: MIN_RSA_BITS });
    const sealed = encryptSecret(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
    row = { encryptedPrivateKey: sealed.encrypted, iv: sealed.iv, tag: sealed.tag };
    outcome = 'replaced';
    console.log('[oidc] backup signing key could not be decrypted with this server\'s key; generated a new signing key');
  }

  await db
    .insert(oidcSigningKeys)
    .values({ id: STORED_SIGNING_KEY_ID, encryptedPrivateKey: row.encryptedPrivateKey, iv: row.iv, tag: row.tag })
    .onConflictDoUpdate({
      target: oidcSigningKeys.id,
      set: { encryptedPrivateKey: row.encryptedPrivateKey, iv: row.iv, tag: row.tag, createdAt: new Date() },
    });
  resetOidcSigningKeyCache();
  return outcome;
}

/** Resolves the signing key without caching (tests call this directly). */
export async function resolveOidcSigningKey(db: Db = appDb): Promise<OidcSigningKey> {
  const configured = process.env.OIDC_SIGNING_KEY?.trim();
  if (configured) return describeSigningKey(parseSigningKeyValue(configured), 'env');
  return describeSigningKey(await loadOrCreateStoredSigningKey(db), 'database');
}

let cached: Promise<OidcSigningKey> | null = null;

/** Forget the key this process loaded (after a restore replaced the stored one). */
export function resetOidcSigningKeyCache(): void {
  cached = null;
}

/** The signing key for this process; a failed lookup is retried on the next call. */
export function getOidcSigningKey(): Promise<OidcSigningKey> {
  if (!cached) {
    cached = resolveOidcSigningKey().catch((error) => {
      cached = null;
      throw error;
    });
  }
  return cached;
}
