// apps/mobile/src/utils/changePassword.ts
// Signed-in password change from the profile screen
// (POST /api/user/change-password, rules in @firstline/shared/user).
//
// The server ends every session the account has, including the token this
// phone sent; it answers with a new session token for this phone, which is
// stored so the phone stays signed in. An older server without the route
// answers 404: the sheet then says the server can't do it yet.

import {
  CHANGE_PASSWORD_PATH,
  type ChangePasswordResponse,
} from '@firstline/shared/user';

export interface ChangePasswordResult {
  ok: boolean;
  message: string;
  /** This phone's new session token (only when ok). */
  authToken?: string;
}

export interface ChangePasswordDeps {
  fetchImpl?: typeof fetch;
}

/**
 * Send the change. `apiBase` is the server's API base (ends in /api);
 * `authToken` is this phone's current session token.
 */
export async function requestPasswordChange(
  apiBase: string,
  authToken: string,
  input: { currentPassword: string; newPassword: string },
  deps: ChangePasswordDeps = {},
): Promise<ChangePasswordResult> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${apiBase.replace(/\/+$/, '')}${CHANGE_PASSWORD_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        currentPassword: input.currentPassword,
        newPassword: input.newPassword,
      }),
    });
  } catch {
    return { ok: false, message: 'No connection to the server. Try again when you are online.' };
  }

  if (res.status === 404) {
    return {
      ok: false,
      message:
        "This server can't change passwords from the app yet. Use Forgot Password on the sign-in screen.",
    };
  }
  if (res.status === 401) {
    return { ok: false, message: 'Your session has ended. Sign in again, then try once more.' };
  }

  let body: Partial<ChangePasswordResponse> | null = null;
  try {
    body = (await res.json()) as Partial<ChangePasswordResponse>;
  } catch {
    body = null;
  }
  if (!res.ok || !body?.ok) {
    return { ok: false, message: body?.message || 'Could not change the password. Try again.' };
  }
  return {
    ok: true,
    message: body.message || 'Password changed.',
    authToken: typeof body.authToken === 'string' && body.authToken ? body.authToken : undefined,
  };
}
