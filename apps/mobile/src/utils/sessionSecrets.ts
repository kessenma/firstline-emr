// apps/mobile/src/utils/sessionSecrets.ts
//
// The sign-in tokens live in the Keychain (iOS) / Keystore-backed storage (Android), as one
// item, instead of the app's plain key-value store (MMKV). TokenStorage keeps a copy in
// memory so its API stays synchronous; this file holds the pure decisions it makes when
// it reads them at launch. Kept free of native modules so it is tested directly.

/** The MMKV keys older builds kept the tokens under (and the fallback still uses). */
export const SECRET_KEYS = ['auth_token', 'powersync_token', 'powersync_token_expiry'] as const;

export type SecretKey = (typeof SECRET_KEYS)[number];
export type SessionSecrets = Partial<Record<SecretKey, string>>;

/**
 * Set in MMKV when a write to the secure store failed and the tokens were kept in MMKV
 * instead. While it is set MMKV holds the newest state (including a sign-out), so the
 * secure copy is ignored until a later write succeeds.
 */
export const SECRETS_FALLBACK_KEY = 'session_secrets_fallback';

function isSecretKey(key: string): key is SecretKey {
  return (SECRET_KEYS as readonly string[]).includes(key);
}

/** Only known keys with non-empty string values. */
export function cleanSecrets(input: Record<string, unknown> | null | undefined): SessionSecrets {
  const out: SessionSecrets = {};
  if (!input || typeof input !== 'object') return out;
  for (const [key, value] of Object.entries(input)) {
    if (isSecretKey(key) && typeof value === 'string' && value) out[key] = value;
  }
  return out;
}

/** The secure item's text back into tokens; anything unreadable counts as empty. */
export function parseSecrets(text: string | null | undefined): SessionSecrets {
  if (!text) return {};
  try {
    return cleanSecrets(JSON.parse(text));
  } catch {
    return {};
  }
}

export function serializeSecrets(secrets: SessionSecrets): string {
  return JSON.stringify(cleanSecrets(secrets));
}

export function hasSecrets(secrets: SessionSecrets): boolean {
  return Object.keys(cleanSecrets(secrets)).length > 0;
}

export interface SecretLoadInputs {
  /** What the secure store holds; null when it couldn't be read (locked, unavailable). */
  secure: SessionSecrets | null;
  /** What MMKV holds under the token keys (older builds, or the fallback). */
  legacy: SessionSecrets;
  /** SECRETS_FALLBACK_KEY is set. */
  fallbackActive: boolean;
}

export interface SecretLoadPlan {
  /** The tokens to use from now on. */
  values: SessionSecrets;
  /**
   * Write `values` to the secure store and, once that worked, remove the MMKV copy:
   * the first launch after the update, or a launch after a failed write.
   */
  migrate: boolean;
}

/**
 * Launch: which tokens count. Nobody is signed out by the move: tokens an older build left
 * in MMKV are used as they are and moved to the secure store.
 */
export function planSecretLoad(input: SecretLoadInputs): SecretLoadPlan {
  const legacy = cleanSecrets(input.legacy);
  // The secure store can't be read right now: keep using what MMKV has, change nothing.
  if (input.secure === null) return { values: legacy, migrate: false };
  // The last write fell back to MMKV, so MMKV is newer (it may record a sign-out).
  if (input.fallbackActive) return { values: legacy, migrate: true };
  const secure = cleanSecrets(input.secure);
  // A token still in MMKV was written by an older build (or the MMKV clean-up after a move
  // didn't finish): it is at least as new as the secure copy.
  return { values: { ...secure, ...legacy }, migrate: hasSecrets(legacy) };
}
