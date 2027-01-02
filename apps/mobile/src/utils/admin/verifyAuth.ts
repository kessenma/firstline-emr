// apps/mobile/src/utils/admin/verifyAuth.ts
//
// Verify Auth Migration on the phone: the 2FA code and Zitadel checks now run in the app
// (POST /api/auth/verify/totp, GET /api/auth/verify/zitadel), with the web tool's own words
// (components/verify-auth/VerifyAuthPanel.tsx). The passkey check stays a browser link:
// passkeys don't work in the app for this test.

import { digitsOnly } from '../numberTyping';
export type CheckState = 'idle' | 'running' | 'ok' | 'fail';

export interface TotpCheckAnswer {
  ok: boolean;
  error?: string;
  keyMismatch?: boolean;
}

export interface ZitadelCheckAnswer {
  reachable: boolean;
  domain: string;
  issuer?: string | null;
  issuerMatches?: boolean;
  jwksReachable?: boolean;
  status?: number;
  error?: string;
}

/** A code is six digits; anything else typed is dropped, as on the web. Arabic-Indic digits
 *  count (digitsOnly reads them as 0-9). */
export function cleanTotpCode(typed: string): string {
  return digitsOnly(typed).slice(0, 6);
}

export function canCheckTotp(email: string, code: string): boolean {
  return email.trim().length > 0 && /^\d{6}$/.test(code);
}

export function totpResult(answer: TotpCheckAnswer): { state: CheckState; message: string } {
  if (answer.ok) {
    return {
      state: 'ok',
      message: '2FA secret decrypted and the code validated — TOTP_ENCRYPTION_KEY matches. 2FA survived.',
    };
  }
  return { state: 'fail', message: answer.error || '2FA check failed.' };
}

export function zitadelResult(answer: ZitadelCheckAnswer): { state: CheckState; message: string } {
  if (answer.reachable && answer.issuerMatches) {
    return {
      state: 'ok',
      message: `Zitadel is up at ${answer.domain} and issuing tokens for the right domain${
        answer.jwksReachable ? ' (JWKS reachable)' : ''
      }. Its database restored and the masterkey is valid.`,
    };
  }
  if (answer.reachable) {
    return {
      state: 'fail',
      message: `Zitadel responded but its issuer is "${answer.issuer}", not "https://${answer.domain}". The external domain likely changed — redirects and passkeys will break.`,
    };
  }
  return { state: 'fail', message: answer.error || `Zitadel at ${answer.domain} is unreachable.` };
}

/** The state word shown next to each check: never colour alone. */
export function checkStateWord(state: CheckState): string {
  return { idle: 'Not run', running: 'Checking…', ok: 'Passed', fail: 'Failed' }[state];
}
