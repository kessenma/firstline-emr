// utils/passkeyRegistrationRequest.ts
// Headers and bodies for /api/auth/webauthn/register/options and /verify.
//
// The server adds a passkey to an existing account only for that account's
// own session (the Bearer token) or with the registration token signup hands
// out; an email without an account gets the credential back unsaved.

export interface PasskeyRegistrationOptions {
  /** The account's own id (Profile, or the account signup just created). */
  userId?: string;
  /** `passkeyRegistrationToken` from the signup reply. */
  registrationToken?: string;
}

export function passkeyRegistrationHeaders(
  authToken: string | null | undefined,
): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
  };
}

export function passkeyOptionsBody(
  email: string,
  { userId, registrationToken }: PasskeyRegistrationOptions = {},
): string {
  return JSON.stringify({ email, userId, registrationToken });
}

export function passkeyVerifyBody(
  credential: unknown,
  challengeToken: string | undefined,
  deviceName: string,
  { userId, registrationToken }: PasskeyRegistrationOptions = {},
): string {
  return JSON.stringify({
    credential,
    userId,
    deviceName,
    challengeToken, // signed challenge from the options step (no cookies here)
    registrationToken,
  });
}
