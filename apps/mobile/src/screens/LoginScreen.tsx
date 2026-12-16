import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { Eye, EyeOff, Fingerprint, KeyRound } from 'lucide-react-native';
import { authService } from '../services/AuthService';
import { API_CONFIG } from '../config';
import { useAuth } from '../contexts/AuthContext';
import { TokenStorage } from '../services/TokenStorage';
import { Button, buttonContentColor } from '../components/ui/Button';
import { useThemeColors } from '../contexts/ThemeContext';
import { Input } from '../components/ui/Input';
import { useOptionalToast } from '../hooks/useToast';
import { pushNotificationService } from '../services/PushNotificationService';
import { usePasskey } from '../hooks/usePasskey';
import { AnimatedGradientBackground } from '../components/ui/AnimatedGradientBackground';
import { useAppVersion } from '../hooks/useAppVersion';
import { palette, brandColors } from '../utils/colors';
import { ForgotPasswordSheet } from './forgot-password/ForgotPasswordSheet';
import { TermsDrawer } from './signup/components/TermsDrawer';
import { OrgLogo } from '../components/org/OrgLogo';
import { useOrgProfile } from '../hooks/useOrgProfile';
import { orgProfileStore } from '../services/OrgProfileService';
import { prepareSignIn } from '../services/LocalDataGuard';
import { storageUtils } from '../utils/storage';
import { hostLabel, isFirstlineCloud } from '../utils/serverAddress';
import { TelegramApprovalPanel } from '../components/auth/TelegramApprovalPanel';
import { firstTwoFactorMethod } from '../utils/telegramApproval';
import { LOST_PHONE_LINE, recoverySignInNotice, recoveryStep, tidyRecoveryInput } from '../utils/recoverySignIn';
import { looksLikeRecoveryCode, normalizeRecoveryCode } from '@firstline/shared/2fa';
import { DEMO_UNAVAILABLE_MESSAGE } from '../utils/demoBlocked';
import type { DemoStart } from './ServerChoiceScreen';

interface LoginScreenProps {
  onLoginSuccess: (user: any) => void;
  onNavigateToSignup?: () => void;
  /** Back to "Your organization's address" (ServerChoiceScreen). */
  onChangeServer?: () => void;
  /**
   * Coming straight from a demo server's confirm card: 'enter' goes in at once, 'account'
   * opens the sign-in form. Ignored unless the server says it is a demo.
   */
  demoStart?: DemoStart | null;
}

export default function LoginScreen({
  onLoginSuccess,
  onNavigateToSignup,
  onChangeServer,
  demoStart,
}: LoginScreenProps) {
  // Read the active server fresh on each mount so switching servers (Settings →
  // Server) takes effect on the next login instead of using a stale import-time value.
  const BASE_URL = API_CONFIG.current.BASE_URL;
  const org = useOrgProfile();
  // A demo server (its profile says so): one button to enter, and no sign-up, password
  // reset or passkeys. The form stays reachable for an account that exists on it.
  const isDemo = org.isDemo;
  // Passkeys only work for firstline.care: the app's webcredentials entitlement names it.
  const passkeysForServer = isFirstlineCloud(BASE_URL) && !isDemo;
  // Label and icon color inside a teal button (dark on the teal fill, muted when disabled).
  const themeColors = useThemeColors();
  const tealContent = (disabled: boolean) => buttonContentColor('teal', themeColors, disabled);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [networkDiagnostics, setNetworkDiagnostics] = useState<string>('');
  const { login } = useAuth();
  const { isSupported: passkeySupported, authenticate: passkeyAuthenticate } = usePasskey();
  const { displayVersion } = useAppVersion();
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);

  // 2FA state
  const [twoFAState, setTwoFAState] = useState<{
    loginToken: string;
    methods: string[];
    email: string;
  } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [twoFALoading, setTwoFALoading] = useState(false);
  // With Telegram offered it comes first; this switches to the authenticator code.
  const [useCodeInstead, setUseCodeInstead] = useState(false);
  // A backup code or an administrator's temporary code ('recovery' in methods).
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const recovery = twoFAState
    ? recoveryStep(twoFAState.methods, { passkeyUsable: passkeySupported && passkeysForServer })
    : null;
  const showRecovery = !!recovery?.offered && (recovery.openAtOnce || useRecoveryCode);
  const recoveryReady = looksLikeRecoveryCode(recoveryCode);
  const showTelegram =
    !!twoFAState &&
    !showRecovery &&
    firstTwoFactorMethod(twoFAState.methods) === 'telegram' &&
    !useCodeInstead;
  const [termsDrawerOpen, setTermsDrawerOpen] = useState(false);
  // Demo: the entry panel comes first; the form only after "Sign in with an account instead".
  const [demoView, setDemoView] = useState<'panel' | 'form'>(
    demoStart === 'account' ? 'form' : 'panel',
  );
  const [demoEntering, setDemoEntering] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const showDemoPanel = isDemo && demoView === 'panel';

  // The server may have changed (Settings → Server signs out to here): show its
  // organization, fetching again unless that was done moments ago.
  useEffect(() => {
    orgProfileStore.refreshIfStale();
  }, []);

  // Exit animation (login success only)
  const exitOpacity = useSharedValue(1);
  const exitTranslateY = useSharedValue(0);
  const pendingUserRef = useRef<any>(null);

  const finishLogin = useCallback(() => {
    if (pendingUserRef.current) {
      onLoginSuccess(pendingUserRef.current);
      pendingUserRef.current = null;
    }
  }, [onLoginSuccess]);

  const playExitAnimation = useCallback((user: any) => {
    pendingUserRef.current = user;
    exitOpacity.value = withTiming(0, {
      duration: 400,
      easing: Easing.out(Easing.ease),
    });
    exitTranslateY.value = withTiming(-60, {
      duration: 400,
      easing: Easing.out(Easing.ease),
    }, () => {
      runOnJS(finishLogin)();
    });
  }, [exitOpacity, exitTranslateY, finishLogin]);

  const exitAnimatedStyle = useAnimatedStyle(() => ({
    opacity: exitOpacity.value,
    transform: [{ translateY: exitTranslateY.value }],
  }));

  // ToastProvider may not be mounted yet during auth
  const toastFunction = useOptionalToast()?.toast;

  /**
   * Before finishing a sign-in: a different person or server than the local data belongs
   * to starts from an empty database, after any unsent changes are dealt with (plan D3).
   * On cancel, the new session's tokens are dropped again.
   */
  const confirmLocalData = async (signedInUser: any): Promise<boolean> => {
    if (!signedInUser?.id) return true;
    if (await prepareSignIn(signedInUser.id)) return true;
    TokenStorage.clearAll();
    storageUtils.clearAuth();
    toastFunction?.({ title: 'Not signed in. Nothing on this phone was changed.' });
    return false;
  };

  // Test network connectivity
  const testNetworkConnectivity = async () => {
    const testUrl = BASE_URL;
    try {
      setNetworkDiagnostics('Testing connection to ' + testUrl + '...');
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(testUrl, {
        method: 'HEAD',
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      setNetworkDiagnostics('Connected! Status: ' + response.status);
    } catch (error) {
      setNetworkDiagnostics(
        'Connection failed: ' +
          (error instanceof Error ? error.message : 'Unknown error'),
      );
    }
  };

  useEffect(() => {
    authService.setBaseUrl(BASE_URL);
  }, []);

  /**
   * After the server accepted a sign-in and AuthService stored its tokens: settle the local
   * data, start the session (AuthContext, PowerSync) and leave the screen. False when the
   * person cancelled at the local-data question. Password and demo sign-ins both end here.
   */
  const finishSignIn = async (signedInUser: any): Promise<boolean> => {
    if (!(await confirmLocalData(signedInUser))) return false;

    // Tokens are now stored separately in TokenStorage by AuthService
    // Notify AuthContext to initialize PowerSync for admin users
    const powerSyncToken = TokenStorage.getPowerSyncToken();
    if (powerSyncToken) {
      console.log('[LoginScreen] Notifying AuthContext of login...');
      await login(powerSyncToken, signedInUser);
    } else {
      console.warn('[LoginScreen] No PowerSync token found after login');
    }

    // Initialize push notifications (will only register if token changed)
    setTimeout(() => {
      pushNotificationService.initialize().catch(err => {
        console.warn('Failed to initialize push notifications:', err);
      });
    }, 1000);

    // Play exit animation, then call onLoginSuccess
    playExitAnimation(signedInUser);
    return true;
  };

  const handleLogin = async () => {
    // Validation
    if (!email.trim() || !password.trim()) {
      if (toastFunction) {
        toastFunction({ title: 'Please enter both email and password', variant: 'destructive' });
      }
      return;
    }

    setIsLoading(true);

    try {
      // Attempt login via mobile auth API
      const response = await authService.login({
        email: email.trim(),
        password: password.trim(),
      });

      // Handle 2FA requirement
      if (response.requires2FA && response.loginToken) {
        console.log('🔐 2FA required, methods:', response.methods);
        setTwoFAState({
          loginToken: response.loginToken,
          methods: response.methods || ['totp'],
          email: email.trim(),
        });
        return;
      }

      if (response.requires2FASetup) {
        if (toastFunction) {
          toastFunction({
            title: response.error || 'Please set up two-factor authentication to continue.',
            variant: 'destructive',
          });
        }
        return;
      }

      if (response.success && response.user) {
        console.log('✅ Login successful:', response.user.email);
        await finishSignIn(response.user);
      } else {
        if (toastFunction) {
          toastFunction({ title: response.error || 'Invalid credentials', variant: 'destructive' });
        }
      }
    } catch (error) {
      console.error('❌ Login error:', error);
      if (toastFunction) {
        toastFunction({
          title: error instanceof Error ? error.message : 'An error occurred during login',
          variant: 'destructive',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Enter the demo (POST /api/demo/session). Its answer is a sign-in like any other and is
   * finished by finishSignIn, the same as a password sign-in.
   */
  const handleEnterDemo = async () => {
    if (demoEntering) return;
    setDemoEntering(true);
    setDemoError(null);
    try {
      // Pinned on mount too; set again so an entry on mount can't use the launch-time server.
      authService.setBaseUrl(BASE_URL);
      const response = await authService.demoSession();
      if (response.success && response.user) {
        await finishSignIn(response.user);
      } else {
        setDemoError(response.error || DEMO_UNAVAILABLE_MESSAGE);
      }
    } catch (error) {
      console.error('[LoginScreen] Entering the demo failed:', error);
      setDemoError(DEMO_UNAVAILABLE_MESSAGE);
    } finally {
      setDemoEntering(false);
    }
  };

  // From the demo's confirm card: go straight in, no second tap.
  const enterOnOpenRef = useRef(demoStart === 'enter');
  useEffect(() => {
    if (!enterOnOpenRef.current || !isDemo) return;
    enterOnOpenRef.current = false;
    void handleEnterDemo();
    // Once, when the screen opens knowing it is a demo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo]);

  const handlePasskeyLogin = async () => {
    // Email is optional - if not provided, uses discoverable credentials mode
    // which lets the OS show all passkeys registered for this site
    const emailValue = email.trim() || undefined;

    setPasskeyLoading(true);

    try {
      // 1. Authenticate with native passkey (Face ID / Touch ID / Fingerprint)
      // Email is optional - discoverable mode shows all passkeys for this site
      const passkeyResult = await passkeyAuthenticate(emailValue);

      if (!passkeyResult.verified || !passkeyResult.token) {
        throw new Error('Passkey authentication failed');
      }

      // 2. Use the passkey token to complete login
      // Use email from result (server looked it up from credential)
      const response = await authService.loginWithPasskeyToken(
        passkeyResult.token,
        passkeyResult.user.email,
      );

      if (response.success && response.user) {
        console.log('✅ Passkey login successful:', response.user.email);
        if (!(await confirmLocalData(response.user))) return;

        // Notify AuthContext to initialize PowerSync
        const powerSyncToken = TokenStorage.getPowerSyncToken();
        if (powerSyncToken) {
          await login(powerSyncToken, response.user);
        }

        // Initialize push notifications
        setTimeout(() => {
          pushNotificationService.initialize().catch(err => {
            console.warn('Failed to initialize push notifications:', err);
          });
        }, 1000);

        playExitAnimation(response.user);
      } else {
        if (toastFunction) {
          toastFunction({ title: response.error || 'Passkey authentication failed', variant: 'destructive' });
        }
      }
    } catch (error) {
      console.error('❌ Passkey login error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Passkey login failed';

      // Handle user cancellation gracefully
      if (errorMessage.includes('cancelled') || errorMessage.includes('canceled')) {
        return;
      }

      if (toastFunction) {
        toastFunction({ title: errorMessage, variant: 'destructive' });
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  // Finish a two-step sign-in with verify-2fa (code, passkey token, Telegram approval or a
  // recovery code). Returns false (with a toast) when the server refuses.
  const completeTwoFactor = async (proof: {
    totpCode?: string;
    passkeyToken?: string;
    recoveryCode?: string;
  }): Promise<boolean> => {
    if (!twoFAState) return false;
    const res = await fetch(`${BASE_URL}/api/auth/mobile-login/verify-2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginToken: twoFAState.loginToken, ...proof }),
    });
    const data = await res.json();
    if (!data.success) {
      if (toastFunction) {
        toastFunction({ title: data.error || 'Invalid code', variant: 'destructive' });
      }
      return false;
    }

    // Store tokens and complete login (same as normal login success)
    const authToken = data.authToken || data.token;
    if (authToken) {
      TokenStorage.setAuthToken(authToken);
    }
    if (data.powerSyncToken) {
      TokenStorage.setPowerSyncToken(data.powerSyncToken);
    }
    if (data.user) {
      if (!(await confirmLocalData(data.user))) {
        resetTwoFactorStep();
        setTwoFALoading(false);
        return true;
      }
      TokenStorage.setUser(data.user);
      const powerSyncToken = TokenStorage.getPowerSyncToken();
      if (powerSyncToken) {
        await login(powerSyncToken, data.user);
      }
      setTimeout(() => {
        pushNotificationService.initialize().catch(() => {});
      }, 1000);
      // After a recovery code: set up the authenticator again, or few backup codes left.
      const notice = recoverySignInNotice(data.recovery);
      if (notice) toastFunction?.(notice);
      playExitAnimation(data.user);
    }
    return true;
  };

  // Back to the password form (or a fresh start of the second step).
  const resetTwoFactorStep = () => {
    setTwoFAState(null);
    setTotpCode('');
    setUseCodeInstead(false);
    setUseRecoveryCode(false);
    setRecoveryCode('');
  };

  // Sign in with a backup code or an administrator's temporary code.
  const handleRecoveryVerify = async () => {
    if (!twoFAState || !looksLikeRecoveryCode(recoveryCode)) return;
    setTwoFALoading(true);
    try {
      if (!(await completeTwoFactor({ recoveryCode: normalizeRecoveryCode(recoveryCode) }))) {
        setTwoFALoading(false);
      }
    } catch {
      toastFunction?.({ title: 'Failed to verify code. Please try again.', variant: 'destructive' });
      setTwoFALoading(false);
    }
  };

  // Handle 2FA TOTP verification
  const handleTotpVerify = async () => {
    if (!twoFAState || totpCode.length !== 6) return;
    setTwoFALoading(true);

    try {
      if (!(await completeTwoFactor({ totpCode }))) {
        setTwoFALoading(false);
      }
    } catch {
      if (toastFunction) {
        toastFunction({ title: 'Failed to verify code. Please try again.', variant: 'destructive' });
      }
      setTwoFALoading(false);
    }
  };

  useEffect(() => {
    const checkNetworkStatus = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const response = await fetch(`${BASE_URL}/api/auth/session`, {
          method: 'GET',
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        setIsOfflineMode(!response.ok);
      } catch {
        setIsOfflineMode(true);
      }
    };

    checkNetworkStatus();
  }, []);

  return (
    <Animated.View style={[styles.container, exitAnimatedStyle]}>
      {/* Background layer */}
      <AnimatedGradientBackground />
      {/* Content layer - renders on top */}
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.logoContainer}>
              <OrgLogo style={styles.logoImage} />
            </View>
            <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit>
              {org.displayName}
            </Text>
            <Text style={styles.subtitle}>
              {org.isNamed ? 'Powered by Firstline' : 'Electronic Medical Records'}
            </Text>
            {/* Which server this is: the address is what tells a look-alike apart (plan D2). */}
            <View style={styles.serverRow}>
              <Text style={styles.serverText} numberOfLines={2}>
                {org.displayName}
                {' · '}
                <Text style={styles.serverHost}>{hostLabel(BASE_URL)}</Text>
                {onChangeServer ? ' · ' : ''}
                {onChangeServer ? (
                  <Text
                    style={styles.serverChange}
                    onPress={onChangeServer}
                    accessibilityRole="link"
                    suppressHighlighting={false}
                  >
                    Change
                  </Text>
                ) : null}
              </Text>
            </View>
          </View>

          {/* Network Status */}
          {isOfflineMode && (
            <View style={styles.offlineBanner}>
              <Text style={styles.offlineText}>
                Offline Mode - Using local authentication
              </Text>
            </View>
          )}

          {/* Network Diagnostics */}
          {networkDiagnostics && (
            <View style={styles.diagnosticsBanner}>
              <Text style={styles.diagnosticsText}>{networkDiagnostics}</Text>
            </View>
          )}

          {twoFAState ? (
            <View style={styles.form}>
              <TouchableOpacity
                onPress={resetTwoFactorStep}
                style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}
              >
                <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14 }}>{'< Back'}</Text>
              </TouchableOpacity>

              <View style={{ alignItems: 'center', marginBottom: 20 }}>
                <Text style={[styles.title, { fontSize: 22, marginBottom: 4 }]}>
                  Two-Factor Authentication
                </Text>
                <Text style={[styles.subtitle, styles.centered]}>
                  {showRecovery && recovery
                    ? recovery.prompt
                    : showTelegram
                      ? "Confirm it's you in Telegram"
                      : twoFAState.methods.includes('totp')
                        ? 'Enter the 6-digit code from your authenticator app'
                        : 'Verify with your passkey to continue'}
                </Text>
              </View>

              {showRecovery && (
                <>
                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Recovery code</Text>
                    <Input
                      placeholder="ABCDE-FGHJK"
                      value={recoveryCode}
                      onChangeText={(text: string) => setRecoveryCode(tidyRecoveryInput(text))}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      spellCheck={false}
                      autoComplete="off"
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={[styles.darkInput, styles.recoveryInput]}
                      onSubmitEditing={() => { if (recoveryReady) handleRecoveryVerify(); }}
                      accessibilityLabel="Recovery code"
                    />
                  </View>

                  <Button
                    variant="teal"
                    onPress={handleRecoveryVerify}
                    disabled={!recoveryReady || twoFALoading}
                    style={styles.stepButton}
                  >
                    {twoFALoading ? (
                      <ActivityIndicator color={tealContent(true)} />
                    ) : (
                      <View style={styles.buttonContent}>
                        <Text
                          style={[styles.buttonText, { color: tealContent(!recoveryReady || twoFALoading) }]}
                        >
                          Verify Code
                        </Text>
                      </View>
                    )}
                  </Button>

                  {recovery && !recovery.openAtOnce && (
                    <TouchableOpacity
                      onPress={() => { setUseRecoveryCode(false); setRecoveryCode(''); }}
                      style={styles.methodSwitch}
                      accessibilityRole="link"
                    >
                      <Text style={styles.methodSwitchText}>Use another way</Text>
                    </TouchableOpacity>
                  )}
                </>
              )}

              {showTelegram && (
                <>
                  <TelegramApprovalPanel
                    baseUrl={BASE_URL}
                    loginToken={twoFAState.loginToken}
                    onToken={(token) => {
                      setTwoFALoading(true);
                      completeTwoFactor({ passkeyToken: token })
                        .then((ok) => { if (!ok) setTwoFALoading(false); })
                        .catch(() => {
                          setTwoFALoading(false);
                          toastFunction?.({ title: "Couldn't finish signing in. Please try again.", variant: 'destructive' });
                        });
                    }}
                  />
                  {twoFAState.methods.includes('totp') && (
                    <TouchableOpacity onPress={() => setUseCodeInstead(true)} style={styles.methodSwitch}>
                      <Text style={styles.methodSwitchText}>Use authenticator code instead</Text>
                    </TouchableOpacity>
                  )}
                </>
              )}

              {!showRecovery && !showTelegram && twoFAState.methods.includes('telegram') && (
                <TouchableOpacity onPress={() => setUseCodeInstead(false)} style={styles.methodSwitch}>
                  <Text style={styles.methodSwitchText}>Approve in Telegram instead</Text>
                </TouchableOpacity>
              )}

              {!showRecovery && !showTelegram && twoFAState.methods.includes('totp') && (
                <>
                  <View style={styles.inputContainer}>
                    <Text style={styles.label}>Verification Code</Text>
                    <Input
                      placeholder="000000"
                      value={totpCode}
                      onChangeText={(text: string) => setTotpCode(text.replace(/\D/g, '').slice(0, 6))}
                      keyboardType="number-pad"
                      maxLength={6}
                      autoComplete="one-time-code"
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={[styles.darkInput, { textAlign: 'center', fontSize: 24, letterSpacing: 8 }]}
                      onSubmitEditing={() => { if (totpCode.length === 6) handleTotpVerify(); }}
                    />
                  </View>

                  <Button
                    variant="teal"
                    onPress={handleTotpVerify}
                    disabled={totpCode.length !== 6 || twoFALoading}
                    style={{ marginBottom: 12 }}
                  >
                    {twoFALoading ? (
                      <ActivityIndicator color={tealContent(true)} />
                    ) : (
                      <View style={styles.buttonContent}>
                        <Text
                          style={[
                            styles.buttonText,
                            { color: tealContent(totpCode.length !== 6 || twoFALoading) },
                          ]}
                        >
                          Verify Code
                        </Text>
                      </View>
                    )}
                  </Button>
                </>
              )}

              {!showRecovery && twoFAState.methods.includes('passkey') && passkeySupported && passkeysForServer && (
                <Button
                  variant={twoFAState.methods.includes('totp') ? 'tealOutline' : 'teal'}
                  onPress={async () => {
                    setTwoFALoading(true);
                    try {
                      const result = await passkeyAuthenticate(twoFAState.email);
                      if (result.verified && result.token) {
                        const res = await fetch(`${BASE_URL}/api/auth/mobile-login/verify-2fa`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ loginToken: twoFAState.loginToken, passkeyToken: result.token }),
                        });
                        const data = await res.json();
                        if (data.success && data.user) {
                          const authToken = data.authToken || data.token;
                          if (authToken) TokenStorage.setAuthToken(authToken);
                          if (data.powerSyncToken) TokenStorage.setPowerSyncToken(data.powerSyncToken);
                          if (!(await confirmLocalData(data.user))) {
                            setTwoFAState(null);
                            return;
                          }
                          TokenStorage.setUser(data.user);
                          const pst = TokenStorage.getPowerSyncToken();
                          if (pst) await login(pst, data.user);
                          playExitAnimation(data.user);
                          return;
                        }
                      }
                      throw new Error('Passkey verification failed');
                    } catch (err: any) {
                      if (!err?.message?.includes('cancelled') && !err?.message?.includes('canceled')) {
                        if (toastFunction) {
                          toastFunction({ title: 'Passkey failed. Try authenticator code.', variant: 'destructive' });
                        }
                      }
                    } finally {
                      setTwoFALoading(false);
                    }
                  }}
                  disabled={twoFALoading}
                  style={{ marginBottom: 12 }}
                  textStyle={{ color: brandColors.white }}
                >
                  {twoFALoading && !twoFAState.methods.includes('totp') ? (
                    <ActivityIndicator color={tealContent(true)} />
                  ) : (
                    <View style={styles.buttonContent}>
                      <Fingerprint
                        size={16}
                        color={twoFAState.methods.includes('totp') ? brandColors.white : tealContent(twoFALoading)}
                        style={{ marginRight: 8 }}
                      />
                      <Text
                        style={
                          twoFAState.methods.includes('totp')
                            ? styles.buttonTextOutline
                            : [styles.buttonText, { color: tealContent(twoFALoading) }]
                        }
                      >
                        {twoFAState.methods.includes('totp') ? 'Use Passkey Instead' : 'Verify with Passkey'}
                      </Text>
                    </View>
                  )}
                </Button>
              )}

              {recovery?.offered && !showRecovery && (
                <TouchableOpacity
                  onPress={() => setUseRecoveryCode(true)}
                  style={styles.methodSwitch}
                  accessibilityRole="link"
                >
                  <Text style={styles.methodSwitchText}>Use a recovery code</Text>
                </TouchableOpacity>
              )}

              {!recovery?.offered && <Text style={styles.lostPhoneText}>{LOST_PHONE_LINE}</Text>}
            </View>
          ) : showDemoPanel ? (
            <View style={styles.form}>
              <Text style={styles.demoNotice}>{org.demo?.notice}</Text>

              {demoError ? (
                <Text style={styles.demoError} accessibilityLiveRegion="polite">
                  {demoError}
                </Text>
              ) : null}

              <Button
                variant="teal"
                onPress={handleEnterDemo}
                disabled={demoEntering}
                style={styles.demoButton}
              >
                {demoEntering ? (
                  <ActivityIndicator color={tealContent(true)} />
                ) : (
                  <View style={styles.buttonContent}>
                    <Text style={[styles.buttonText, { color: tealContent(false) }]}>Enter the demo</Text>
                  </View>
                )}
              </Button>

              <TouchableOpacity
                onPress={() => setDemoView('form')}
                style={styles.methodSwitch}
                disabled={demoEntering}
                accessibilityRole="link"
              >
                <Text style={styles.methodSwitchText}>Sign in with an account instead</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.legalLink}
                onPress={() => setTermsDrawerOpen(true)}
                activeOpacity={0.7}
              >
                <Text style={styles.legalLinkText}>Privacy Policy & Terms of Service</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.form}>
              <View style={styles.inputContainer}>
                <Text style={styles.label}>Email</Text>
                <Input
                  placeholder="doctor@example.com"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  editable={!isLoading}
                  autoComplete="email"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  style={styles.darkInput}
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={styles.label}>Password</Text>
                <View style={styles.passwordInputContainer}>
                  <Input
                    placeholder="Enter your password"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    editable={!isLoading}
                    autoComplete="password"
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    style={[styles.darkInput, styles.passwordInput]}
                  />
                  <TouchableOpacity
                    style={styles.showPasswordButton}
                    onPress={() => setShowPassword(!showPassword)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    {showPassword ? (
                      <EyeOff size={20} color={palette.teal[400]} />
                    ) : (
                      <Eye size={20} color={palette.teal[400]} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              {/* Not on a demo: its accounts are shared, so there is no password to reset. */}
              {isDemo ? (
                <View style={styles.forgotPasswordSpacer} />
              ) : (
                <TouchableOpacity
                  style={styles.forgotPassword}
                  onPress={() => setForgotPasswordOpen(true)}
                >
                  <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
                </TouchableOpacity>
              )}

              <Button
                variant="teal"
                onPress={handleLogin}
                disabled={isLoading || passkeyLoading}
                style={{ marginBottom: 12 }}
              >
                {isLoading ? (
                  <ActivityIndicator color={tealContent(true)} />
                ) : (
                  <View style={styles.buttonContent}>
                    <KeyRound
                      size={16}
                      color={tealContent(isLoading || passkeyLoading)}
                      style={{ marginRight: 8 }}
                    />
                    <Text style={[styles.buttonText, { color: tealContent(isLoading || passkeyLoading) }]}>
                      Sign In
                    </Text>
                  </View>
                )}
              </Button>

              {passkeySupported && passkeysForServer && (
                <Button
                  variant="tealOutline"
                  onPress={handlePasskeyLogin}
                  disabled={isLoading || passkeyLoading}
                  style={{ marginBottom: 12 }}
                  textStyle={{ color: brandColors.white }}
                >
                  {passkeyLoading ? (
                    <ActivityIndicator color={palette.teal[400]} />
                  ) : (
                    <View style={styles.buttonContent}>
                      <Fingerprint size={16} color={brandColors.white} style={{ marginRight: 8 }} />
                      <Text style={styles.buttonTextOutline}>Sign In with Passkey</Text>
                    </View>
                  )}
                </Button>
              )}

              <Button
                variant="ghost"
                onPress={testNetworkConnectivity}
                textStyle={{ color: 'rgba(255,255,255,0.6)' }}
              >
                Test Connection
              </Button>

              {isDemo && (
                <TouchableOpacity
                  onPress={() => setDemoView('panel')}
                  style={styles.methodSwitch}
                  accessibilityRole="link"
                >
                  <Text style={styles.methodSwitchText}>Back to the demo</Text>
                </TouchableOpacity>
              )}

              {/* No sign-up on a demo. */}
              {onNavigateToSignup && !isDemo && (
                <TouchableOpacity
                  style={styles.signupLink}
                  onPress={onNavigateToSignup}
                  activeOpacity={0.7}
                >
                  <Text style={styles.signupLinkText}>
                    Don't have an account?{' '}
                    <Text style={styles.signupLinkHighlight}>Sign Up</Text>
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.legalLink}
                onPress={() => setTermsDrawerOpen(true)}
                activeOpacity={0.7}
              >
                <Text style={styles.legalLinkText}>Privacy Policy & Terms of Service</Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.versionText}>{displayVersion}</Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <ForgotPasswordSheet
        visible={forgotPasswordOpen}
        onClose={() => setForgotPasswordOpen(false)}
      />

      <TermsDrawer
        isOpen={termsDrawerOpen}
        onClose={() => setTermsDrawerOpen(false)}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  scrollContent: {
    padding: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  logoContainer: {
    marginBottom: 16,
  },
  logoImage: {
    width: 80,
    height: 80,
    borderRadius: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    color: brandColors.white,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.7)',
    fontWeight: '400',
  },
  serverRow: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    maxWidth: '100%',
  },
  serverText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
  serverHost: {
    fontSize: 15,
    fontWeight: '700',
    color: brandColors.white,
  },
  serverChange: {
    fontSize: 14,
    fontWeight: '600',
    color: palette.teal[400],
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,152,0,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,152,0,0.3)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
  },
  offlineText: {
    fontSize: 14,
    color: palette.orange[300],
    fontWeight: '600',
  },
  diagnosticsBanner: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
  },
  diagnosticsText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  form: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  inputContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.85)',
    marginBottom: 8,
  },
  darkInput: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.2)',
    color: brandColors.white,
  },
  passwordInputContainer: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 60,
  },
  showPasswordButton: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 44,
    minHeight: 44,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  buttonText: {
    color: brandColors.white,
    fontSize: 14,
    fontWeight: '500',
  },
  methodSwitch: {
    alignSelf: 'center',
    paddingVertical: 8,
    marginBottom: 8,
  },
  methodSwitchText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  centered: {
    textAlign: 'center',
  },
  stepButton: {
    marginBottom: 12,
  },
  recoveryInput: {
    textAlign: 'center',
    fontSize: 22,
    letterSpacing: 3,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  lostPhoneText: {
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.6)',
    textAlign: 'center',
    marginTop: 12,
  },
  buttonTextOutline: {
    color: brandColors.white,
    fontSize: 14,
    fontWeight: '500',
  },
  forgotPassword: {
    alignSelf: 'flex-end',
    marginBottom: 24,
  },
  forgotPasswordSpacer: {
    height: 4,
  },
  demoNotice: {
    fontSize: 15,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
    marginBottom: 20,
  },
  demoButton: {
    marginBottom: 12,
  },
  demoError: {
    fontSize: 14,
    color: palette.orange[300],
    textAlign: 'center',
    marginBottom: 12,
  },
  forgotPasswordText: {
    color: palette.teal[400],
    fontSize: 14,
    fontWeight: '600',
  },
  signupLink: {
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 12,
  },
  signupLinkText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.6)',
  },
  signupLinkHighlight: {
    color: palette.teal[400],
    fontWeight: '600',
  },
  legalLink: {
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 12,
  },
  legalLinkText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.4)',
    textDecorationLine: 'underline',
  },
  versionText: {
    textAlign: 'center',
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
    marginTop: 24,
  },
});
