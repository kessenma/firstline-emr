// apps/mobile/src/utils/recoverySignIn.ts
//
// Sign-in with a recovery code (LoginScreen's second step): a backup code the person made in
// their profile, or the temporary code an administrator gave them after a reset. The server
// offers it as the method 'recovery' (POST /api/auth/mobile-login) and takes the code as
// `recoveryCode` on /api/auth/mobile-login/verify-2fa. Pure, so the wording can be tested.

import {
  RECOVERY_CODE_LENGTH,
  formatSetUpBy,
  type RecoveryCodeSignIn,
} from '@firstline/shared/2fa';

/** Where the authenticator is set up on the phone (the home screen's notice opens it too). */
const SETUP_PATH = 'Profile → Security → Manage 2FA → Authenticator App.';

/** Shown when the account has no recovery code to use. */
export const LOST_PHONE_LINE = 'Lost your phone? Ask an administrator to reset your two-factor sign-in.';

/** Shown above the field when a temporary code from an administrator is the only way in. */
export const ADMIN_CODE_PROMPT = 'Enter the temporary code your administrator gave you.';

/** Shown above the field when the account has other second steps too. */
export const RECOVERY_CODE_PROMPT = 'Enter a backup code, or a temporary code from your administrator.';

export interface RecoveryStep {
  /** The account has an unused backup code or a temporary code waiting. */
  offered: boolean;
  /** No other second step can be used here: show the field straight away. */
  openAtOnce: boolean;
  /** The line above the field. */
  prompt: string;
}

/**
 * How the sign-in screen offers a recovery code. `passkeyUsable` is false when this phone or
 * server can't do passkeys (the passkey button is hidden then).
 */
export function recoveryStep(
  methods: readonly string[],
  opts: { passkeyUsable: boolean },
): RecoveryStep {
  const offered = methods.includes('recovery');
  const others = methods.filter(
    (m) => m === 'totp' || m === 'telegram' || (m === 'passkey' && opts.passkeyUsable),
  );
  const onlyRecovery = offered && methods.every((m) => m === 'recovery');
  return {
    offered,
    openAtOnce: offered && others.length === 0,
    prompt: onlyRecovery ? ADMIN_CODE_PROMPT : RECOVERY_CODE_PROMPT,
  };
}

/** What the field keeps while typing: capitals, digits, dashes and spaces, not too long. */
export function tidyRecoveryInput(text: string): string {
  return String(text ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .slice(0, RECOVERY_CODE_LENGTH + 4);
}

export interface RecoveryNotice {
  title: string;
  description?: string;
  variant: 'info' | 'default';
  duration: number;
}

function isRecoverySignIn(value: unknown): value is RecoveryCodeSignIn {
  const v = value as Partial<RecoveryCodeSignIn> | null | undefined;
  return (
    !!v &&
    (v.kind === 'backup' || v.kind === 'admin_reset') &&
    typeof v.remaining === 'number' &&
    typeof v.setUpAgain === 'boolean'
  );
}

/** "2 backup codes left", "1 backup code left", "No backup codes left". */
export function backupCodesLeftText(n: number): string {
  if (n <= 0) return 'No backup codes left';
  return `${n} backup code${n === 1 ? '' : 's'} left`;
}

/**
 * What to tell the person after a recovery code sign-in (the `recovery` part of verify-2fa's
 * answer), or null when there is nothing to say. After a backup code the server asks to set up
 * the authenticator again within SET_UP_AGAIN_DAYS (`setUpBy`), or now when those days are over.
 */
export function recoverySignInNotice(
  recovery: unknown,
  formatDate: (iso: string) => string = formatSetUpBy,
): RecoveryNotice | null {
  if (!isRecoverySignIn(recovery)) return null;
  const fewLeft = recovery.kind === 'backup' && recovery.remaining <= 2;
  if (recovery.setUpAgain && recovery.kind === 'backup') {
    const setUpBy = typeof recovery.setUpBy === 'string' ? recovery.setUpBy : null;
    return {
      title: setUpBy
        ? `Set up your authenticator app again by ${formatDate(setUpBy)}.`
        : 'Set up your authenticator app again to go on.',
      description: fewLeft
        ? `${backupCodesLeftText(recovery.remaining)}. ${SETUP_PATH}`
        : SETUP_PATH,
      variant: 'info',
      duration: 12000,
    };
  }
  if (recovery.setUpAgain) {
    return {
      title: 'Set up your authenticator app again.',
      description: SETUP_PATH,
      variant: 'info',
      duration: 12000,
    };
  }
  if (fewLeft) {
    return {
      title: `${backupCodesLeftText(recovery.remaining)}. Make a new set in your profile.`,
      variant: 'default',
      duration: 8000,
    };
  }
  return null;
}
