import { describe, expect, test } from 'bun:test';
import { checkPkceRequest, pkceVerifierMatches, s256Challenge } from './oidc-pkce';

// Made-up verifiers built from words (43+ unreserved characters).
const verifier = 'made-up-pkce-verifier-for-tests'.padEnd(48, '~');
const otherVerifier = 'another-made-up-pkce-verifier'.padEnd(48, '.');

async function webCryptoS256(v: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return Buffer.from(digest).toString('base64url');
}

describe('s256Challenge', () => {
  test('is BASE64URL(SHA256(verifier)) without padding', async () => {
    const c = s256Challenge(verifier);
    expect(c).toBe(await webCryptoS256(verifier));
    expect(c).toHaveLength(43);
    expect(c).not.toContain('=');
  });
});

describe('authorization request', () => {
  test('no code_challenge: allowed, as before', () => {
    expect(checkPkceRequest(null, null)).toEqual({ ok: true, challenge: null, method: null });
    expect(checkPkceRequest('', undefined)).toEqual({ ok: true, challenge: null, method: null });
  });

  test('S256 challenge: allowed', () => {
    const challenge = s256Challenge(verifier);
    expect(checkPkceRequest(challenge, 'S256')).toEqual({ ok: true, challenge, method: 'S256' });
  });

  test('plain, a missing method (which means plain) or another method: refused', () => {
    const challenge = s256Challenge(verifier);
    expect(checkPkceRequest(challenge, 'plain').ok).toBe(false);
    expect(checkPkceRequest(challenge, null).ok).toBe(false);
    expect(checkPkceRequest(challenge, 's256').ok).toBe(false);
  });

  test('a method without a challenge, or a malformed challenge: refused', () => {
    expect(checkPkceRequest(null, 'S256').ok).toBe(false);
    expect(checkPkceRequest('too-short', 'S256').ok).toBe(false);
    expect(checkPkceRequest('x'.repeat(129), 'S256').ok).toBe(false);
    expect(checkPkceRequest('has spaces '.repeat(5), 'S256').ok).toBe(false);
  });
});

describe('token request', () => {
  const stored = { code_challenge: s256Challenge(verifier), code_challenge_method: 'S256' };

  test('a code issued without a challenge needs no verifier', () => {
    expect(pkceVerifierMatches({}, undefined)).toBe(true);
    expect(pkceVerifierMatches({ code_challenge: null, code_challenge_method: null }, undefined)).toBe(true);
    expect(pkceVerifierMatches({}, verifier)).toBe(true);
  });

  test('the matching verifier redeems the code', () => {
    expect(pkceVerifierMatches(stored, verifier)).toBe(true);
  });

  test('a missing, wrong or malformed verifier is refused', () => {
    expect(pkceVerifierMatches(stored, undefined)).toBe(false);
    expect(pkceVerifierMatches(stored, '')).toBe(false);
    expect(pkceVerifierMatches(stored, otherVerifier)).toBe(false);
    expect(pkceVerifierMatches(stored, 'short')).toBe(false);
  });

  test('sending the challenge itself as the verifier (plain) is refused', () => {
    expect(pkceVerifierMatches(stored, stored.code_challenge)).toBe(false);
    expect(pkceVerifierMatches({ code_challenge: verifier, code_challenge_method: 'plain' }, verifier)).toBe(false);
  });
});
