import { isDemoSetup, type DemoRole } from '@firstline/shared/demo';
import type { PublicOrgProfile } from '@firstline/shared/org';
import { storageUtils } from '../utils/storage';
import { DEMO_UNAVAILABLE_MESSAGE } from '../utils/demoBlocked';
import { TokenStorage } from './TokenStorage';
import { demoVisitorId, keepDemoVisitorId } from './demoVisitor';
import { appTooOld } from './appTooOld';
import {
  APP_TOO_OLD_SENTENCE,
  demoEntryDataShape,
  isAppTooOldAnswer,
  signInDataShape,
} from '../utils/dataShape';
import { pushNotificationService } from './PushNotificationService';
import type { SessionUser } from '../types/session';
import type { DemoEntryRequest } from '../utils/demoWizard';
import { isClinician, isTriage } from '@firstline/shared/user';
import { errorForLog, lastFour, serverAnswerError } from '../utils/logSafe';

interface LoginCredentials {
  email: string;
  password: string;
}

/** For the log: which of the sign-in answers came back, never the answer itself. */
function signInAnswerKind(answer: { success?: unknown; requires2FA?: unknown; requires2FASetup?: unknown } | null): string {
  if (answer?.success) return 'signed in';
  if (answer?.requires2FA) return 'second step asked';
  if (answer?.requires2FASetup) return 'second-step setup asked';
  return 'refused';
}

interface LoginResponse {
  success: boolean;
  user?: SessionUser;
  error?: string;
  // 2FA fields
  requires2FA?: boolean;
  requires2FASetup?: boolean;
  loginToken?: string;
  methods?: string[];
  /**
   * The server answered that this app is too old for it (utils/dataShape.ts). The full
   * screen says so (services/appTooOld.ts is told here); the caller shows no error of its own.
   */
  appTooOld?: boolean;
}

/** Why entering the demo failed (POST /api/demo/session). */
export type DemoSessionFailure =
  /** 404: this server isn't a demo. */
  | 'not_demo'
  /** 429: too many tries from this address. */
  | 'rate_limited'
  /** No answer within the time allowed, or no connection. */
  | 'network'
  /** Anything else: a role the demo doesn't offer, a server error, an unusable answer. */
  | 'refused'
  /** 410, to "pick up where I left off": the account this phone's visitor id used is gone. */
  | 'gone'
  /** The server's data shape number is higher than this app's. */
  | 'app_too_old';

export interface DemoSessionResponse extends LoginResponse {
  reason?: DemoSessionFailure;
  /**
   * The server's own sentence, when its answer carried one. The entry wizard shows it as it
   * is (utils/demoWizard.ts, entryProblem); `error` stays what the two buttons show.
   */
  serverError?: string;
}

// Entering may reset the demo's data first, so allow longer than a normal request
// (docs/features/demo-mode-contract.md, section 2).
const DEMO_SESSION_TIMEOUT_MS = 20_000;
const DEMO_RATE_LIMITED_MESSAGE = 'Too many tries. Wait a minute.';
const DEMO_UNREACHABLE_MESSAGE = "Couldn't reach the demo. Check your connection and try again.";

/**
 * The fields of an entry request, and only those the server's entry reads
 * (apps/web/lib/demo/entryChoice.ts): `resume` alone; or `role` with `adminRights` and, for a
 * kind that has names, `specialty`; or `role` alone, as before the entry asked questions. Any of
 * them may carry `setup` ("Surgical missions or telehealth?", org-modules D14) when the server
 * asked it. Anything else a caller hands in is not sent.
 */
export function demoEntryFields(wanted: DemoRole | DemoEntryRequest | undefined): Record<string, unknown> {
  if (!wanted) return {};
  if (typeof wanted === 'string') return { role: wanted };
  if ('resume' in wanted) return wanted.resume === true ? { resume: true } : {};
  if (typeof wanted.role !== 'string' || typeof wanted.adminRights !== 'boolean') return {};
  return {
    role: wanted.role,
    adminRights: wanted.adminRights,
    ...(typeof wanted.specialty === 'string' ? { specialty: wanted.specialty } : {}),
    ...(isDemoSetup(wanted.setup) ? { setup: wanted.setup } : {}),
  };
}

export class AuthService {
  private baseUrl: string;
  private currentUser: SessionUser | null = null;
  private sessionCookie: string | null = null;

  constructor(baseUrl: string = 'http://localhost:3000') {
    this.baseUrl = baseUrl;
  }

  getCurrentUser(): SessionUser | null {
    return this.currentUser;
  }

  /** AuthContext (the owner of the signed-in user) keeps this copy in step. */
  setCurrentUser(user: SessionUser | null): void {
    this.currentUser = user;
  }

  /**
   * Login with email and password via mobile auth API
   */
  async login(credentials: LoginCredentials): Promise<LoginResponse> {
    try {
      console.log('📱 Mobile login attempt');
      console.log('Base URL:', this.baseUrl);

      const loginUrl = `${this.baseUrl}/api/auth/mobile-login`;
      console.log('Mobile auth URL:', loginUrl);

      // Add timeout to detect network issues
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

      let loginResponse;
      try {
        loginResponse = await fetch(loginUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: credentials.email.toLowerCase().trim(),
            password: credentials.password,
            ...signInDataShape(),
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
      } catch (fetchError) {
        clearTimeout(timeoutId);
        console.error('❌ Network fetch error:', errorForLog(fetchError));
        console.error(
          '❌ Error name:',
          fetchError instanceof Error ? fetchError.name : 'Unknown',
        );
        console.error(
          '❌ Error message:',
          errorForLog(fetchError),
        );

        // Provide more specific error messages
        if (fetchError instanceof Error) {
          if (fetchError.name === 'AbortError') {
            throw new Error(
              'Connection timeout - please check your internet connection',
            );
          } else if (fetchError.message === 'Network request failed') {
            throw new Error(
              'Network error - cannot reach server. Please check:\n1. Internet connection\n2. VPN settings\n3. Server is accessible',
            );
          }
        }
        throw fetchError;
      }

      console.log('Mobile auth response status:', loginResponse.status);

      if (!loginResponse.ok) {
        const errorData = await loginResponse
          .json()
          .catch(() => ({ error: 'Login failed' }));
        if (isAppTooOldAnswer(loginResponse.status, errorData)) return this.tooOld();
        throw serverAnswerError(errorData.error || 'Login failed', loginResponse.status);
      }

      const responseData = await loginResponse.json();
      console.log('Mobile auth answer:', signInAnswerKind(responseData));

      if (!responseData.success) {
        // Check for 2FA requirement (not an error, just needs additional step)
        if (responseData.requires2FA) {
          return {
            success: false,
            requires2FA: true,
            loginToken: responseData.loginToken,
            methods: responseData.methods,
          };
        }
        if (responseData.requires2FASetup) {
          return {
            success: false,
            requires2FASetup: true,
            error: responseData.error || 'Two-factor authentication setup is required.',
          };
        }
        throw serverAnswerError(responseData.error || 'Login failed', loginResponse.status);
      }

      const user = this.storeSignIn(responseData);

      console.log('✅ Mobile login successful, user:', lastFour(user.id));

      return {
        success: true,
        user,
      };
    } catch (error) {
      console.error('❌ Mobile login error:', errorForLog(error));
      console.error(
        '❌ Error type:',
        error instanceof Error ? error.constructor.name : typeof error,
      );

      // TODO: Implement offline login with PowerSync when ready
      // For now, only online authentication is supported

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Login failed',
      };
    }
  }

  /**
   * Login with passkey token (from WebAuthn authentication)
   */
  async loginWithPasskeyToken(
    passkeyToken: string,
    email: string,
  ): Promise<LoginResponse> {
    try {
      console.log('📱 Mobile passkey login attempt');
      console.log('Base URL:', this.baseUrl);

      const loginUrl = `${this.baseUrl}/api/auth/mobile-login`;
      console.log('Mobile auth URL:', loginUrl);

      // Add timeout to detect network issues
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);

      let loginResponse;
      try {
        loginResponse = await fetch(loginUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: email.toLowerCase().trim(),
            passkeyToken,
            ...signInDataShape(),
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
      } catch (fetchError) {
        clearTimeout(timeoutId);
        console.error('❌ Network fetch error:', errorForLog(fetchError));

        if (fetchError instanceof Error) {
          if (fetchError.name === 'AbortError') {
            throw new Error(
              'Connection timeout - please check your internet connection',
            );
          } else if (fetchError.message === 'Network request failed') {
            throw new Error(
              'Network error - cannot reach server. Please check your connection.',
            );
          }
        }
        throw fetchError;
      }

      console.log('Mobile auth response status:', loginResponse.status);

      if (!loginResponse.ok) {
        const errorData = await loginResponse
          .json()
          .catch(() => ({ error: 'Passkey login failed' }));
        if (isAppTooOldAnswer(loginResponse.status, errorData)) return this.tooOld();
        throw serverAnswerError(errorData.error || 'Passkey login failed', loginResponse.status);
      }

      const responseData = await loginResponse.json();
      console.log('Mobile auth answer:', signInAnswerKind(responseData));

      if (!responseData.success) {
        throw serverAnswerError(responseData.error || 'Passkey login failed', loginResponse.status);
      }

      const user = this.storeSignIn(responseData);

      console.log('✅ Mobile passkey login successful, user:', lastFour(user.id));

      return {
        success: true,
        user,
      };
    } catch (error) {
      console.error('❌ Mobile passkey login error:', errorForLog(error));

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Passkey login failed',
      };
    }
  }

  /**
   * The server said this app is too old for it: remember which server said so (App.tsx then
   * shows the one full screen) and answer the caller without an error text of its own.
   */
  private tooOld(): LoginResponse {
    appTooOld.saidBy(this.baseUrl);
    return { success: false, appTooOld: true, error: APP_TOO_OLD_SENTENCE };
  }

  /**
   * The second step of a two-step sign-in: POST /api/auth/mobile-login/verify-2fa with the
   * login token and the proof (a code, or a passkey or Telegram approval token), and this
   * app's data shape number. Returns the HTTP status and the parsed body; a "too old" answer
   * is remembered here like in the first step.
   */
  async verifyTwoFactor(
    loginToken: string,
    proof: { totpCode?: string; passkeyToken?: string },
  ): Promise<{ status: number; data: any; appTooOld: boolean }> {
    const res = await fetch(`${this.baseUrl}/api/auth/mobile-login/verify-2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginToken, ...proof, ...signInDataShape() }),
    });
    const data = await res.json().catch(() => ({}));
    const tooOld = isAppTooOldAnswer(res.status, data);
    if (tooOld) appTooOld.saidBy(this.baseUrl);
    return { status: res.status, data, appTooOld: tooOld };
  }

  /**
   * Keep a successful sign-in answer: `{ success: true, authToken, powerSyncToken, user }`
   * from /api/auth/mobile-login. Password, passkey and demo sign-ins all end here.
   * Throws when the answer has no token or can't be stored.
   */
  private storeSignIn(responseData: any): SessionUser {
    // Extract both tokens from response
    const authToken = responseData.authToken || responseData.token; // Fallback for backward compatibility
    const powerSyncToken = responseData.powerSyncToken;

    if (!authToken) {
      throw new Error('No authentication token received from server');
    }

    // Store user data (without tokens for security)
    const user: SessionUser = {
      ...responseData.user,
      // Don't store tokens in user object - use TokenStorage instead
    };

    // Store tokens separately using new TokenStorage
    try {
      console.log('📦 Storing authentication tokens...');

      // Store long-lived auth token (30 days) for API calls
      TokenStorage.setAuthToken(authToken);
      console.log('✅ Auth token stored (30-day expiry)');

      // Store short-lived PowerSync token (24 hours) if available
      // IMPORTANT: Only store the powerSyncToken if it was explicitly provided.
      // The authToken cannot be used as a fallback because it lacks the 'kid' header
      // and 'aud' claim that PowerSync requires for JWT validation.
      if (powerSyncToken) {
        TokenStorage.setPowerSyncToken(powerSyncToken);
        console.log('✅ PowerSync token stored (24-hour expiry)');
      } else {
        console.log(
          'ℹ️ No PowerSync token received (user may not be authorized yet)',
        );
        // Clear any stale PowerSync token that might exist
        TokenStorage.clearPowerSyncToken();
      }

      TokenStorage.setUser(user);
      this.currentUser = user;

      console.log('✅ User data saved to secure storage');
      console.log('👤 User:', lastFour(user.id));
      console.log('🔐 Auth token length:', authToken.length);
      if (powerSyncToken) {
        console.log('🔐 PowerSync token length:', powerSyncToken.length);
      }
    } catch (storageError) {
      console.error('❌ Failed to save tokens to storage:', errorForLog(storageError));
      throw new Error('Failed to save authentication data');
    }

    return user;
  }

  /**
   * Enter the demo: POST /api/demo/session (docs/features/demo-mode-contract.md, section 2).
   * No password. A demo server answers with the same body as a password sign-in, which is
   * stored the same way; any other server answers 404. Never throws.
   *
   * The visitor id this phone keeps for the server goes along, so the visitor gets their own
   * demo account back; the id the server answers with is kept for next time
   * (docs/features/demo-per-visitor.md).
   *
   * This app's data shape number goes along only when the server's profile
   * (`serverProfile`) carries the number: a demo from before the number refuses a field it
   * does not know. A demo that answers "too old" to a request without the number knows the
   * field, so the request goes once more with it; a second "too old" stands
   * (utils/dataShape.ts).
   */
  async demoSession(
    /**
     * A role word alone, as the two buttons send it (nothing: the server's default), or what
     * the entry wizard asks for: the choices made (`role`, `adminRights`, `specialty`), or
     * `resume` alone. Nothing else of it is sent.
     */
    wanted?: DemoRole | DemoEntryRequest,
    /** The profile of the server being entered, as the caller holds it. */
    serverProfile?: PublicOrgProfile | null,
  ): Promise<DemoSessionResponse> {
    const visitor = demoVisitorId(this.baseUrl);
    const stated = demoEntryDataShape(serverProfile);
    const asked = demoEntryFields(wanted);

    const send = async (shape: { dataShape?: number }): Promise<Response | null> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), DEMO_SESSION_TIMEOUT_MS);
      try {
        return await fetch(`${this.baseUrl}/api/demo/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          // `role` is optional: the server enters as the first role it offers.
          body: JSON.stringify({
            ...asked,
            ...(visitor ? { visitor } : {}),
            ...shape,
          }),
          signal: controller.signal,
        });
      } catch (fetchError) {
        console.warn(
          '[Demo] Could not reach the demo:',
          fetchError instanceof Error ? fetchError.name : 'unknown error',
        );
        return null;
      } finally {
        clearTimeout(timeoutId);
      }
    };

    let response = await send(stated);
    if (!response) return { success: false, reason: 'network', error: DEMO_UNREACHABLE_MESSAGE };

    if (response.status === 404) {
      return { success: false, reason: 'not_demo', error: DEMO_UNAVAILABLE_MESSAGE };
    }

    let data = await response.json().catch(() => null);
    if (isAppTooOldAnswer(response.status, data) && stated.dataShape === undefined) {
      // Said to a request that stated no number: say it, once.
      response = await send(signInDataShape());
      if (!response) return { success: false, reason: 'network', error: DEMO_UNREACHABLE_MESSAGE };
      data = await response.json().catch(() => null);
    }
    if (isAppTooOldAnswer(response.status, data)) {
      appTooOld.saidBy(this.baseUrl);
      return { success: false, reason: 'app_too_old', appTooOld: true, error: APP_TOO_OLD_SENTENCE };
    }
    const serverText =
      data && typeof data.error === 'string' && data.error.trim() ? data.error : null;

    // The server words its refusals for a visitor (400, 410, 429, 503). A 500 is a failure it
    // did not expect and did not word for anyone: the wizard then shows its own last sentence.
    const worded = response.status < 500 || response.status === 503;
    const said = serverText && worded ? { serverError: serverText } : {};

    if (response.status === 429) {
      return {
        success: false,
        reason: 'rate_limited',
        error: serverText ?? DEMO_RATE_LIMITED_MESSAGE,
        ...said,
      };
    }

    if (response.status === 410) {
      // "Pick up where I left off", and the account is gone: the wizard asks its questions.
      return { success: false, reason: 'gone', error: serverText ?? DEMO_UNAVAILABLE_MESSAGE, ...said };
    }

    if (!response.ok || !data || data.success !== true || !data.user) {
      console.warn('[Demo] Entering the demo was refused:', response.status);
      return {
        success: false,
        reason: 'refused',
        // A 400 says which role isn't offered; a server error says nothing a visitor can use.
        error: response.status === 400 && serverText ? serverText : DEMO_UNAVAILABLE_MESSAGE,
        ...said,
      };
    }

    keepDemoVisitorId(this.baseUrl, data.visitor);
    try {
      const user = this.storeSignIn(data);
      console.log('✅ Entered the demo, user:', lastFour(user.id));
      return { success: true, user };
    } catch (storeError) {
      console.error('[Demo] Could not keep the demo session:', errorForLog(storeError));
      return { success: false, reason: 'refused', error: DEMO_UNAVAILABLE_MESSAGE };
    }
  }

  /**
   * Logout
   */
  async logout(): Promise<void> {
    try {
      // Clear local session
      this.currentUser = null;

      // Reset push notification service so it re-registers for the next user
      pushNotificationService.reset();
      console.log('✅ Push notification service reset');

      // Clear all authentication data from secure storage
      try {
        TokenStorage.clearAll();
        // The tokens leave the Keychain/Keystore before sign-out goes on.
        await TokenStorage.flush();
        console.log('✅ All authentication data cleared from secure storage');
      } catch (storageError) {
        console.error('❌ Failed to clear secure storage:', errorForLog(storageError));
      }

      // Also clear legacy storage for backward compatibility
      try {
        storageUtils.clearAuth();
        console.log('✅ Legacy storage cleared');
      } catch (storageError) {
        console.error('❌ Failed to clear legacy storage:', errorForLog(storageError));
      }

      console.log('Logged out successfully');
    } catch (error) {
      console.error('Logout error:', errorForLog(error));
      // Still clear local session even if something fails
      this.currentUser = null;

      try {
        storageUtils.clearAuth();
      } catch (storageError) {
        console.error('Failed to clear MMKV:', errorForLog(storageError));
      }
    }
  }

  /**
   * Check if user has valid stored session
   */
  async checkStoredSession(): Promise<SessionUser | null> {
    try {
      console.log('🔍 Checking stored session...');

      // Get auth token from secure storage
      const authToken = TokenStorage.getAuthToken();

      if (!authToken) {
        console.log('❌ No valid auth token found');
        return null;
      }

      // Get user data
      const storedUser = TokenStorage.getUser();

      if (!storedUser) {
        console.log('❌ No user data found');
        TokenStorage.clearAll(); // Clean up orphaned token
        return null;
      }

      console.log('✅ Valid session found, user:', lastFour(storedUser.id));
      console.log('📅 Auth token:', TokenStorage.getTokenExpiryInfo('auth'));
      console.log(
        '📅 PowerSync token:',
        TokenStorage.getTokenExpiryInfo('powersync'),
      );

      this.currentUser = storedUser;
      return storedUser;
    } catch (error) {
      console.error('❌ Error checking stored session:', errorForLog(error));
      return null;
    }
  }

  /**
   * Restore session from MMKV storage
   * Checks if stored user data is valid and not expired
   */
  async restoreSession(): Promise<LoginResponse> {
    try {
      console.log('🔄 Attempting to restore session from storage...');

      // Get auth token from secure storage
      const authToken = TokenStorage.getAuthToken();

      if (!authToken) {
        console.log('❌ No valid auth token found');
        return { success: false, error: 'No stored session' };
      }

      // Get user data
      const storedUser = TokenStorage.getUser();

      if (!storedUser) {
        console.log('❌ No stored user data found');
        TokenStorage.clearAll();
        return { success: false, error: 'No user data in stored session' };
      }

      console.log('✅ Found stored user:', lastFour(storedUser.id));
      console.log('📅 Auth token:', TokenStorage.getTokenExpiryInfo('auth'));
      console.log(
        '📅 PowerSync token:',
        TokenStorage.getTokenExpiryInfo('powersync'),
      );

      // Check if PowerSync token needs refresh
      if (TokenStorage.needsPowerSyncRefresh()) {
        console.log('⚠️ PowerSync token needs refresh');
        // TODO: Implement token refresh service
        // For now, continue with existing token
      }

      // Session is valid
      console.log('✅ Session restored successfully');
      this.currentUser = storedUser;
      return { success: true, user: storedUser };
    } catch (error) {
      console.error('❌ Error restoring session:', errorForLog(error));
      TokenStorage.clearAll();
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to restore session',
      };
    }
  }

  /**
   * Check if the current user has been authorized/approved
   * Called by WaitingRoom when app returns to foreground
   */
  async checkAuthorization(): Promise<{
    authorized: boolean;
    error?: string;
  }> {
    try {
      const authToken = TokenStorage.getAuthToken();
      if (!authToken) {
        return { authorized: false, error: 'No auth token' };
      }

      console.log('🔍 Checking authorization status...');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(
        `${this.baseUrl}/api/user/check-authorization`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
        },
      );

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        return {
          authorized: false,
          error: errorData.error || 'Failed to check authorization',
        };
      }

      const data = await response.json();
      console.log('✅ Authorization check result:', data.authorized);

      // If now authorized, update stored user data
      if (data.authorized && this.currentUser) {
        this.currentUser.authorized = true;
        TokenStorage.setUser(this.currentUser);
      }

      return { authorized: !!data.authorized };
    } catch (error) {
      console.error('❌ Error checking authorization:', errorForLog(error));
      return {
        authorized: false,
        error: error instanceof Error ? error.message : 'Network error',
      };
    }
  }

  /**
   * Sign up a new user account
   */
  async signup(data: {
    email: string;
    password: string;
    accountType: string;
    firstName: string;
    lastName: string;
    dob?: string;
    doctorSpecialty?: string[];
    languages?: string[];
    /** A level for some languages (board voice-tinyasr Q12). */
    languageLevels?: Partial<Record<string, 'native' | 'fluent' | 'basic'>> | null;
    countries?: string[];
    gender?: string;
    totpCredentialData?: {
      encryptedSecret: string;
      encryptionIv: string;
      encryptionTag: string;
    };
    missionIds?: string[];
    /** Version ids of the staff documents shown (null = bundled/built-in text). */
    agreements?: {
      staff_terms: string | null;
      staff_privacy: string | null;
      platform: 'ios' | 'android';
    };
  }): Promise<{
    success: boolean;
    userId?: string;
    /** Lets signup add the new account's first passkey (10 minutes). */
    passkeyRegistrationToken?: string;
    error?: string;
  }> {
    try {
      console.log('📱 Mobile signup attempt');

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);

      const response = await fetch(`${this.baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: data.email.toLowerCase().trim(),
          password: data.password,
          accountType: data.accountType,
          firstName: data.firstName,
          lastName: data.lastName,
          dob: data.dob,
          ...(isClinician(data.accountType) && {
            doctorSpecialty: data.doctorSpecialty || [],
            languages: data.languages,
            languageLevels: data.languageLevels ?? null,
            countries: data.countries,
            gender: data.gender,
          }),
          ...(isTriage(data.accountType) && {
            languages: data.languages,
            languageLevels: data.languageLevels ?? null,
            countries: data.countries,
          }),
          ...(data.totpCredentialData && {
            totpCredentialData: data.totpCredentialData,
          }),
          ...(data.missionIds && data.missionIds.length > 0 && {
            missionIds: data.missionIds,
          }),
          ...(data.agreements && { agreements: data.agreements }),
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const result = await response.json();

      if (response.ok) {
        console.log('✅ Signup successful, userId:', result.userId);
        return {
          success: true,
          userId: result.userId,
          ...(typeof result.passkeyRegistrationToken === 'string' && {
            passkeyRegistrationToken: result.passkeyRegistrationToken,
          }),
        };
      }

      return { success: false, error: result.message || 'Signup failed' };
    } catch (error) {
      console.error('❌ Signup error:', errorForLog(error));
      if (error instanceof Error && error.name === 'AbortError') {
        return { success: false, error: 'Connection timeout - please check your internet connection' };
      }
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Signup failed',
      };
    }
  }

  /**
   * Upload a medical license file for a user
   */
  async uploadLicense(
    file: { uri: string; name: string; type: string },
    firstName: string,
    lastName: string,
    specialty: string,
    userId: string,
  ): Promise<boolean> {
    try {
      console.log('📄 Uploading medical license for specialty:', specialty);

      const formData = new FormData();
      formData.append('file', {
        uri: file.uri,
        name: file.name,
        type: file.type,
      } as any);
      formData.append('firstName', firstName);
      formData.append('lastName', lastName);
      formData.append('specialty', specialty);
      formData.append('userId', userId);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);

      const response = await fetch(`${this.baseUrl}/api/upload-license`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        console.log('✅ License uploaded for:', specialty);
        return true;
      }

      console.error('❌ License upload failed:', response.status);
      return false;
    } catch (error) {
      console.error('❌ License upload error:', errorForLog(error));
      return false;
    }
  }

  /**
   * Check if an email already exists
   */
  async checkEmailExists(email: string): Promise<{ exists: boolean; error?: string }> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(
        `${this.baseUrl}/api/auth/signup/email-check?email=${encodeURIComponent(email.toLowerCase().trim())}`,
        { method: 'GET', signal: controller.signal },
      );

      clearTimeout(timeoutId);
      const data = await response.json();

      if (response.status === 409 || data.exists) {
        return { exists: true };
      }

      return { exists: false };
    } catch (error) {
      console.error('❌ Email check error:', errorForLog(error));
      return { exists: false, error: error instanceof Error ? error.message : 'Failed to check email' };
    }
  }

  /**
   * Send a password reset verification code to the given email
   */
  async sendVerificationCode(email: string): Promise<{ success: boolean; error?: string }> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(
        `${this.baseUrl}/api/auth/forgot-password/send-verification-code`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.toLowerCase().trim() }),
          signal: controller.signal,
        },
      );

      clearTimeout(timeoutId);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return { success: false, error: data.error || 'Failed to send verification code' };
      }

      return { success: true };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return { success: false, error: 'Connection timeout' };
      }
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Network error',
      };
    }
  }

  /** Reset token from the last code entered (forgot password). */
  private passwordResetToken: { email: string; token: string } | null = null;

  /**
   * Verify a password reset code
   */
  async verifyResetCode(email: string, code: string): Promise<{ success: boolean; error?: string }> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(
        `${this.baseUrl}/api/auth/forgot-password/verify-code`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.toLowerCase().trim(), tempCode: code }),
          signal: controller.signal,
        },
      );

      clearTimeout(timeoutId);
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.success) {
        return { success: false, error: data.error || 'Invalid verification code' };
      }

      // The reset step sends this back to show the code was entered.
      this.passwordResetToken =
        typeof data.resetToken === 'string'
          ? { email: email.toLowerCase().trim(), token: data.resetToken }
          : null;
      return { success: true };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return { success: false, error: 'Connection timeout' };
      }
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Network error',
      };
    }
  }

  /**
   * Reset password after verification
   */
  async resetPassword(email: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(
        `${this.baseUrl}/api/auth/forgot-password/reset-password`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.toLowerCase().trim(),
            newPassword,
            resetToken:
              this.passwordResetToken?.email === email.toLowerCase().trim()
                ? this.passwordResetToken.token
                : undefined,
          }),
          signal: controller.signal,
        },
      );

      clearTimeout(timeoutId);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return { success: false, error: data.message || 'Failed to reset password' };
      }

      return { success: true };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return { success: false, error: 'Connection timeout' };
      }
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Network error',
      };
    }
  }

  /**
   * Update API base URL (for switching between dev/prod)
   */
  setBaseUrl(url: string): void {
    this.baseUrl = url;
  }

  /**
   * Get current base URL
   */
  getBaseUrl(): string {
    return this.baseUrl;
  }
}

// Export singleton instance
export const authService = new AuthService();
