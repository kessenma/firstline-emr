// packages/shared/src/2fa/types.ts
// Shared 2FA types used by both web and mobile

/**
 * Second steps offered at sign-in. "recovery": the account has an unused
 * backup code or an administrator's temporary code (./recovery.ts).
 */
export type TwoFactorMethod = "passkey" | "totp" | "telegram" | "recovery";

/** POST /api/auth/2fa/telegram/start */
export interface TelegramApprovalStarted {
  confirmationId: string;
  /** Shown on the sign-in screen; the person taps it in Telegram. */
  matchNumber: number;
  expiresAt: string;
}

/** POST /api/auth/2fa/telegram/status */
export interface TelegramApprovalStatus {
  status: "pending" | "approved" | "denied" | "expired" | "cancelled" | "used";
  /** When denied: "wrong_number" or "not_me". */
  reason?: string | null;
  /** Only with "approved", once: finish sign-in with it like a passkey token. */
  token?: string;
}

export type TwoFactorStatus = null | "setup_pending" | "active";

export interface TwoFactorStatusResponse {
  hasPasskey: boolean;
  hasTotp: boolean;
  twoFactorStatus: TwoFactorStatus;
  graceDeadline?: string; // ISO date string
}

export interface TwoFactorLoginChallenge {
  requires2FA: true;
  loginToken: string;
  methods: TwoFactorMethod[];
}

export interface TwoFactorVerifyRequest {
  loginToken: string;
  totpCode?: string;
  passkeyToken?: string;
  /** A backup code or an administrator's temporary code. */
  recoveryCode?: string;
}

export interface TwoFactorVerifyResponse {
  verified: boolean;
  token?: string; // Short-lived JWT for completing login
  error?: string;
}

export interface TotpSetupResponse {
  qrCodeDataUrl: string;
  manualEntryKey: string;
  setupToken: string; // JWT containing encrypted secret for stateless signup flow
}

/**
 * POST /api/auth/totp/setup. An existing account needs its own session (web
 * cookie or Bearer token) or `registrationToken`; an email without an account
 * (signup) needs neither.
 */
export interface TotpSetupRequest {
  /** Signup: the new account's email. Signed in: may be left out. */
  email?: string;
  /** The second-step setup token from signup or a password sign-in. */
  registrationToken?: string;
}

export interface TotpVerifySetupRequest {
  code: string;
  setupToken?: string; // From /api/auth/totp/setup; names the account
  /** Same rule as TotpSetupRequest: needed without a session. */
  registrationToken?: string;
  userId?: string; // Older profile clients; only for the signed-in account
}

/** DELETE /api/auth/totp (signed in): a current code or the password. */
export interface TotpRemoveRequest {
  code?: string;
  password?: string;
}

export interface TotpRemoveResponse {
  removed?: boolean;
  error?: string;
}

export interface TotpVerifySetupResponse {
  verified: boolean;
  totpCredentialData?: {
    encryptedSecret: string;
    encryptionIv: string;
    encryptionTag: string;
  };
  error?: string;
}
