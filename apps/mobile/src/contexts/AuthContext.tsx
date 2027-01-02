import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { Alert, AppState, type AppStateStatus } from 'react-native';
import NetInfo, { NetInfoStateType } from '@react-native-community/netinfo';
import { forgetLegacyToken } from '../utils/storage';
import { PowerSyncService } from '../services/powersync/PowerSyncService';
import { powerSyncSchema } from '../db/powerSyncSchema';
import { API_CONFIG, getBaseUrl } from '../config';
import { offlineAccountSwitcher } from '../services/powersync/OfflineAccountSwitcherService';
import { syncNetworkController } from '../services/powersync/SyncNetworkController';
import {
  TranslationModelService,
  type TranslationDirection,
} from '../services/TranslationModelService';
import {
  getPendingTranslationModelDownloads,
  hasCompletedDataOnboarding,
  setPendingTranslationModelDownloads,
} from '../utils/dataOnboarding';
import { storage } from '../utils/mmkv';
import { TRANSLATION_MODEL_WIFI_ONLY_KEY } from '../hooks/useTranslationModelWifiOnly';
import { runQueuedSpeechPackDownload } from '../services/speechPackQueue';
import { runQueuedNoteModelDownload } from '../services/onDeviceLlm/noteModelQueue';
import { clearLocalData, ensureLocalDataBelongsTo } from '../services/LocalDataGuard';
import { sessionEvents } from '../services/sessionEvents';
import { authService } from '../services/AuthService';
import { TokenStorage } from '../services/TokenStorage';
import { pushNotificationService } from '../services/PushNotificationService';
import { fetchServerUser } from '../services/sessionRights';
import {
  decideRightsRefresh,
  isUsableSessionUser,
  shouldRefreshRights,
  withoutTokens,
} from '../utils/sessionUser';
import { SESSION_ENDED_TITLE, sessionEndHasOwnScreen, sessionEndedMessage } from '../utils/sessionEnded';
import { appTooOld } from '../services/appTooOld';
import { orgProfileStore } from '../services/OrgProfileService';
import { dataShapeStanding } from '../utils/dataShape';
import type { SessionUser } from '../types/session';
import { errorForLog, lastFour } from '../utils/logSafe';

// How long login will wait for the first sync before carrying on without it.
// Generous, because the whole patient + notes corpus lands in that first sync
// and a mission connection is often poor — but bounded, because this sits on the
// login path and sync continues in the background either way.
const FIRST_SYNC_TIMEOUT_MS = 20_000;

// A refused request asks for a rights check; several refusals in a row ask once.
const UNAUTHORIZED_CHECK_GAP_MS = 30_000;

interface StartDataSyncOptions {
  queuedModelDownloads?: TranslationDirection[];
  translationModelWifiOnly?: boolean;
}

export interface SignOutOptions {
  /** Also delete this phone's local database (patient data). */
  removeLocalData?: boolean;
}

interface AuthContextType {
  /** Someone is signed in (pending accounts in the waiting room too). */
  isAuthenticated: boolean;
  /** True until the session stored on the phone has been read at launch. */
  isRestoring: boolean;
  /** The signed-in user: the one copy the app reads (never carries a token). */
  user: SessionUser | null;
  /**
   * A sign-in stored its tokens (AuthService / LoginScreen / SignupScreen): take the user.
   * Pending accounts too; sync starts only for approved ones.
   */
  login: (user: SessionUser) => Promise<void>;
  /** The waiting room saw the account approved: start the full session without relaunch. */
  markApproved: () => Promise<void>;
  /**
   * The one sign-out. Emits sessionEvents.onSignedOut, which App.tsx follows. With
   * `removeLocalData` the local database is deleted too (askSignOut settles unsent changes).
   */
  logout: (options?: SignOutOptions) => Promise<void>;
  updateUser: (user: SessionUser) => Promise<void>;
  /** Re-read isAdmin, accountType, doctorSpecialty and authorized from the server. */
  refreshRights: () => Promise<void>;
  startDataSync: (options?: StartDataSyncOptions) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Store the user (without tokens) where a relaunch reads it back. */
function persistUser(user: SessionUser): void {
  try {
    TokenStorage.setUser(user);
  } catch (error) {
    console.error('[AuthContext] Could not store the user:', errorForLog(error));
  }
  authService.setCurrentUser(user);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<SessionUser | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const userRef = useRef<SessionUser | null>(null);
  // Bumped on every change of the user: a server answer to an older request is dropped.
  const userVersionRef = useRef(0);
  const lastRightsAtRef = useRef<number | null>(null);
  const rightsInFlightRef = useRef<Promise<void> | null>(null);
  const signingOutRef = useRef(false);
  const syncInitPromiseRef = useRef<Promise<void> | null>(null);

  const applyUser = useCallback((next: SessionUser | null) => {
    userRef.current = next;
    userVersionRef.current += 1;
    setUserState(next);
  }, []);

  const runQueuedModelDownloads = useCallback(async (options?: StartDataSyncOptions) => {
    // The dictation speech pack queued in first setup (board Q9) runs on its own track.
    void runQueuedSpeechPackDownload(options?.translationModelWifiOnly);
    // So does the note model ("Note sorting"), when it was ticked in first setup (Q17).
    void runQueuedNoteModelDownload(options?.translationModelWifiOnly);
    const requested = options?.queuedModelDownloads ?? [];
    const pending = getPendingTranslationModelDownloads();
    const queue = Array.from(new Set([...pending, ...requested]));

    if (queue.length === 0) return;

    const wifiOnly = options?.translationModelWifiOnly
      ?? storage.getString(TRANSLATION_MODEL_WIFI_ONLY_KEY) !== 'false';

    const network = await NetInfo.fetch();
    const isOnWifi = network.type === NetInfoStateType.wifi;
    if (wifiOnly && !isOnWifi) {
      console.log('[AuthContext] Model download queue deferred: WiFi required', { queue });
      setPendingTranslationModelDownloads(queue);
      return;
    }

    const service = TranslationModelService.getInstance();
    const remaining: TranslationDirection[] = [...queue];

    for (const direction of queue) {
      try {
        if (!service.isModelReady(direction)) {
          await service.downloadModel(direction);
        }

        const idx = remaining.indexOf(direction);
        if (idx >= 0) remaining.splice(idx, 1);
        setPendingTranslationModelDownloads(remaining);
      } catch (err) {
        console.warn('[AuthContext] Queued model download failed:', direction, errorForLog(err));
        setPendingTranslationModelDownloads(remaining);
        return;
      }
    }
  }, []);

  const startDataSyncForUser = useCallback(
    async (userId: string, options?: StartDataSyncOptions) => {
      // Signed out (or someone else signed in) since this start was scheduled.
      if (userRef.current?.id !== userId) return;

      if (syncInitPromiseRef.current) {
        await syncInitPromiseRef.current;
        await runQueuedModelDownloads(options);
        return;
      }

      syncInitPromiseRef.current = (async () => {
        const powerSync = PowerSyncService.getInstance();

        if (!powerSync.isReady()) {
          // The local database must belong to this person on this server (organization
          // sign-in plan, D3). Sign-in normally settles this first (LoginScreen); this
          // catches the other ways in. False: unsent changes of someone else, don't sync.
          if (!(await ensureLocalDataBelongsTo(userId))) return;

          console.log('[AuthContext] Initializing PowerSync for user...');
          await powerSync.initialize({
            serverUrl: API_CONFIG.current.POWERSYNC_URL,
            schema: powerSyncSchema,
          });
          console.log('[AuthContext] ✅ PowerSync initialized');

          // Signed out while the database was opening: close it again.
          if (userRef.current?.id !== userId) {
            await powerSync.closeForSignOut();
            return;
          }
        }

        // Wait for data to actually arrive, not just for the database to open.
        //
        // This used to be waitForReady(), which resolves as soon as the SQLite
        // handle is ready — no rows have synced at that point. The user_settings
        // query below then ran against an empty table on every fresh login, so
        // the server's data_sync_wifi_only preference was silently never seeded.
        //
        // Bounded, because this is on the login path: the first sync pulls the
        // whole patient + notes corpus and can take a while on a mission
        // connection. waitForFirstSync *completes* rather than rejects when the
        // signal fires, so a timeout degrades to the old behaviour instead of
        // blocking login.
        //
        // Intentionally no `priority` yet. sync-rules.yaml now marks user_data as
        // priority 1, so once that image is rebuilt and deployed this can become
        // waitForFirstSync({ signal, priority: 1 }) and stop waiting on the bulk
        // reference_data bucket. Passing it before the server serves priorities
        // would just wait for a full sync, so it stays out until then.
        console.log('[AuthContext] Waiting for initial sync...');
        const db = powerSync.getDatabase();
        if (db) {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), FIRST_SYNC_TIMEOUT_MS);
          try {
            await db.waitForFirstSync({ signal: controller.signal });
          } catch (syncErr) {
            console.warn('[AuthContext] waitForFirstSync failed:', errorForLog(syncErr));
          } finally {
            clearTimeout(timeoutId);
          }

          if (db.currentStatus?.hasSynced) {
            console.log('[AuthContext] ✅ Initial sync complete!');
          } else {
            console.log(
              `[AuthContext] ⏱️ Initial sync still in progress after ${FIRST_SYNC_TIMEOUT_MS}ms — continuing; it will finish in the background`,
            );
          }
        }

        try {
          const settingsRows = await powerSync.query<{ data_sync_wifi_only: number | null }>(
            `SELECT data_sync_wifi_only FROM user_settings WHERE user_id = ? LIMIT 1`,
            [userId],
          );
          const serverValue = settingsRows[0]?.data_sync_wifi_only;
          if (serverValue !== null && serverValue !== undefined) {
            syncNetworkController.setWifiOnlyPreference(serverValue === 1, userId);
          }
        } catch (seedErr) {
          console.warn('[AuthContext] Could not seed data_sync_wifi_only:', errorForLog(seedErr));
        }

        syncNetworkController.start();

        const pendingCount = await offlineAccountSwitcher.getPendingCount();
        if (pendingCount > 0) {
          console.log('[AuthContext] Found', pendingCount, 'pending items, processing...');
          const result = await offlineAccountSwitcher.processPendingQueue();
          console.log('[AuthContext] ✅ Offline queue processed:', result);
        }
      })();

      try {
        await syncInitPromiseRef.current;
      } finally {
        syncInitPromiseRef.current = null;
      }

      await runQueuedModelDownloads(options);
    },
    [runQueuedModelDownloads],
  );

  /** Start sync for an approved user once data onboarding was confirmed. */
  const maybeStartSync = useCallback(
    (sessionUser: SessionUser) => {
      if (!sessionUser.authorized) {
        console.log('[AuthContext] PowerSync skipped — user not yet authorized');
        return;
      }
      if (!hasCompletedDataOnboarding()) {
        console.log('[AuthContext] PowerSync init deferred until data onboarding is confirmed');
        return;
      }
      setTimeout(() => {
        void startDataSyncForUser(sessionUser.id).catch((error) => {
          console.warn(
            '[AuthContext] ⚠️ Deferred PowerSync init failed:',
            errorForLog(error),
          );
        });
      }, 1000);
    },
    [startDataSyncForUser],
  );

  const startDataSync = useCallback(
    async (options?: StartDataSyncOptions) => {
      const current = userRef.current;
      if (!current?.id) return;
      await startDataSyncForUser(current.id, options);
    },
    [startDataSyncForUser],
  );

  // Launch: read the stored session once. "Signed in" is decided from the API token in
  // TokenStorage (`auth_token`, expiry checked on read) and nothing else.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        forgetLegacyToken();
        // The tokens are read from the Keychain/Keystore once per launch (older builds'
        // MMKV copies are moved there) before anything decides who is signed in.
        await TokenStorage.load();
        // Pinned twice on purpose: here at launch, and by LoginScreen on mount.
        authService.setBaseUrl(getBaseUrl());
        const result = await authService.restoreSession();
        if (cancelled) return;

        if (result.success && isUsableSessionUser(result.user)) {
          const restored = withoutTokens(result.user);
          console.log('[AuthContext] Session restored, user:', lastFour(restored.id));
          applyUser(restored);
          maybeStartSync(restored);

          // Push for the restored user, once the app has settled.
          setTimeout(() => {
            pushNotificationService.initialize().catch((error) => {
              console.error('Failed to initialize push notifications:', errorForLog(error));
            });
          }, 3000);
        } else if (result.success) {
          console.error('[AuthContext] Stored user is not usable; signing out');
          TokenStorage.clearAll();
        } else {
          console.log('[AuthContext] No session to restore:', result.error);
        }
      } catch (error) {
        console.error('[AuthContext] Error restoring the session:', errorForLog(error));
      } finally {
        if (!cancelled) setIsRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyUser, maybeStartSync]);

  const login = useCallback(
    async (userData: SessionUser) => {
      const signedIn = withoutTokens(userData);
      console.log('[AuthContext] Signed in, user:', lastFour(signedIn.id));
      persistUser(signedIn);
      // The sign-in answer is fresh from the server: no rights check needed right now.
      lastRightsAtRef.current = Date.now();
      applyUser(signedIn);
      maybeStartSync(signedIn);
    },
    [applyUser, maybeStartSync],
  );

  const logout = useCallback(async (options?: SignOutOptions) => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    console.log('[AuthContext] Signing out...');
    try {
      syncNetworkController.stop();

      // Push first, while the session token still exists: the server stops sending this
      // person's notices to this phone. Bounded; an offline sign-out goes on without it.
      try {
        await pushNotificationService.unregisterDeviceToken();
      } catch (error) {
        console.warn('[AuthContext] Removing this device from push failed:', errorForLog(error));
      }

      // Tokens next, so nothing sends another request as this person.
      try {
        await authService.logout();
      } catch (error) {
        console.error('[AuthContext] Clearing the stored session failed:', errorForLog(error));
      }

      lastRightsAtRef.current = null;
      applyUser(null);

      // App.tsx owns the signed-in screens: tell it, wherever the sign-out came from.
      sessionEvents.emitSignedOut();

      try {
        await PowerSyncService.getInstance().closeForSignOut();
      } catch (error) {
        console.warn(
          '[AuthContext] Closing the local database failed (non-blocking):',
          errorForLog(error),
        );
      }

      // Chosen on the sign-out question: delete the local database (patient data and
      // anything unsent, which the question settled first) and forget whose it was.
      if (options?.removeLocalData) {
        try {
          await clearLocalData();
          console.log('[AuthContext] Removed the local data from this phone');
        } catch (error) {
          console.error('[AuthContext] Removing the local data failed:', errorForLog(error));
        }
      }
      console.log('[AuthContext] Signed out');
    } finally {
      signingOutRef.current = false;
    }
  }, [applyUser]);

  const updateUser = useCallback(
    async (userData: SessionUser) => {
      // Never bring a user back after sign-out (a late save or switch reply).
      if (!userRef.current) {
        console.warn('[AuthContext] updateUser ignored: nobody is signed in');
        return;
      }
      const next = withoutTokens(userData);
      persistUser(next);
      applyUser(next);
    },
    [applyUser],
  );

  const refreshRights = useCallback(async () => {
    const current = userRef.current;
    // Pending accounts get 401 from this route by design: the waiting room asks instead.
    if (!current || current.authorized === false) return;
    if (rightsInFlightRef.current) return rightsInFlightRef.current;

    const version = userVersionRef.current;
    const run = (async () => {
      const reply = await fetchServerUser(current.id);
      if (reply) lastRightsAtRef.current = Date.now();

      const latest = userRef.current;
      if (!latest || latest.id !== current.id) return;

      const decision = decideRightsRefresh(latest, reply);
      if (decision.kind === 'signOut') {
        console.log(`[AuthContext] The server ended this session (${decision.reason}); signing out`);
        // Too old for this server: the one full screen says it (App.tsx), from the moment the
        // sign-in form would show. Local data is treated as for any session the server ended.
        if (sessionEndHasOwnScreen(decision.reason)) appTooOld.saidBy(getBaseUrl());
        await logout();
        if (!sessionEndHasOwnScreen(decision.reason)) {
          Alert.alert(SESSION_ENDED_TITLE, sessionEndedMessage(decision.reason));
        }
        return;
      }
      if (decision.kind === 'update') {
        // The user changed while the request ran (a switch, a save): the answer may be
        // older than that change. The next check reads it again.
        if (userVersionRef.current !== version) return;
        console.log('[AuthContext] Rights changed on the server; updating');
        persistUser(decision.user);
        applyUser(decision.user);
      }
    })();

    rightsInFlightRef.current = run;
    try {
      await run;
    } catch (error) {
      console.warn('[AuthContext] Rights check failed:', errorForLog(error));
    } finally {
      rightsInFlightRef.current = null;
    }
  }, [applyUser, logout]);

  const markApproved = useCallback(async () => {
    const current = userRef.current;
    if (!current) return;
    const approved: SessionUser = { ...current, authorized: true };
    persistUser(approved);
    applyUser(approved);
    // No sync token was issued while pending: PowerSyncService fetches one from
    // /api/auth/refresh-powersync when it connects.
    maybeStartSync(approved);
    // Approval may come with other changes (specialties, admin): read them now.
    await refreshRights();
  }, [applyUser, maybeStartSync, refreshRights]);

  // Rights on launch (and for anyone signed in without a fresh answer), and on
  // foreground at most every 5 minutes.
  const userId = user?.id;
  const userAuthorized = user?.authorized;
  useEffect(() => {
    if (!userId || userAuthorized === false) return;
    if (shouldRefreshRights(lastRightsAtRef.current, Date.now())) void refreshRights();

    const onChange = (next: AppStateStatus) => {
      if (next !== 'active') return;
      if (shouldRefreshRights(lastRightsAtRef.current, Date.now())) void refreshRights();
    };
    const subscription = AppState.addEventListener('change', onChange);
    return () => subscription.remove();
  }, [userId, userAuthorized, refreshRights]);

  // A request was refused (401): ask the server whether this session is still good.
  useEffect(
    () =>
      sessionEvents.onUnauthorized(() => {
        const last = lastRightsAtRef.current;
        if (last !== null && Date.now() - last < UNAUTHORIZED_CHECK_GAP_MS) return;
        void refreshRights();
      }),
    [refreshRights],
  );

  // The server's profile now states a higher data shape number than this app's (it was
  // updated while this session was open): ask the server about the session, once. It answers
  // "too old" and the session ends through the one path above; the profile alone ends nothing.
  useEffect(() => {
    if (!userId || userAuthorized === false) return;
    let asked = false;
    const check = () => {
      if (asked) return;
      if (dataShapeStanding(orgProfileStore.getSnapshot().profile) !== 'app_too_old') return;
      asked = true;
      void refreshRights();
    };
    check();
    return orgProfileStore.subscribe(check);
  }, [userId, userAuthorized, refreshRights]);

  const value = useMemo<AuthContextType>(
    () => ({
      isAuthenticated: !!user,
      isRestoring,
      user,
      login,
      markApproved,
      logout,
      updateUser,
      refreshRights,
      startDataSync,
    }),
    [user, isRestoring, login, markApproved, logout, updateUser, refreshRights, startDataSync],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
