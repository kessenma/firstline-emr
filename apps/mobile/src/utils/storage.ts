import { storage } from './mmkv';
import { TokenStorage } from '../services/TokenStorage';

export { storage };

/**
 * Older builds also kept a token under `authToken`: sometimes the API token, sometimes the
 * sync token. Nothing reads it any more; it is removed at launch and on sign-out.
 */
export const LEGACY_TOKEN_KEY = 'authToken';

const TOKEN_FIELDS = ['token', 'authToken', 'powerSyncToken'];

function withoutTokenFields(user: any): any {
  if (!user || typeof user !== 'object') return user;
  const copy = { ...user };
  for (const field of TOKEN_FIELDS) delete copy[field];
  return copy;
}

/**
 * Get the stored authentication token (for API calls). The token lives in TokenStorage
 * (secure store, expiry checked on read); "signed in" is decided from it alone.
 */
export async function getStoredToken(): Promise<string | null> {
  try {
    return TokenStorage.getAuthToken();
  } catch (error) {
    console.error('[Storage] Error getting token:', error);
    return null;
  }
}

/** Remove the old `authToken` key (see LEGACY_TOKEN_KEY). */
export function forgetLegacyToken(): void {
  try {
    storage.remove(LEGACY_TOKEN_KEY);
  } catch (error) {
    console.error('[Storage] Error removing the old token key:', error);
  }
}

/**
 * Legacy storage utilities for backward compatibility
 * Used by older parts of the codebase
 */
export const storageUtils = {
  getUser: () => {
    try {
      const userJson = storage.getString('user');
      return userJson ? JSON.parse(userJson) : null;
    } catch {
      return null;
    }
  },
  /** Stores the user without any token on it (tokens live in TokenStorage). */
  setUser: (user: any) => {
    storage.set('user', JSON.stringify(withoutTokenFields(user)));
  },
  clearUser: () => {
    storage.remove('user');
    storage.remove(LEGACY_TOKEN_KEY);
  },
  clearAuth: () => {
    storage.remove('user');
    storage.remove(LEGACY_TOKEN_KEY);
  },
  getToken: () => {
    return TokenStorage.getAuthToken();
  },
  get: (key: string) => {
    try {
      const value = storage.getString(key);
      if (!value) return null;
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch {
      return null;
    }
  },
  set: (key: string, value: any) => {
    try {
      const serialized =
        typeof value === 'string' ? value : JSON.stringify(value);
      storage.set(key, serialized);
    } catch (error) {
      console.error(`[Storage] Error setting ${key}:`, error);
    }
  },
  delete: (key: string) => {
    try {
      storage.remove(key);
    } catch (error) {
      console.error(`[Storage] Error deleting ${key}:`, error);
    }
  },
};
