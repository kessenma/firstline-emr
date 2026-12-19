// apps/web/lib/oidc-pkce.ts
// PKCE (RFC 7636) for admin sign-in. When an authorization request carries a
// code_challenge, the token request for its code must carry the matching
// code_verifier. Only the S256 method is accepted. Requests without a
// code_challenge work as before.

import { createHash, timingSafeEqual } from 'crypto';

// RFC 7636 section 4.1 / 4.2: 43 to 128 characters from the unreserved set.
const PKCE_VALUE = /^[A-Za-z0-9\-._~]{43,128}$/;

export type PkceRequestCheck =
  | { ok: true; challenge: string | null; method: 'S256' | null }
  | { ok: false; description: string };

/** Check the PKCE parameters of an authorization request. */
export function checkPkceRequest(
  codeChallenge: string | null | undefined,
  codeChallengeMethod: string | null | undefined,
): PkceRequestCheck {
  const challenge = codeChallenge || null;
  const method = codeChallengeMethod || null;
  if (!challenge) {
    if (method) {
      return { ok: false, description: 'code_challenge_method was sent without a code_challenge' };
    }
    return { ok: true, challenge: null, method: null };
  }
  // A missing method means "plain" (RFC 7636 section 4.3), which is refused.
  if (method !== 'S256') {
    return { ok: false, description: 'Only the S256 code_challenge_method is supported' };
  }
  if (!PKCE_VALUE.test(challenge)) {
    return { ok: false, description: 'Malformed code_challenge' };
  }
  return { ok: true, challenge, method: 'S256' };
}

/** BASE64URL(SHA256(verifier)), as in RFC 7636 section 4.2. */
export function s256Challenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/**
 * Whether a token request may redeem a code issued with these PKCE values.
 * A code issued without a code_challenge needs no verifier.
 */
export function pkceVerifierMatches(
  stored: { code_challenge?: unknown; code_challenge_method?: unknown },
  codeVerifier: string | null | undefined,
): boolean {
  const challenge = typeof stored.code_challenge === 'string' ? stored.code_challenge : '';
  if (!challenge) return true;
  if (stored.code_challenge_method !== 'S256') return false;
  if (typeof codeVerifier !== 'string' || !PKCE_VALUE.test(codeVerifier)) return false;
  const expected = Buffer.from(challenge);
  const actual = Buffer.from(s256Challenge(codeVerifier));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
