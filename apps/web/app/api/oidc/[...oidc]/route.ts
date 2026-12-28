// apps/web/app/api/oidc/[...oidc]/route.ts
// Catch-all handler for OIDC provider endpoints
// Handles endpoints manually due to oidc-provider's Koa incompatibility with Next.js App Router

import { NextRequest, NextResponse } from 'next/server';
import { getOidcProvider } from '@/lib/oidc-provider';
import { getOidcClientId, isRegisteredRedirectUri, OidcConfigError } from '@/lib/oidc-config';
import { renderOidcErrorPage } from '@/lib/oidc-error-page';
import { constantTimeEqual } from '@/lib/constantTimeEqual';
import { logOidcError } from '@/lib/oidc-log';
import { randomUUID } from 'crypto';
import { db } from '@/db/connection';
import { oidcInteractions, oidcAccessTokens } from '@/db/schema/oidc';
import { consumeAuthorizationCode } from '@/lib/oidc-codes';
import { checkPkceRequest, pkceVerifierMatches } from '@/lib/oidc-pkce';
import { hashAccessToken } from '@/lib/oidc-tokens';
import { getOidcSigningKey } from '@/lib/oidc-signing-key';
import { eq } from 'drizzle-orm';
import { testAccountOver } from '@/lib/testAccounts/gateLookup';

// ID tokens are signed with one persistent RSA key (lib/oidc-signing-key.ts):
// OIDC_SIGNING_KEY, or a key generated once and stored in the database.
async function getJwks() {
  const { jwk } = await getOidcSigningKey();
  return { keys: [jwk] };
}

// Main handler for OIDC requests
async function handleOidcRequest(req: NextRequest): Promise<Response> {
  try {
    const provider = getOidcProvider();
    const url = new URL(req.url);

    // Remove /api/oidc prefix to get the OIDC path
    const oidcPath = url.pathname.replace('/api/oidc', '') || '/';

    // Handle well-known configuration endpoint
    if (oidcPath === '/.well-known/openid-configuration') {
      const issuer = provider.issuer;
      const config = {
        issuer,
        authorization_endpoint: `${issuer}/auth`,
        token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`,
        jwks_uri: `${issuer}/jwks`,
        revocation_endpoint: `${issuer}/token/revocation`,
        introspection_endpoint: `${issuer}/token/introspection`,
        end_session_endpoint: `${issuer}/session/end`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        scopes_supported: ['openid', 'profile', 'email'],
        token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
        claims_supported: [
          'sub',
          'email',
          'email_verified',
          'name',
          'given_name',
          'family_name',
        ],
        code_challenge_methods_supported: ['S256'],
      };

      return NextResponse.json(config);
    }

    // Handle JWKS endpoint. A key that can't be loaded answers 503/500 (outer
    // catch) rather than an empty set a client might cache.
    if (oidcPath === '/jwks') {
      return NextResponse.json(await getJwks());
    }

    // Handle Authorization endpoint - redirect to login page
    if (oidcPath === '/auth') {
      const clientId = url.searchParams.get('client_id');
      const redirectUri = url.searchParams.get('redirect_uri');
      const responseType = url.searchParams.get('response_type');
      const scope = url.searchParams.get('scope');
      const state = url.searchParams.get('state');
      const nonce = url.searchParams.get('nonce');
      const codeChallenge = url.searchParams.get('code_challenge');
      const codeChallengeMethod = url.searchParams.get('code_challenge_method');

      // Validate required parameters
      if (!clientId || !redirectUri || !responseType) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: 'Missing required parameters' },
          { status: 400 }
        );
      }

      // Validate client_id
      const expectedClientId = getOidcClientId();
      if (clientId !== expectedClientId) {
        return NextResponse.json(
          { error: 'invalid_client', error_description: 'Unknown client' },
          { status: 400 }
        );
      }

      // Only callback addresses registered for the client (exact match). An
      // unknown one gets an error page here, never a redirect to it.
      if (!isRegisteredRedirectUri(redirectUri)) {
        return new NextResponse(
          renderOidcErrorPage({
            error: 'invalid_request',
            error_description: 'This sign-in request uses a callback address that is not registered for this client.',
          }),
          { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }

      // Validate response_type
      if (responseType !== 'code') {
        return NextResponse.json(
          { error: 'unsupported_response_type', error_description: 'Only code response type is supported' },
          { status: 400 }
        );
      }

      // PKCE: a code_challenge, when sent, must use S256
      const pkce = checkPkceRequest(codeChallenge, codeChallengeMethod);
      if (!pkce.ok) {
        return NextResponse.json(
          { error: 'invalid_request', error_description: pkce.description },
          { status: 400 }
        );
      }

      // Create interaction and store in database
      const interactionId = randomUUID();
      const interactionPayload = {
        params: {
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: responseType,
          scope: scope || 'openid',
          state,
          nonce,
          code_challenge: pkce.challenge,
          code_challenge_method: pkce.method,
        },
        prompt: { name: 'login' },
        uid: interactionId,
      };

      // Store interaction in database
      await db.insert(oidcInteractions).values({
        id: interactionId,
        payload: interactionPayload,
        expiresAt: new Date(Date.now() + 3600 * 1000), // 1 hour
      });

      // Redirect to login page - use NEXTAUTH_URL for production domain
      const baseUrl = process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_API_URL || 'https://firstline.care';
      const loginUrl = new URL('/oidc/login', baseUrl);
      loginUrl.searchParams.set('interaction', interactionId);

      return NextResponse.redirect(loginUrl.toString());
    }

    // Handle Token endpoint
    if (oidcPath === '/token' && req.method === 'POST') {
      // Parse the body
      const contentType = req.headers.get('content-type') || '';
      let body: Record<string, string> = {};

      if (contentType.includes('application/x-www-form-urlencoded')) {
        const text = await req.text();
        body = Object.fromEntries(new URLSearchParams(text));
      } else if (contentType.includes('application/json')) {
        body = await req.json();
      }

      const grantType = body.grant_type;
      const code = body.code;
      const redirectUri = body.redirect_uri;

      // Validate client authentication
      let clientId: string | null = body.client_id || null;
      let clientSecret: string | null = body.client_secret || null;

      // Check Authorization header for Basic auth
      const authHeader = req.headers.get('authorization');
      if (authHeader?.startsWith('Basic ')) {
        // client_secret_basic: "id:secret", each form-encoded; the secret may contain ':'
        try {
          const credentials = atob(authHeader.slice(6));
          const sep = credentials.indexOf(':');
          clientId = sep >= 0 ? decodeURIComponent(credentials.slice(0, sep)) : null;
          clientSecret = sep >= 0 ? decodeURIComponent(credentials.slice(sep + 1)) : null;
        } catch {
          clientId = null;
          clientSecret = null;
        }
      }

      // Validate client credentials
      const expectedClientId = getOidcClientId();
      const expectedClientSecret = process.env.OIDC_ZITADEL_CLIENT_SECRET;

      // Both checks always run; the secret is compared in constant time.
      const clientIdOk = clientId === expectedClientId;
      const clientSecretOk = constantTimeEqual(clientSecret, expectedClientSecret);
      if (!clientIdOk || !clientSecretOk || !clientId) {
        return NextResponse.json(
          { error: 'invalid_client', error_description: 'Invalid client credentials' },
          { status: 401 }
        );
      }

      if (grantType === 'authorization_code') {
        if (!code) {
          return NextResponse.json(
            { error: 'invalid_request', error_description: 'Missing code parameter' },
            { status: 400 }
          );
        }

        // Load the signing key first, so a configuration problem doesn't use up the code
        await getOidcSigningKey();

        // Mark the code used in the same statement that checks it is unused
        // and unexpired: a code is exchanged once.
        const authCode = await consumeAuthorizationCode(code);

        if (!authCode) {
          return NextResponse.json(
            { error: 'invalid_grant', error_description: 'Invalid, expired or already used authorization code' },
            { status: 400 }
          );
        }

        const payload = authCode.payload as any;

        // redirect_uri is required and must equal the address the code was
        // issued for, which must still be a registered callback address
        if (redirectUri !== payload.redirect_uri || !isRegisteredRedirectUri(redirectUri)) {
          return NextResponse.json(
            { error: 'invalid_grant', error_description: 'Redirect URI mismatch' },
            { status: 400 }
          );
        }

        // A code issued for a code_challenge needs the matching code_verifier
        if (!pkceVerifierMatches(payload, body.code_verifier)) {
          return NextResponse.json(
            { error: 'invalid_grant', error_description: 'Invalid code_verifier' },
            { status: 400 }
          );
        }

        // Generate tokens
        const accessToken = randomUUID();
        const idToken = await generateIdToken(payload.accountId, payload.nonce, clientId);

        // Store access token by its hash; the token itself goes only to the client
        await db.insert(oidcAccessTokens).values({
          id: hashAccessToken(accessToken),
          grantId: authCode.grantId,
          payload: {
            accountId: payload.accountId,
            clientId,
            scope: payload.scope,
          },
          expiresAt: new Date(Date.now() + 3600 * 1000), // 1 hour
        });

        return NextResponse.json({
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: 3600,
          id_token: idToken,
          scope: payload.scope,
        });
      }

      return NextResponse.json(
        { error: 'unsupported_grant_type', error_description: 'Grant type not supported' },
        { status: 400 }
      );
    }

    // Handle Userinfo endpoint
    if (oidcPath === '/userinfo') {
      const authHeader = req.headers.get('authorization');
      if (!authHeader?.startsWith('Bearer ')) {
        return NextResponse.json(
          { error: 'invalid_token', error_description: 'Missing or invalid access token' },
          { status: 401 }
        );
      }

      const accessToken = authHeader.slice(7);

      // Look up the access token by its hash
      const tokenResult = await db
        .select()
        .from(oidcAccessTokens)
        .where(eq(oidcAccessTokens.id, hashAccessToken(accessToken)))
        .limit(1);

      if (!tokenResult.length) {
        return NextResponse.json(
          { error: 'invalid_token', error_description: 'Invalid access token' },
          { status: 401 }
        );
      }

      const token = tokenResult[0];

      // Check if expired
      if (new Date(token.expiresAt) < new Date()) {
        return NextResponse.json(
          { error: 'invalid_token', error_description: 'Access token expired' },
          { status: 401 }
        );
      }

      const payload = token.payload as any;

      // Get user info from database
      const { users } = await import('@/db/schema');
      const userResult = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.accountId))
        .limit(1);

      // A temporary test account past its time is answered like an account that isn't there.
      if (!userResult.length || (await testAccountOver(userResult[0]))) {
        return NextResponse.json(
          { error: 'invalid_token', error_description: 'User not found' },
          { status: 401 }
        );
      }

      const user = userResult[0];

      return NextResponse.json({
        sub: user.id,
        email: user.email,
        email_verified: true,
        name: `${user.firstName} ${user.lastName}`,
        given_name: user.firstName,
        family_name: user.lastName,
      });
    }

    // Default: endpoint not found
    return NextResponse.json(
      { error: 'invalid_request', error_description: 'Endpoint not found' },
      { status: 404 }
    );
  } catch (error: unknown) {
    if (error instanceof OidcConfigError) {
      console.error(`OIDC: ${error.message}`);
      return NextResponse.json(
        { error: 'server_error', error_description: 'Admin sign-in is not configured on this server' },
        { status: 503 }
      );
    }

    logOidcError('request', error);

    return NextResponse.json(
      {
        error: 'server_error',
        error_description: 'An internal error occurred',
      },
      { status: 500 }
    );
  }
}

// Generate ID token (JWT) signed with RS256
async function generateIdToken(
  accountId: string,
  nonce: string | null,
  clientId: string
): Promise<string> {
  const jwt = await import('jsonwebtoken');
  const { users } = await import('@/db/schema');

  // Get user info
  const userResult = await db
    .select()
    .from(users)
    .where(eq(users.id, accountId))
    .limit(1);

  // A temporary test account past its time is answered like an account that isn't there.
  if (!userResult.length || (await testAccountOver(userResult[0]))) {
    throw new Error('User not found');
  }

  const user = userResult[0];
  // Must match the provider's issuer (lib/oidc-provider.ts getIssuerUrl) so
  // self-hosted installs on their own domain issue tokens Zitadel will accept.
  const issuerBase = process.env.OIDC_ISSUER_URL
    || (process.env.NODE_ENV === 'production' ? 'https://firstline.care' : 'http://localhost:3000');
  const issuer = `${issuerBase}/api/oidc`;

  // The persistent signing key and its id (published at /jwks)
  const { privateKeyPem, kid } = await getOidcSigningKey();

  const payload: any = {
    iss: issuer,
    sub: user.id,
    aud: clientId,
    exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour
    iat: Math.floor(Date.now() / 1000),
    email: user.email,
    email_verified: true,
    name: `${user.firstName} ${user.lastName}`,
    given_name: user.firstName,
    family_name: user.lastName,
  };

  if (nonce) {
    payload.nonce = nonce;
  }

  // Sign with RS256 using the persistent RSA private key
  return jwt.default.sign(payload, privateKeyPem, {
    algorithm: 'RS256',
    header: { alg: 'RS256', typ: 'JWT', kid },
  });
}

export async function GET(req: NextRequest) {
  return handleOidcRequest(req);
}

export async function POST(req: NextRequest) {
  return handleOidcRequest(req);
}
