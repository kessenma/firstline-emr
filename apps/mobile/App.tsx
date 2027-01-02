import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StatusBar,
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Platform,
  Dimensions,
  useColorScheme,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DeviceInfo from 'react-native-device-info';
import { initExecutorch } from 'react-native-executorch';
import { BareResourceFetcher } from 'react-native-executorch-bare-resource-fetcher';

import { DatabaseProvider } from './src/contexts/DatabaseContext';
import { ThemeProvider } from './src/contexts/ThemeContext';
import { AdminProvider } from './src/contexts/AdminContext';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { TabBarVisibilityProvider } from './src/contexts/TabBarVisibilityContext';
import { DownloadProgressProvider } from './src/contexts/DownloadProgressContext';
import { TranscriptionJobsProvider } from './src/contexts/TranscriptionJobsContext';
import { BottomSheetManagerProvider } from './src/contexts/BottomSheetManagerContext';
import { PowerSyncProvider } from './src/hooks/powersync/usePowerSync';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { LoadingScreen } from './src/components/ui/LoadingScreen';
import { MainNavigator } from './src/navigation/MainNavigator';
import type { SessionUser } from './src/types/session';
import { getActiveBaseUrl, isServerChosen } from './src/config';
import LoginScreen from './src/screens/LoginScreen';
import ServerChoiceScreen, { type DemoStart } from './src/screens/ServerChoiceScreen';
import { AppLinkHost } from './src/components/AppLinkHost';
import { sessionEvents } from './src/services/sessionEvents';
import AppTooOldScreen from './src/screens/AppTooOldScreen';
import { useAppTooOld } from './src/hooks/useDataShape';
import { appTooOld } from './src/services/appTooOld';
import UpdateRequiredScreen from './src/screens/UpdateRequiredScreen';
import { useUpdateRequired } from './src/hooks/useUpdateRequired';
import { updateRequired } from './src/services/updateRequired';
import { PowerSyncService } from './src/services/powersync/PowerSyncService';
import SignupScreen from './src/screens/signup/SignupScreen';
import WaitingRoomScreen from './src/screens/WaitingRoomScreen';
import { ToastProvider } from './src/hooks/useToast';
import { initGoLinks } from './src/services/GoLinkService';
import { installNoticeTaps } from './src/services/noticeTaps';
import { useIsDarkMode } from './src/contexts/ThemeContext';
import { useOrgProfileSync } from './src/hooks/useOrgProfile';
import { useOrgTheme } from './src/hooks/useOrgTheme';
import { useScreenshotBlockingSetting } from './src/hooks/useScreenshotBlockingSetting';
import { StaffAgreementPrompt } from './src/components/org/StaffAgreementPrompt';
import { DemoFrame } from './src/components/demo/DemoFrame';
import { installDemoUploadGuard } from './src/services/demoUploads';
import { installDemoMediaCleanup } from './src/services/demoMedia';
import { installCallDirectoryCleanup } from './src/stores/useCallDirectoryStore';
import { installMemoryCacheCleanup } from './src/services/memoryCacheCleanup';
import { keepPrivateFoldersOutOfBackup } from './src/services/backupExclusion';
import { PrivacyCover } from './src/components/PrivacyCover';
import { lastFour } from './src/utils/logSafe';
import { settleDirectionAtStart, startLanguage } from './src/i18n';
import { startDisplayFormats } from './src/hooks/useDisplayFormats';
import { alignTextToStart } from './src/i18n/startAligned';
import { captureLaunchState } from './src/whatsNew/launchState';

// The language of this phone, decided while this file loads: before any screen is drawn,
// from storage alone (docs/features/languages). In an English-only build it does nothing.
startLanguage();
// The person's number, date and time formats kept on this phone (README D21), also before
// any screen is drawn; later changes apply as they come.
startDisplayFormats();
// Arabic: text with no alignment of its own starts at the right edge (i18n/startAligned.tsx).
alignTextToStart();
// What's new: was this phone set up before this start? Read before any screen can choose a
// server, so a fresh install is told from an update (whatsNew/launchState.ts). Storage only.
captureLaunchState();

/** StatusBar that auto-switches barStyle based on system theme */
const ThemedStatusBar = () => {
  const isDark = useIsDarkMode();
  return <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />;
};

// Debug logging for app initialization
console.log('📱 [App] Module loading...');

// Note: initExecutorch() moved from module scope to useEffect inside App component.
// Module-scope native calls run before RN's bridge is fully initialized, which
// can cause SIGABRT under RN 0.84's new architecture.

// Log device information at app startup
(async () => {
  console.log('════════════════════════════════════════════════════════');
  console.log('📱 [App] DEVICE INFORMATION AT STARTUP');
  console.log('════════════════════════════════════════════════════════');
  console.log('Platform:', Platform.OS);
  console.log('Device Model:', await DeviceInfo.getModel());
  console.log('Is Physical Device:', (await DeviceInfo.isEmulator()) ? 'NO (Simulator/Emulator) ⚠️' : 'YES ✅');
  console.log('System Version:', DeviceInfo.getSystemVersion());
  console.log('Brand:', DeviceInfo.getBrand());
  console.log('Bundle ID:', DeviceInfo.getBundleId());
  console.log('App Version:', DeviceInfo.getVersion());
  console.log('Build Number:', DeviceInfo.getBuildNumber());
  console.log('════════════════════════════════════════════════════════');
})();

// Validate critical modules are loaded
const validateModules = () => {
  const criticalModules = {
    React: React,
    SafeAreaProvider: SafeAreaProvider,
    GestureHandlerRootView: GestureHandlerRootView,
    QueryClient: QueryClient,
    ErrorBoundary: ErrorBoundary,
    MainNavigator: MainNavigator,
  };

  const missing = Object.entries(criticalModules)
    .filter(([_name, module]) => !module)
    .map(([name]) => name);

  if (missing.length > 0) {
    console.error('❌ [App] Missing critical modules:', missing);
    throw new Error(`Critical modules not loaded: ${missing.join(', ')}`);
  }

  console.log('✅ [App] All critical modules validated');
};

try {
  validateModules();
} catch (error) {
  console.error('❌ [App] Module validation failed:', error);
}

// On a demo server no request carrying a file leaves the phone (demo plan D10). Requests
// to every other server pass through untouched.
installDemoUploadGuard();

// Photos and voice notes a demo visitor tried stay on the phone (demo plan D10, Phase 3B).
// Start with none: empty the folder an earlier run may have left, and clear them again
// on sign-out and on leaving the demo.
installDemoMediaCleanup();

// The call directory's cache belongs to the person signed in: emptied on sign-out and when
// the local data is cleared for someone else.
installCallDirectoryCleanup();

// Media and messages held in memory: emptied on sign-out and when the local data is cleared.
installMemoryCacheCleanup();

// iOS: the key-value store and the photos waiting to upload stay out of iCloud and computer
// backups (Android's manifest keeps every app file out of backups and transfers).
void keepPrivateFoldersOutOfBackup();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 1000 * 60 * 5, // 5 minutes
    },
  },
});

export default function App() {
  const colorScheme = useColorScheme();
  const isDarkRoot = colorScheme === 'dark';
  const rootBg = isDarkRoot ? '#0A0A0A' : '#F8F9FA';

  // The organization of the server the app points at (name, logo): fetched on
  // start, refreshed on foreground.
  useOrgProfileSync();
  // Its colours (design-system Phase 9), from the cached profile: offline too.
  const orgTheme = useOrgTheme();
  // The organisation's "block screenshots" setting, for chart, message and media screens.
  useScreenshotBlockingSetting();

  // Right to left or left to right follows the language; React Native applies it at the
  // next start, so this may show the "close and reopen" notice.
  useEffect(() => {
    settleDirectionAtStart();
  }, []);

  // Initialize ExecuTorch after the component mounts (bridge is ready)
  useEffect(() => {
    try {
      initExecutorch({ resourceFetcher: BareResourceFetcher });
      console.log('✅ [App] ExecuTorch initialized');
    } catch (err) {
      console.warn('⚠️ [App] ExecuTorch init failed (non-fatal):', err);
    }
  }, []);

  // Telegram notice links (firstline://go/<id>). Listening starts before sign-in
  // so a link that opened the app is kept and handled once signed in.
  useEffect(() => {
    initGoLinks();
  }, []);

  // Taps on notifications (pushes and the app's own alerts): heard once, from start, so a
  // tap that launched the app is kept and opened once signed in (services/noticeTaps.ts).
  useEffect(() => {
    installNoticeTaps();
  }, []);

  // The local database was cleared for another organization or person: drop cached
  // server answers too, so nothing from the previous one shows after the next sign-in.
  useEffect(() => sessionEvents.onLocalDataCleared(() => queryClient.clear()), []);

  return (
    <ErrorBoundary
      fallback={(error, resetError) => (
        <GestureHandlerRootView style={[styles.container, { backgroundColor: rootBg }]}>
          <SafeAreaProvider>
            <View style={[styles.errorContainer, { backgroundColor: rootBg }]}>
              <Text style={styles.errorIcon}>💥</Text>
              <Text style={styles.errorTitle}>App Crashed</Text>
              <Text style={styles.errorMessage}>
                {error.message || 'An unexpected error occurred'}
              </Text>
              <TouchableOpacity style={styles.retryButton} onPress={resetError}>
                <Text style={styles.retryButtonText}>Restart App</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaProvider>
        </GestureHandlerRootView>
      )}
    >
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={[styles.container, { backgroundColor: rootBg }]}>
          <SafeAreaProvider>
            <ThemeProvider brand={orgTheme}>
              <ToastProvider>
                <AuthProvider>
                  <DatabaseProvider>
                    <PowerSyncProvider>
                      <AdminProvider>
                        <DownloadProgressProvider>
                        <TranscriptionJobsProvider>
                        <TabBarVisibilityProvider>
                          <BottomSheetManagerProvider>
                          <BottomSheetModalProvider>
                          <ThemedStatusBar />
                          <SessionGate rootBg={rootBg} />
                          </BottomSheetModalProvider>
                          </BottomSheetManagerProvider>
                        </TabBarVisibilityProvider>
                        </TranscriptionJobsProvider>
                        </DownloadProgressProvider>
                      </AdminProvider>
                    </PowerSyncProvider>
                  </DatabaseProvider>
                </AuthProvider>
              </ToastProvider>
            </ThemeProvider>
          </SafeAreaProvider>
          {/* Last, over everything: the app switcher shows this instead of a chart. */}
          <PrivacyCover />
        </GestureHandlerRootView>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

/**
 * Which screen the person sees: server choice, sign-in, waiting room or the signed-in tabs.
 * The signed-in user comes from AuthContext (its one owner); this keeps only screen state.
 */
function SessionGate({ rootBg }: { rootBg: string }) {
  const { user, isRestoring, logout, markApproved } = useAuth();
  const tooOldForServer = useAppTooOld();
  // The server's minimum build is above this build: the update notice (services/updateRequired.ts).
  const updateNeeded = useUpdateRequired();

  // While the notice holds, sync stays off; local data is kept as it is.
  useEffect(() => {
    if (!updateNeeded) return;
    PowerSyncService.getInstance()
      .disconnectSync()
      .catch(() => {
        // Not connected or not set up yet: nothing to stop.
      });
  }, [updateNeeded]);

  // The signed-in screens are shown. Set once a restored session is read, or when the
  // sign-in screen has finished its exit animation; cleared on sign-out.
  const [entered, setEntered] = useState(false);
  // "Your organization's address" (ServerChoiceScreen) comes before the sign-in form until
  // a server is chosen, and again on "Change" or a firstline://connect link.
  const [serverChosen, setServerChosen] = useState(() => isServerChosen());
  const [serverChoice, setServerChoice] = useState<{
    open: boolean;
    initialServer: string | null;
    key: number;
  }>({ open: false, initialServer: null, key: 0 });
  // Set by a demo server's confirm card: go straight in, or open the sign-in form
  // (docs/features/demo-mode-contract.md, section 6). Null for every other server.
  const [demoStart, setDemoStart] = useState<DemoStart | null>(null);
  const [isNavigatorReady, setIsNavigatorReady] = useState(false);
  const [_authScreen, setAuthScreen] = useState<'login' | 'signup'>('login');
  // Keep signup mounted during exit animation so it can slide back down
  const [signupMounted, setSignupMounted] = useState(false);
  const signupTranslateY = useSharedValue(Dimensions.get('window').height);

  const signupAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: signupTranslateY.value }],
  }));

  const signedIn = entered && !!user;
  const userId = user?.id;

  // Launch: once the stored session is read, a restored user goes straight in.
  const restoreSettledRef = useRef(false);
  useEffect(() => {
    if (isRestoring || restoreSettledRef.current) return;
    restoreSettledRef.current = true;
    if (user) setEntered(true);
  }, [isRestoring, user]);

  const handleNavigateToSignup = useCallback(() => {
    setSignupMounted(true);
    setAuthScreen('signup');
    signupTranslateY.value = Dimensions.get('window').height;
    signupTranslateY.value = withTiming(0, {
      duration: 400,
      easing: Easing.out(Easing.cubic),
    });
  }, [signupTranslateY]);

  const handleBackToLogin = useCallback(() => {
    const screenH = Dimensions.get('window').height;
    signupTranslateY.value = withTiming(screenH, {
      duration: 350,
      easing: Easing.in(Easing.cubic),
    }, () => {
      runOnJS(setAuthScreen)('login');
      runOnJS(setSignupMounted)(false);
    });
  }, [signupTranslateY]);

  // WaitingRoom slide-up overlay (same pattern as signup)
  const [waitingRoomOverlay, setWaitingRoomOverlay] = useState(false);
  const waitingRoomTranslateY = useSharedValue(Dimensions.get('window').height);

  const waitingRoomAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: waitingRoomTranslateY.value }],
  }));

  const finalizeWaitingRoom = useCallback(() => {
    setEntered(true);
    setWaitingRoomOverlay(false);
    setSignupMounted(false);
  }, []);

  // Delay navigator readiness to avoid race conditions; not ready while signed out.
  useEffect(() => {
    if (!signedIn) {
      setIsNavigatorReady(false);
      return;
    }
    const timer = setTimeout(() => {
      console.log('📱 [App] Setting navigator ready after delay');
      setIsNavigatorReady(true);
    }, 800);
    return () => clearTimeout(timer);
  }, [signedIn, userId]);

  // LoginScreen / SignupScreen have handed the user to AuthContext (useAuth().login) and
  // played their exit animation: show the waiting room or the signed-in screens.
  const handleLoginSuccess = useCallback(
    (signedInUser: SessionUser) => {
      if (signedInUser.authorized === false) {
        // Unauthorized: slide WaitingRoom up over the current screen
        setWaitingRoomOverlay(true);
        waitingRoomTranslateY.value = Dimensions.get('window').height;
        waitingRoomTranslateY.value = withTiming(0, {
          duration: 400,
          easing: Easing.out(Easing.cubic),
        }, () => {
          runOnJS(finalizeWaitingRoom)();
        });
        return;
      }

      setEntered(true);
      // Used up: a later sign-out shows the sign-in screen without entering again.
      setDemoStart(null);
    },
    [finalizeWaitingRoom, waitingRoomTranslateY],
  );

  const openServerChoice = useCallback((initialServer: string | null = null) => {
    setSignupMounted(false);
    setAuthScreen('login');
    setDemoStart(null);
    setServerChoice((prev) => ({ open: true, initialServer, key: prev.key + 1 }));
  }, []);

  const handleServerChosen = useCallback((start?: DemoStart) => {
    // What the last server said about this app's age does not stand for the next one.
    appTooOld.clear();
    updateRequired.clear();
    setDemoStart(start ?? null);
    setServerChosen(true);
    setServerChoice((prev) => ({ open: false, initialServer: null, key: prev.key + 1 }));
  }, []);

  const closeServerChoice = useCallback(() => {
    setServerChoice((prev) => ({ open: false, initialServer: null, key: prev.key + 1 }));
  }, []);

  // Every sign-out goes through AuthContext.logout (Profile, the agreement prompt, the
  // waiting room, Settings → Server, a connect link, leaving the demo, the server ending
  // the session). It emits this; here only the screen state goes back to sign-in.
  useEffect(
    () =>
      sessionEvents.onSignedOut(() => {
        console.log('🔓 [App] Signed out: back to the sign-in screen');
        setIsNavigatorReady(false);
        setEntered(false);
        setAuthScreen('login');
        setSignupMounted(false);
        setWaitingRoomOverlay(false);
      }),
    [],
  );

  // "Leave the demo" forgot its server: back to "Your organization's address".
  useEffect(
    () =>
      sessionEvents.onServerForgotten(() => {
        setDemoStart(null);
        setServerChoice((prev) => ({ open: false, initialServer: null, key: prev.key + 1 }));
        setServerChosen(isServerChosen());
      }),
    [],
  );

  // Determine if the app is still loading (session restore or navigator init)
  const isAppLoading = isRestoring || (signedIn && !isNavigatorReady);
  const loadingMessage = isRestoring ? 'Restoring session...' : 'Preparing workspace...';

  console.log(
    '📱 [App] Rendering, signed in:',
    signedIn,
    'user:',
    user ? lastFour(user.id) : 'none',
    'navigatorReady:',
    isNavigatorReady,
  );

  const screen = (() => {
    try {
      // Signed in but not yet approved
      if (signedIn && user.authorized === false) {
        console.log('📱 [App] Rendering WaitingRoomScreen for an unapproved user');
        return (
          <DemoFrame>
            <WaitingRoomScreen user={user} onLogout={logout} onApproved={markApproved} />
          </DemoFrame>
        );
      }

      if (signedIn && isNavigatorReady && updateNeeded) {
        // Below the server's minimum build: one full screen until the app is updated.
        return (
          <UpdateRequiredScreen
            updateUrl={updateNeeded.updateUrl}
            minimumBuild={updateNeeded.minimumBuild}
          />
        );
      }

      if (signedIn && isNavigatorReady) {
        console.log('📱 [App] Rendering MainNavigator');
        // DemoFrame adds the demo banner on a demo server and nothing anywhere else.
        return (
          <DemoFrame>
            <MainNavigator />
          </DemoFrame>
        );
      }

      if (!signedIn && (!serverChosen || serverChoice.open)) {
        return (
          <ServerChoiceScreen
            key={`server-choice-${serverChoice.key}`}
            initialServer={serverChoice.initialServer}
            onChosen={handleServerChosen}
            onCancel={serverChosen ? closeServerChoice : undefined}
          />
        );
      }

      // This app is too old for the chosen server: one full screen in place of the sign-in
      // form, so nothing signs in or asks again (utils/dataShape.ts).
      if (!signedIn && tooOldForServer) {
        return <AppTooOldScreen onChangeServer={() => openServerChoice()} />;
      }

      if (!signedIn) {
        console.log('📱 [App] Rendering LoginScreen');
        return (
          <View style={StyleSheet.absoluteFill}>
            <LoginScreen
              // A new server means a fresh form for it.
              key={getActiveBaseUrl()}
              onLoginSuccess={handleLoginSuccess}
              onNavigateToSignup={handleNavigateToSignup}
              onChangeServer={() => openServerChoice()}
              demoStart={demoStart}
            />
            {signupMounted && (
              <Animated.View style={[StyleSheet.absoluteFill, signupAnimatedStyle]}>
                <SignupScreen
                  onSignupComplete={handleLoginSuccess}
                  onBackToLogin={handleBackToLogin}
                />
              </Animated.View>
            )}
            {waitingRoomOverlay && user && (
              <Animated.View style={[StyleSheet.absoluteFill, waitingRoomAnimatedStyle]}>
                <WaitingRoomScreen user={user} onLogout={logout} onApproved={markApproved} />
              </Animated.View>
            )}
          </View>
        );
      }

      // Signed in, navigator still getting ready: the loading screen covers this.
      return <LoadingScreen visible={true} message="Loading..." />;
    } catch (renderError) {
      console.error('❌ [App] Error during render:', renderError);
      return (
        <View style={[styles.errorContainer, { backgroundColor: rootBg }]}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorTitle}>Render Error</Text>
          <Text style={styles.errorMessage}>
            {renderError instanceof Error ? renderError.message : 'Failed to render navigation'}
          </Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setIsNavigatorReady(false);
              setTimeout(() => setIsNavigatorReady(true), 500);
            }}
          >
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
  })();

  return (
    <>
      {screen}
      <LoadingScreen visible={isAppLoading} message={loadingMessage} />
      <AppLinkHost
        ready={!isRestoring}
        signedIn={signedIn}
        onConnectWhileSignedOut={openServerChoice}
      />
      <StaffAgreementPrompt
        userId={signedIn && !isAppLoading ? user.id : null}
        onSignOut={logout}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    padding: 20,
  },
  errorIcon: {
    fontSize: 60,
    marginBottom: 20,
  },
  errorTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#DC2626',
    marginBottom: 10,
  },
  errorMessage: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 30,
    paddingHorizontal: 20,
  },
  retryButton: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    backgroundColor: '#007AFF',
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
