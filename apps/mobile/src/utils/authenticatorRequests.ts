// apps/mobile/src/utils/authenticatorRequests.ts
// Requests of the profile's authenticator sheet (TotpManagementSheet).
//
// Every call acts on the signed-in account and carries this phone's session
// token (Bearer): the server answers status and test only for that account,
// sets up an authenticator only for it, and removes one only with a current
// code or the password. A demo server refuses setup and removal with its
// "not available" answer, which is shown as it is.
// Pure (no React Native imports).

import { demoBlockedMessage } from './demoBlocked';

export const AUTHENTICATOR_PATHS = {
  status: '/api/auth/2fa/status',
  setup: '/api/auth/totp/setup',
  verifySetup: '/api/auth/totp/verify-setup',
  test: '/api/auth/totp/test',
  remove: '/api/auth/totp',
} as const;

export const NO_CONNECTION_MESSAGE = 'No connection to the server. Try again when you are online.';
export const SESSION_ENDED_MESSAGE = 'Your session has ended. Sign in again, then try once more.';
export const REMOVE_NOT_SUPPORTED_MESSAGE =
  "This server can't remove the authenticator from the app yet. Use the web app.";

/** `baseUrl` is the server's address without `/api` (API_CONFIG.current.BASE_URL). */
export function authenticatorUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`;
}

export function authenticatorHeaders(authToken: string | null | undefined): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
  };
}

/**
 * The text to show for a refused request: the demo's note, the server's own
 * `error`, a signed-out note for 401, otherwise `fallback`.
 */
export function authenticatorErrorMessage(status: number, body: unknown, fallback: string): string {
  const demo = demoBlockedMessage(status, body);
  if (demo) return demo;
  const error = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
  if (typeof error === 'string' && error.trim()) return error;
  if (status === 401) return SESSION_ENDED_MESSAGE;
  return fallback;
}

/** How the person confirms the removal. */
export type RemovalProof = { code: string } | { password: string };

export type RemovalResult = { ok: true } | { ok: false; message: string };

export interface AuthenticatorDeps {
  fetchImpl?: typeof fetch;
}

/** DELETE /api/auth/totp with a current code or the password. */
export async function removeAuthenticator(
  baseUrl: string,
  authToken: string | null | undefined,
  proof: RemovalProof,
  deps: AuthenticatorDeps = {},
): Promise<RemovalResult> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(authenticatorUrl(baseUrl, AUTHENTICATOR_PATHS.remove), {
      method: 'DELETE',
      headers: authenticatorHeaders(authToken),
      body: JSON.stringify('code' in proof ? { code: proof.code } : { password: proof.password }),
    });
  } catch {
    return { ok: false, message: NO_CONNECTION_MESSAGE };
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (res.ok && body && typeof body === 'object' && (body as { removed?: unknown }).removed === true) {
    return { ok: true };
  }
  // An older server has no such route (Next answers 404 or 405 without our JSON)
  const hasError = !!body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string';
  if ((res.status === 404 || res.status === 405) && !hasError) {
    return { ok: false, message: REMOVE_NOT_SUPPORTED_MESSAGE };
  }
  return {
    ok: false,
    message: authenticatorErrorMessage(res.status, body, 'Could not remove the authenticator app. Try again.'),
  };
}
