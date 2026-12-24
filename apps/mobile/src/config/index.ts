// Environment configuration for mobile app
import { Platform, Settings } from 'react-native';
import { storage } from '../utils/storage';
import { normalizeServerAddress } from '../utils/serverAddress';
import { usableAddress } from '../utils/encryptedTransport';
import { accountEntry, countAccounts, parseAccounts, withAccount } from '../utils/signOutData';
import {
  addRecentServer,
  parseRecentServers,
  parseStoredServices,
  planUpgrade,
  removeRecentServer,
  resolveServiceUrls,
  type RecentServer,
  type ServerServices,
} from '../utils/serverRegistry';

// Detect if running in development or production
const __DEV__ = process.env.NODE_ENV === 'development';

// Localhost address based on platform
const LOCALHOST = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';

// ---------------------------------------------------------------------------
// Server registry
// ---------------------------------------------------------------------------
// The app can point at more than one backend ("server"). This used to be locked
// to production; it is now a small registry persisted in MMKV so an admin/tester
// can point the app at a custom host from Settings — e.g. a new server's IP
// during a migration, or a QA environment. A "server" is really four URLs: the
// web app, its /api, a websocket, and the PowerSync sync service.

export type ServerId = 'production' | 'custom';

export interface ServerUrls {
  BASE_URL: string;
  API_URL: string;
  WS_URL: string;
  POWERSYNC_URL: string;
  // Object storage has two distinct URLs: the S3 API endpoint the backend uses
  // to read/write media (never touched by the app directly), and this one — the
  // RustFS admin console UI, which an admin opens in a browser.
  STORAGE_ADMIN_URL: string;
  // LiveKit SFU signalling endpoint for video consults. Always wss:// in
  // production — iOS ATS forbids cleartext, so a ws:// value only works
  // against a local dev server.
  LIVEKIT_URL: string;
}

export interface CustomServerConfig {
  baseUrl: string;
  powersyncUrl?: string;
}

// Storage keys for the active server selection + the user-entered custom server.
const ACTIVE_SERVER_KEY = '@fajr_emr:activeServer';
const CUSTOM_SERVER_KEY = '@fajr_emr:customServer';
// Organization sign-in (docs/features/organization-sign-in-plan.md):
// whether a server was ever chosen on this phone (new installs ask for one first),
const SERVER_CHOSEN_KEY = '@fajr_emr:serverChosen';
// up to 5 recently used servers,
const RECENT_SERVERS_KEY = '@fajr_emr:recentServers';
// the service addresses each server advertises in /api/org/profile (D4),
const SERVER_SERVICES_PREFIX = '@fajr_emr:serverServices:';
// which server and person the local database's data belongs to (D3),
const LOCAL_DATA_SERVER_KEY = '@fajr_emr:localDataServer';
const LAST_USER_BY_SERVER_KEY = '@fajr_emr:lastUserByServer';
// Every account (server + user id) that signed in on this phone: the sign-out question
// suggests removing patient data once there was more than one.
const ACCOUNTS_ON_PHONE_KEY = '@fajr_emr:accountsOnPhone';
// and whether the one-time upgrade for older installs has run.
const ORG_SIGN_IN_UPGRADE_KEY = '@fajr_emr:orgSignInUpgradeDone';

/**
 * The public demo server (docs/features/demo-mode-contract.md, section 6). The address is
 * only where "Try the demo" points: whether a server IS a demo comes from its organization
 * profile (`demo` in /api/org/profile), never from this address.
 */
export const DEMO_SERVER_URL = 'https://demo.firstline.care';

// The built-in server (also exposed as API_CONFIG.PROD for legacy callers). It is Firstline's
// demo server, not an organization: new installs ask for their organization's address first.
// firstline.care itself is the public site and serves no API.
const PRODUCTION_URLS: ServerUrls = {
  BASE_URL: DEMO_SERVER_URL,
  API_URL: `${DEMO_SERVER_URL}/api`,
  WS_URL: DEMO_SERVER_URL.replace(/^https:/, 'wss:'),
  POWERSYNC_URL: 'https://sync.firstline.care',
  STORAGE_ADMIN_URL: 'https://storage-admin.firstline.care',
  LIVEKIT_URL: 'wss://livekit.firstline.care',
};

/**
 * Best-effort guess of the PowerSync URL when a custom server doesn't specify one.
 * PowerSync runs on a different host/port than the web app:
 *   - explicit port (http://1.2.3.4:3000)  → swap it for :6061
 *   - otherwise (https://x.org)             → assume a "sync." subdomain
 * When in doubt, enter the PowerSync URL explicitly in the switcher.
 */
const guessPowerSyncUrl = (base: string): string => {
  const portMatch = base.match(/^(https?:\/\/[^/:]+):(\d+)$/);
  if (portMatch) return `${portMatch[1]}:6061`;
  return base.replace(/^(https?:\/\/)/, '$1sync.');
};

/**
 * Same idea for the RustFS admin console, which is not on the web app's host:
 *   - explicit port (http://1.2.3.4:3000)  → swap it for :9001 (RustFS console)
 *   - otherwise (https://x.org)             → assume a "storage-admin." subdomain
 * In production that subdomain sits behind oauth2-proxy, so it must be opened in
 * the system browser (SSO cookies) rather than an in-app WebView.
 */
const guessStorageAdminUrl = (base: string): string => {
  const portMatch = base.match(/^(https?:\/\/[^/:]+):(\d+)$/);
  if (portMatch) return `${portMatch[1]}:9001`;
  return base.replace(/^(https?:\/\/)/, '$1storage-admin.');
};

/**
 * Same idea for the LiveKit SFU, which is its own service on its own host:
 *   - explicit port (http://1.2.3.4:3000)  → swap it for :7880 (LiveKit HTTP)
 *   - otherwise (https://x.org)             → assume a "livekit." subdomain
 * Always returned as a ws/wss URL — the client connects over WebSocket.
 *
 * Note this is the SFU, not the patient-facing /call page on the web app.
 */
const guessLiveKitUrl = (base: string): string => {
  const toWs = (url: string) =>
    url.replace(/^http(s?):\/\//, (_m, s: string) => (s ? 'wss://' : 'ws://'));

  const portMatch = base.match(/^(https?:\/\/[^/:]+):(\d+)$/);
  if (portMatch) return toWs(`${portMatch[1]}:7880`);
  return toWs(base.replace(/^(https?:\/\/)/, '$1livekit.'));
};

/**
 * Derive the service URLs from a single base URL, e.g. "http://5.161.10.20:3000".
 * The PowerSync URL can be overridden explicitly since it usually lives elsewhere.
 */
export const deriveServerUrls = (
  baseInput: string,
  powersyncOverride?: string,
): ServerUrls => {
  const base = baseInput.trim().replace(/\/+$/, '');
  const wsBase = base.replace(/^http(s?):\/\//, (_m, s: string) =>
    s ? 'wss://' : 'ws://',
  );
  const powersync = powersyncOverride?.trim()
    ? powersyncOverride.trim().replace(/\/+$/, '')
    : guessPowerSyncUrl(base);
  return {
    BASE_URL: base,
    API_URL: `${base}/api`,
    WS_URL: wsBase,
    POWERSYNC_URL: powersync,
    STORAGE_ADMIN_URL: guessStorageAdminUrl(base),
    LIVEKIT_URL: guessLiveKitUrl(base),
  };
};

/**
 * Development builds on iOS only: pick the server from launch arguments, so a simulator can be
 * pointed at a local stack before anyone signs in (Settings → Server is only reachable after login).
 *
 *   xcrun simctl launch <udid> <bundle id> -firstlineServer http://localhost:3000 \
 *     -firstlinePowerSync http://localhost:6061
 *
 * iOS exposes launch arguments through NSUserDefaults, which React Native's `Settings` reads.
 */
const applyLaunchArgServer = (): void => {
  if (!__DEV__ || Platform.OS !== 'ios') return;
  try {
    const baseUrl = Settings.get('firstlineServer');
    if (typeof baseUrl !== 'string' || !baseUrl) return;
    const powersyncUrl = Settings.get('firstlinePowerSync');
    setCustomServer({
      baseUrl,
      powersyncUrl: typeof powersyncUrl === 'string' ? powersyncUrl : undefined,
    });
    setActiveServer('custom');
    markServerChosen();
  } catch {
    // Launch arguments are optional; ignore anything unexpected.
  }
};

/** The currently-selected server id (defaults to production). */
export const getActiveServerId = (): ServerId => {
  try {
    return storage.getString(ACTIVE_SERVER_KEY) === 'custom'
      ? 'custom'
      : 'production';
  } catch {
    return 'production';
  }
};

/** The user-entered custom server, if any. */
export const getCustomServer = (): CustomServerConfig | null => {
  try {
    const raw = storage.getString(CUSTOM_SERVER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomServerConfig;
    return parsed?.baseUrl ? parsed : null;
  } catch {
    return null;
  }
};

/** Persist (but do not activate) the custom server config. */
export const setCustomServer = (config: CustomServerConfig): void => {
  storage.set(
    CUSTOM_SERVER_KEY,
    JSON.stringify({
      baseUrl: config.baseUrl.trim(),
      powersyncUrl: config.powersyncUrl?.trim() || undefined,
    }),
  );
};

/** Select which server the app should talk to. */
export const setActiveServer = (id: ServerId): void => {
  storage.set(ACTIVE_SERVER_KEY, id);
};

// ---------------------------------------------------------------------------
// Choosing the organization's server (organization sign-in plan, Phase A)
// ---------------------------------------------------------------------------

/** Normalized key for a server address (scheme://host[:port]). */
const serverKey = (baseUrl: string): string => {
  const n = normalizeServerAddress(baseUrl);
  return n.ok ? n.baseUrl : baseUrl.trim().replace(/\/+$/, '').toLowerCase();
};

/** True once a server was chosen on this phone (or it was in use before this version). */
export const isServerChosen = (): boolean => {
  try {
    return storage.getBoolean(SERVER_CHOSEN_KEY) === true;
  } catch {
    return false;
  }
};

export const markServerChosen = (): void => {
  storage.set(SERVER_CHOSEN_KEY, true);
};

/** Recently used servers, newest first (at most 5). */
export const getRecentServers = (): RecentServer[] => {
  try {
    return parseRecentServers(storage.getString(RECENT_SERVERS_KEY));
  } catch {
    return [];
  }
};

export const rememberRecentServer = (baseUrl: string, displayName: string | null): void => {
  const next = addRecentServer(getRecentServers(), {
    baseUrl,
    displayName,
    lastUsedAt: Date.now(),
  });
  storage.set(RECENT_SERVERS_KEY, JSON.stringify(next));
};

export const forgetRecentServer = (baseUrl: string): void => {
  storage.set(RECENT_SERVERS_KEY, JSON.stringify(removeRecentServer(getRecentServers(), baseUrl)));
};

/**
 * Forget a server: it leaves the recent list, and when it is the one the app points at,
 * the app asks for an address again on the first screen. Callers sign out and clear the
 * local database themselves (see services/DemoService for leaving the demo).
 */
export const forgetServer = (baseUrl: string): void => {
  const base = serverKey(baseUrl);
  const wasActive = getActiveBaseUrl() === base;
  forgetRecentServer(base);
  if (wasActive) storage.remove(SERVER_CHOSEN_KEY);
};

/** The service addresses a server advertised (null when it never said). */
export const getServerServices = (baseUrl: string): ServerServices | null => {
  try {
    return parseStoredServices(storage.getString(SERVER_SERVICES_PREFIX + serverKey(baseUrl)));
  } catch {
    return null;
  }
};

/**
 * Store what a server advertises in /api/org/profile `services`. Undefined (an older
 * server, or a profile without the block) forgets what was stored.
 */
export const setServerServices = (
  baseUrl: string,
  services: ServerServices | null | undefined,
): void => {
  const k = SERVER_SERVICES_PREFIX + serverKey(baseUrl);
  if (!services) {
    storage.remove(k);
    return;
  }
  storage.set(k, JSON.stringify({ powersync: services.powersync, livekit: services.livekit }));
};

export interface ChooseServerOptions {
  /** The organization's name, for the recent list (null for older servers). */
  displayName?: string | null;
  /** What the server advertised; undefined leaves the stored value alone. */
  services?: ServerServices | null;
  /**
   * Manual PowerSync address from Settings. Undefined keeps the current one when the
   * server stays the same and drops it otherwise; '' removes it.
   */
  powersyncOverride?: string;
}

/**
 * Point the app at a server and remember it. Callers deal with sign-out and the local
 * database first (D3; see services/LocalDataGuard).
 */
export const chooseServer = (baseUrl: string, options: ChooseServerOptions = {}): void => {
  const base = serverKey(baseUrl);
  if (base === PRODUCTION_URLS.BASE_URL && !options.powersyncOverride) {
    setActiveServer('production');
  } else {
    const existing = getCustomServer();
    const sameAsSaved = !!existing && serverKey(existing.baseUrl) === base;
    const powersyncUrl =
      options.powersyncOverride !== undefined
        ? options.powersyncOverride || undefined
        : sameAsSaved
          ? existing?.powersyncUrl
          : undefined;
    setCustomServer({ baseUrl: base, powersyncUrl });
    setActiveServer('custom');
  }
  if (options.services !== undefined) setServerServices(base, options.services);
  markServerChosen();
  rememberRecentServer(base, options.displayName ?? null);
};

/** Who and where the local database's data belongs to (D3). */
export interface LocalDataOwner {
  /** The server the data came from; null when the database is empty or unknown. */
  server: string | null;
  /** The last person who signed in, per server. */
  lastUserByServer: Record<string, string>;
}

export const getLocalDataOwner = (): LocalDataOwner => {
  let lastUserByServer: Record<string, string> = {};
  try {
    const raw = storage.getString(LAST_USER_BY_SERVER_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && v) lastUserByServer[k] = v;
      }
    }
  } catch {
    lastUserByServer = {};
  }
  let server: string | null = null;
  try {
    server = storage.getString(LOCAL_DATA_SERVER_KEY) || null;
  } catch {
    server = null;
  }
  return { server, lastUserByServer };
};

/** Someone signed in: the local data now belongs to them, on this server. */
export const recordLocalDataOwner = (baseUrl: string, userId: string): void => {
  const base = serverKey(baseUrl);
  const { lastUserByServer } = getLocalDataOwner();
  lastUserByServer[base] = userId;
  storage.set(LAST_USER_BY_SERVER_KEY, JSON.stringify(lastUserByServer));
  storage.set(LOCAL_DATA_SERVER_KEY, base);
  const accounts = parseAccounts(storage.getString(ACCOUNTS_ON_PHONE_KEY));
  storage.set(ACCOUNTS_ON_PHONE_KEY, JSON.stringify(withAccount(accounts, accountEntry(base, userId))));
};

/** How many accounts have signed in on this phone (as far as it knows). */
export const countAccountsOnPhone = (): number => {
  let recorded: string[] = [];
  try {
    recorded = parseAccounts(storage.getString(ACCOUNTS_ON_PHONE_KEY));
  } catch {
    recorded = [];
  }
  return countAccounts(recorded, getLocalDataOwner().lastUserByServer);
};

/** The local database was cleared: it belongs to no one. The per-server users stay. */
export const clearLocalDataOwner = (): void => {
  storage.remove(LOCAL_DATA_SERVER_KEY);
};

/** The active server's base URL, normalized. */
export const getActiveBaseUrl = (): string => serverKey(getActiveServerUrls().BASE_URL);

/**
 * First start of this version. Installs that were used before (a stored user or token, a
 * server setting, a local database) keep their server: it's marked as chosen, so nobody
 * is asked for an address or signed out. New installs choose a server first.
 */
const runOrgSignInUpgrade = (): void => {
  try {
    let storedUserId: string | null = null;
    try {
      const raw = storage.getString('user');
      const parsed = raw ? JSON.parse(raw) : null;
      storedUserId = typeof parsed?.id === 'string' && parsed.id ? parsed.id : null;
    } catch {
      storedUserId = null;
    }
    const otherSigns = [
      'auth_token',
      'authToken',
      ACTIVE_SERVER_KEY,
      CUSTOM_SERVER_KEY,
      // Set the first time PowerSync opened its database on this phone.
      'sqlcipher_migrated',
    ].some((k) => storage.contains(k));

    const plan = planUpgrade({
      alreadyDone: storage.getBoolean(ORG_SIGN_IN_UPGRADE_KEY) === true,
      storedUserId,
      hasOtherSignsOfUse: otherSigns,
      activeBaseUrl: getActiveServerUrls().BASE_URL,
    });
    if (!plan) return;
    if (plan.markChosen) markServerChosen();
    // So "Change" on the sign-in form lists the server this install was using.
    if (plan.localDataServer) rememberRecentServer(plan.localDataServer, null);
    if (plan.localDataServer) {
      storage.set(LOCAL_DATA_SERVER_KEY, plan.localDataServer);
      if (plan.localDataUserId) {
        storage.set(
          LAST_USER_BY_SERVER_KEY,
          JSON.stringify({ [plan.localDataServer]: plan.localDataUserId }),
        );
      }
    }
    storage.set(ORG_SIGN_IN_UPGRADE_KEY, true);
  } catch (error) {
    console.warn('[config] Organization sign-in upgrade failed:', error);
  }
};

/** Resolve the URLs for the currently-active server. */
export const getActiveServerUrls = (): ServerUrls => {
  if (getActiveServerId() === 'custom') {
    const custom = getCustomServer();
    if (custom?.baseUrl) {
      // A release build skips a stored http:// PowerSync address (utils/encryptedTransport.ts).
      const powersyncOverride = usableAddress(custom.powersyncUrl?.trim()) ?? undefined;
      return resolveServiceUrls(
        deriveServerUrls(custom.baseUrl, powersyncOverride),
        getServerServices(custom.baseUrl),
        !!powersyncOverride,
      );
    }
  }
  // Like any other server, use the sync and call addresses it advertises.
  return resolveServiceUrls(PRODUCTION_URLS, getServerServices(PRODUCTION_URLS.BASE_URL), false);
};

// Order matters: the upgrade looks at the stored server before launch arguments change it.
runOrgSignInUpgrade();
applyLaunchArgServer();

export interface ActiveServerInfo {
  id: ServerId;
  label: string;
  urls: ServerUrls;
}

/** Human-facing description of the active server, for display in Settings. */
export const getActiveServerInfo = (): ActiveServerInfo => {
  const id = getActiveServerId();
  return {
    id,
    label: id === 'custom' ? 'Custom' : 'Production',
    urls: getActiveServerUrls(),
  };
};

// API Configuration
export const API_CONFIG = {
  // Development URLs (local web server)
  DEV: {
    BASE_URL: `http://${LOCALHOST}:3000`,
    API_URL: `http://${LOCALHOST}:3000/api`,
    WS_URL: `ws://${LOCALHOST}:3000`,
    POWERSYNC_URL: `http://${LOCALHOST}:6061`,
    STORAGE_ADMIN_URL: `http://${LOCALHOST}:9001`,
  },

  // Production URLs
  PROD: PRODUCTION_URLS,

  // The active server's URLs — production by default, or a custom server the
  // user selected in Settings. Read fresh on every access so new requests pick
  // up a server switch immediately (long-lived connections like PowerSync are
  // re-initialized on the sign-out that a switch triggers).
  get current(): ServerUrls {
    return getActiveServerUrls();
  },
};

// Auth Configuration
export const AUTH_CONFIG = {
  // NextAuth endpoints
  ENDPOINTS: {
    SIGNIN: '/auth/callback/credentials',
    SIGNOUT: '/auth/signout',
    SESSION: '/auth/session',
    CSRF: '/auth/csrf',
  },

  // Session configuration
  SESSION_TIMEOUT: 14 * 24 * 60 * 60 * 1000, // 14 days in milliseconds

  // Token storage keys
  STORAGE_KEYS: {
    USER: '@fajr_emr:user',
    TOKEN: '@fajr_emr:token',
    SESSION: '@fajr_emr:session',
  },
};

// Database Configuration
export const DB_CONFIG = {
  NAME: 'firstline-emr',

  // Sync Gateway configuration (optional)
  SYNC_GATEWAY: {
    URL: __DEV__
      ? 'ws://localhost:4984/firstline-emr'
      : 'wss://your-sync-gateway-url.com/firstline-emr',
    ENABLED: false, // Set to true when you have Sync Gateway setup
  },
};

// App Configuration
export const APP_CONFIG = {
  NAME: 'Firstline',
  VERSION: '1.0.0',

  // Feature flags
  FEATURES: {
    OFFLINE_MODE: true,
    BIOMETRIC_AUTH: true, // Passkey/biometric authentication enabled
    GOOGLE_SIGNIN: false, // Enable when implementing Google Sign-In
    AUTO_SYNC: false, // Enable when Sync Gateway is configured
  },

  // Network configuration
  NETWORK: {
    TIMEOUT: 30000, // 30 seconds
    RETRY_ATTEMPTS: 3,
    RETRY_DELAY: 1000, // 1 second
  },
};

// Translation model download config
export const TRANSLATION_CONFIG = {
  // API endpoint path for getting signed download URLs
  DOWNLOAD_URL_PATH: '/translation-models/download-url',
  // Model directions
  DIRECTIONS: ['ar-en', 'en-ar'] as const,
  // Local storage directory name (under DocumentDirectoryPath)
  MODELS_DIR: 'translation-models',
};

// Environment helpers — retained for backward compatibility. The app now uses a
// server registry (see getActiveServer* above) instead of a dev/prod toggle, so
// these report production and setEnvironment is a no-op.
export const setEnvironment = (_env: 'development' | 'production'): void => {};

export const getEnvironment = (): 'development' | 'production' => 'production';

// Export helper function to get API URL
export const getApiUrl = (endpoint: string = ''): string => {
  return endpoint
    ? `${API_CONFIG.current.API_URL}${endpoint}`
    : API_CONFIG.current.API_URL;
};

// Export helper function to get base URL
export const getBaseUrl = (): string => {
  return API_CONFIG.current.BASE_URL;
};

// Export helper function to get the object storage admin console URL
export const getStorageAdminUrl = (): string => {
  return API_CONFIG.current.STORAGE_ADMIN_URL;
};

export default {
  API_CONFIG,
  AUTH_CONFIG,
  DB_CONFIG,
  APP_CONFIG,
  getApiUrl,
  getBaseUrl,
  getStorageAdminUrl,
  setEnvironment,
  getEnvironment,
  getActiveServerId,
  getActiveServerInfo,
  getActiveServerUrls,
  getCustomServer,
  setActiveServer,
  setCustomServer,
  deriveServerUrls,
  isServerChosen,
  chooseServer,
  getRecentServers,
};
