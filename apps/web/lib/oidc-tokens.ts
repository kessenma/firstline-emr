// apps/web/lib/oidc-tokens.ts
// Admin sign-in (OIDC) access tokens are stored as SHA-256 hashes: the
// database row's id is the hash, and lookups hash the presented token first.

import { createHash } from 'crypto';

/** Lower-case hex SHA-256 of the token: the value stored in oidc_access_tokens.id. */
export function hashAccessToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
