// apps/mobile/src/services/powersync/PowerSyncService.ts
// Comprehensive PowerSync service for offline-first data synchronization

import {
  PowerSyncDatabase,
  SyncStatus,
  CrudEntry,
  UploadQueueStats,
  CommonPowerSyncDatabase,
  LogLevels,
  type PowerSyncLogger,
  SyncStreamConnectionMethod,
} from '@powersync/react-native';
import { storageUtils } from '../../utils/storage';
import { toApiPayload } from '../../utils/apiPayload';
import { TokenStorage } from '../TokenStorage';
import { getOrCreateEncryptionKey, deleteEncryptionKey } from '../EncryptionKeyManager';
import { migrateToCipherDb } from './migrateToCipherDb';
import { DB_NAME, dbFileExists, deleteDbFiles } from './dbFiles';
import { groupChangesByTable, uploadRouteFor, UploadRetryError } from './uploadRoutes';
import {
  fetchForUpload,
  NOT_SENT_MESSAGE,
  retryUnexpectedFailure,
  throwForFailedAnswer,
  UploadRefusedError,
  type ServerErrorClock,
} from './uploadOutcome';
import {
  OFFLINE_LINK_CODE_NOT_SENT,
  refusedEntryLabel,
  uploadRefusalStore,
  type UploadRefusal,
} from './uploadRefusals';
import { sessionEvents } from '../sessionEvents';
import { phoneAppHeaders } from '../phoneApp';
import { updateRequired } from '../updateRequired';
import { claimEvents } from '../offlineClaimEvents';
import { lostClaimText, readClaimAnswer } from '../../utils/offlineClaims';
import { LIST_ITEMS_TABLE, uploadListItemChange } from './listItemUpload';
import { ENCOUNTERS_TABLE, OBSERVATIONS_TABLE, uploadVisitChange, type VisitTable } from './visitUpload';
import { isAnesthesiaUploadTable, uploadAnesthesiaChange } from './anesthesiaUpload';
import { buildDraftRequest, sendDraftRequest, DRAFTS_TABLE, DRAFT_SEEN_TABLE, type DraftLocalRow } from './draftUpload';
import { DRUG_SHEET_TABLE, uploadSheetChange } from './drugSheetUpload';
import { SHEET_TYPED_OF_ROW_SQL } from '../../utils/drugSheet/rows';
import {
  holdStatements,
  UNSENT_ALL_SQL,
  unsentFromRows,
  type UnsentChange,
} from '../../utils/anesthesia/unsent';
import { UNSENT_TABLE } from '../../utils/anesthesia/rows';
import { readingUndoStore, visitUndoStore } from '../../utils/visitUndo';
import { ListenerRegistry } from '../../utils/listenerRegistry';
import {
  NOTHING_UNSENT,
  OFFLINE_QUEUE_TABLE,
  type QueuedSendCount,
  type UnsentOnPhone,
} from '../../utils/unsentOnPhone';
import { errorForLog } from '../../utils/logSafe';

/** The counts behind PowerSyncService.readUnsentOnDisk, from an open database. */
async function readUnsent(db: Pick<PowerSyncDatabase, 'getAll'>): Promise<UnsentOnPhone> {
  const crud = await db.getAll<{ count: number }>('SELECT COUNT(*) as count FROM ps_crud');
  const queued = await db.getAll<QueuedSendCount>(
    `SELECT operation, table_name AS tableName, COUNT(*) AS count
     FROM ${OFFLINE_QUEUE_TABLE} GROUP BY operation, table_name`,
  );
  // Refused anesthesia changes the phone holds until they are sent again (utils/anesthesia/unsent.ts).
  const held = await db.getAll<{ count: number }>(`SELECT COUNT(*) as count FROM ${UNSENT_TABLE}`);
  return { changes: crud[0]?.count || 0, queued, heldAnesthesia: held[0]?.count || 0 };
}

/** The held anesthesia changes and what names them, behind readHeldAnesthesiaOnDisk. */
export interface HeldAnesthesiaOnDisk {
  held: UnsentChange[];
  patients: Record<string, unknown>[];
  cases: Record<string, unknown>[];
}

const NO_HELD_ANESTHESIA: HeldAnesthesiaOnDisk = { held: [], patients: [], cases: [] };

/** Only the columns the copy names a patient and a case by: no contact details, no notes. */
async function readHeldAnesthesia(db: Pick<PowerSyncDatabase, 'getAll'>): Promise<HeldAnesthesiaOnDisk> {
  const held = unsentFromRows(await db.getAll<Record<string, unknown>>(UNSENT_ALL_SQL));
  if (held.length === 0) return NO_HELD_ANESTHESIA;
  const cases = await db.getAll<Record<string, unknown>>(
    `SELECT id, patient_id, operation, planned_on, started_at, created_at FROM surgical_cases
     WHERE id IN (SELECT case_id FROM ${UNSENT_TABLE})`,
  );
  const patients = await db.getAll<Record<string, unknown>>(
    `SELECT id, first_name, last_name, mrn FROM patients
     WHERE id IN (SELECT patient_id FROM ${UNSENT_TABLE})
        OR id IN (SELECT patient_id FROM surgical_cases WHERE id IN (SELECT case_id FROM ${UNSENT_TABLE}))`,
  );
  return { held, patients, cases };
}

/**
 * Raised when an operation exceeds its bound. Distinct from a real failure:
 * a hang and an error need different recovery, so callers must be able to tell
 * them apart.
 */
class PowerSyncTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} did not complete within ${ms}ms`);
    this.name = 'PowerSyncTimeoutError';
  }
}

/**
 * Race a promise against a timeout.
 *
 * Hermes has no AbortSignal.timeout(), hence the manual race. A late
 * settlement is deliberately swallowed — once the race is lost nobody is
 * listening, and an unhandled rejection surfacing minutes later as a redbox is
 * worse than no signal at all.
 */
function withTimeout<T>(operation: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new PowerSyncTimeoutError(label, ms)), ms);
  });
  operation.catch(() => {});
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer));
}

// Opening a database is lazy: the PowerSyncDatabase constructor returns before
// SQLite has touched the file, so a database the native layer cannot read does
// NOT throw there. It surfaces as initialization never completing — observed
// 2026-08-22, where a stale DB left db.connect() pending forever with no error,
// fetchCredentials never reached, and an app that looked healthy but silently
// never synced. Proving readiness explicitly, with a bound, is what makes that
// state recoverable instead of terminal.
//
// Generous relative to reality (a healthy open completes in ~1s) because the
// recovery is destructive: crossing it deletes the database, losing any
// un-uploaded ps_crud rows. Prefer a long wait over wiping a working database
// on a loaded device.
const DB_READY_TIMEOUT_MS = 45_000;

// Non-destructive. A stalled connect is a network condition, not a corrupt
// database, and the SDK retries on its own — so this only stops a hang from
// blocking the steps that run after initialize().
const CONNECT_TIMEOUT_MS = 60_000;

// Sign-out and "remove data" wait this long for the sync to stop and the database to close.
// The SDK's disconnect() waits for the running sync attempt to end; with SDK 2.1.0 an attempt
// whose connection closed while opening never ended, so sign-out waited forever and the
// data was never removed (fixed in the SDK since; __tests__/syncSdkWebSocket.test.ts).
// Past this, sign-out goes on without it.
const RELEASE_TIMEOUT_MS = 10_000;

// PowerSync Service Events
export interface PowerSyncServiceEvents {
  onSyncStatusChange: (status: SyncStatus) => void;
  onUploadQueueChange: (stats: UploadQueueStats) => void;
  onConflict: (conflict: any) => void;
  onError: (error: Error) => void;
  onConnected: () => void;
  onDisconnected: () => void;
}

// PowerSync Configuration
export interface PowerSyncConfig {
  serverUrl: string;
  authToken?: string;
  schema: any; // PowerSync schema
  syncIntervalMs?: number;
  retryAttempts?: number;
  uploadChunkSize?: number;
}

// Conflict Resolution Strategy
export enum ConflictResolutionStrategy {
  CLIENT_WINS = 'client_wins',
  SERVER_WINS = 'server_wins',
  MANUAL = 'manual',
  MERGE = 'merge',
}

// Conflict Resolution Result
export interface ConflictResolutionResult {
  resolved: boolean;
  data?: any;
  strategy: ConflictResolutionStrategy;
  error?: string;
}

// Sync Statistics
export interface SyncStatistics {
  totalSyncTime: number;
  recordsSynced: number;
  conflictsResolved: number;
  errors: number;
  lastSyncTimestamp: Date;
  averageSyncDuration: number;
}

// PowerSync Service Class
export class PowerSyncService {
  private db: PowerSyncDatabase | null = null;
  private config: PowerSyncConfig | null = null;
  private isInitialized = false;
  private isConnecting = false;
  private busyErrorCount = 0;
  private isResettingDb = false;
  private isReconnecting = false;       // Guard against duplicate reconnect() calls
  private reconnectAttempts = 0;        // Exponential backoff counter
  private lastDisconnectTime: number | null = null; // Cooldown after disconnect
  private syncStatus: SyncStatus = {
    connected: false,
    options: {},
    clientImplementation: 'mock',
    connecting: false,
    lastSyncedAt: undefined,
    dataFlowStatus: 'stopped',
    crudUploadStatus: 'stopped',
    clientId: 'mock-client',
  } as any;
  // Any number of listeners per event (ST-17): several hook instances register at once.
  private eventListeners = new ListenerRegistry<PowerSyncServiceEvents>();
  // Multi-subscriber status fan-out.
  //
  // Separate from `eventListeners` above (which was single-slot until ST-17); this is
  // what useSyncStatus uses.
  //
  // Subscribing here rather than to db.registerListener() directly also survives
  // resetDatabase(), which swaps in a brand-new PowerSyncDatabase — a listener
  // held on the old instance would silently go dead.
  private statusSubscribers = new Set<(status: SyncStatus) => void>();
  // Dev-only: timestamp of the last status log, to show the interval between changes
  private lastStatusLogAt = 0;
  private conflictResolvers: Map<
    string,
    (conflict: any) => Promise<ConflictResolutionResult>
  > = new Map();
  private syncStatistics: SyncStatistics = {
    totalSyncTime: 0,
    recordsSynced: 0,
    conflictsResolved: 0,
    errors: 0,
    lastSyncTimestamp: new Date(),
    averageSyncDuration: 0,
  };

  // Registry for note deletes — stores patient_id before DELETE so upload handler can use it
  private pendingNoteDeletes = new Map<string, string>();

  /** Call before deleting a note so the upload handler knows the patient_id */
  registerPendingNoteDelete(noteId: string, patientId: string) {
    this.pendingNoteDeletes.set(noteId, patientId);
  }

  /** Peek at the pending patient_id without removing it (retry-safe) */
  private getPendingNoteDelete(noteId: string): string | undefined {
    return this.pendingNoteDeletes.get(noteId);
  }

  /** Remove entry only after successful upload */
  private clearPendingNoteDelete(noteId: string): void {
    this.pendingNoteDeletes.delete(noteId);
  }

  // Patients created (PUT) in the batch being uploaded: a list item for one of them may get
  // a 404 that clears once the patient is on the server (listItemUpload.ts).
  private batchPatientCreates = new Set<string>();
  // 404 retries per list-item CRUD entry, so one that can never succeed stops blocking.
  private listItemNotFoundAttempts = new Map<string, number>();
  // Same, for visit and vitals uploads (visitUpload.ts)
  private visitNotFoundAttempts = new Map<string, number>();
  // Anesthesia cases created (PUT) in the batch being uploaded, and 404 retries per entry
  // (anesthesiaUpload.ts)
  private batchCaseCreates = new Set<string>();
  private anesthesiaNotFoundAttempts = new Map<string, number>();
  // When each change first got a 5xx answer (uploadOutcome.ts gives up after a while)
  private serverErrorSince: ServerErrorClock = new Map();
  // Singleton instance
  private static instance: PowerSyncService;
  static getInstance(): PowerSyncService {
    if (!PowerSyncService.instance) {
      PowerSyncService.instance = new PowerSyncService();
    }
    return PowerSyncService.instance;
  }

  // Initialize PowerSync
  async initialize(config: PowerSyncConfig): Promise<void> {
    // If already initialized with a different server URL, force reinitialize
    if (this.config && this.config.serverUrl !== config.serverUrl) {
      console.log('[PowerSync] Server URL changed from', this.config.serverUrl, 'to', config.serverUrl, '— reinitializing');
      await this.releaseDatabase();
    } else if (this.isInitialized || this.isConnecting) {
      // Hot-reload resilience: if initialized but DB is disconnected,
      // the JS runtime restarted while the native SQLite handle survived.
      // Do a clean reconnect instead of returning early.
      if (this.isInitialized && this.db && !this.db.connected) {
        console.log('[PowerSync] Stale singleton detected (initialized but disconnected) — reconnecting');
        try {
          await this.reconnect();
        } catch (error) {
          console.error('[PowerSync] Stale singleton reconnect failed:', errorForLog(error));
        }
        return;
      }
      console.warn('PowerSyncService already initialized or initializing');
      return;
    }

    // A handle left open by disconnect(): close it, or a second database opens on the
    // same file next to it.
    if (this.db) {
      console.log('[PowerSync] Closing the previous database handle before opening again');
      await this.releaseDatabase();
    }

    try {
      this.isConnecting = true;
      this.config = config;

      // Migrate from unencrypted DB (one-time, deletes old fajr-emr.db)
      await migrateToCipherDb();

      // Initialize PowerSync with encrypted SQLite database (SQLCipher via op-sqlite)
      const encryptionKey = await getOrCreateEncryptionKey();

      try {
        // v2 removed the open-factory from the public API: op-sqlite is bundled
        // into @powersync/react-native and open options move onto `database`
        // directly. SQLCipher is unchanged — same sqliteOptions.encryptionKey,
        // same "op-sqlite": { "sqlcipher": true } in package.json.
        this.db = new PowerSyncDatabase({
          schema: config.schema,
          database: { dbFilename: DB_NAME, sqliteOptions: { encryptionKey } },
          logger: this.createSdkLogger(),
        });
        // Not redundant with the constructor above: this is where an unreadable
        // database actually reveals itself, either by throwing or by never
        // settling. Without the bound, the latter is indistinguishable from a
        // slow start and initialization simply never returns.
        await withTimeout(
          this.db.waitForReady(),
          DB_READY_TIMEOUT_MS,
          'Database initialization',
        );
      } catch (dbError) {
        // Reached when the database cannot be opened or read — a lost or
        // rotated encryption key, or a native SQLCipher change the existing
        // file predates.
        const hung = dbError instanceof PowerSyncTimeoutError;
        console.warn(
          hung
            ? '[PowerSync] Database did not become ready — treating as unreadable and resetting'
            : '[PowerSync] Encrypted DB failed to open — resetting:',
          errorForLog(dbError),
        );

        // Delete before discarding the key. These paths used to be built from
        // DocumentDirectoryPath while op-sqlite writes under Library, so nothing
        // was removed — and dropping the key then left the surviving database
        // permanently unopenable.
        const removed = await deleteDbFiles(DB_NAME);
        console.warn(`[PowerSync] Removed ${removed.length} unreadable DB file(s)`);
        await deleteEncryptionKey();
        const newKey = await getOrCreateEncryptionKey();
        this.db = new PowerSyncDatabase({
          schema: config.schema,
          database: { dbFilename: DB_NAME, sqliteOptions: { encryptionKey: newKey } },
          logger: this.createSdkLogger(),
        });

        // If a database we just created from nothing still will not come ready,
        // the problem is not the file. Fail loudly rather than looping.
        await withTimeout(
          this.db.waitForReady(),
          DB_READY_TIMEOUT_MS,
          'Database initialization (after reset)',
        );
        console.log('[PowerSync] Recovered with fresh encrypted DB');
      }

      console.log('[PowerSync] Database initialized with SQLCipher encryption');

      // Set up event listeners
      this.setupEventListeners();

      // Connect to PowerSync server
      await this.connect();

      this.isInitialized = true;
      this.isConnecting = false;

      console.log('✅ PowerSyncService initialized successfully');
      this.eventListeners.emit('onConnected');
    } catch (error) {
      this.isConnecting = false;
      console.error('❌ PowerSyncService initialization failed:', errorForLog(error));
      this.eventListeners.emit('onError', error as Error);
      throw error;
    }
  }

  // Transport for the sync stream.
  //
  // The SDK defaults to WEB_SOCKET (RSocket over WS). On that transport the
  // stream is torn down every ~4-40s with `Closed. Original cause [Error: Stream
  // end encountered]` and no download/upload error, then reconnects on the SDK's
  // 5s retry — the server sees it as "client closing stream", the client sees the
  // socket closed by the peer, and neither side reports a fault.
  //
  // The same server holds an HTTP sync stream open indefinitely (verified: 150s
  // with clean ~20s keepalives), so HTTP is the natural A/B to localise the fault
  // — but switching to it is NOT just this constant. AbstractRemote.postStreamRaw
  // throws on `!res.body`, and React Native's built-in fetch never populates
  // `body`; that requires the `react-native-fetch-api` polyfill (plus a streams
  // polyfill) installed and applied in index.js, which this app does not have.
  // Setting HTTP without those breaks sync entirely rather than degrading.
  private static readonly CONNECTION_METHOD = SyncStreamConnectionMethod.WEB_SOCKET;

  // Single source of truth for connect arguments — initialize(), reconnect() and
  // resetDatabase() all connect, and they must not drift apart on transport.
  //
  // These are two separate arguments: db.connect(connector, options). They used to
  // be merged into one object passed as the connector, which meant
  // connectionMethod was never read — the SDK only duck-types fetchCredentials /
  // uploadData off the first argument. That happened to be harmless because
  // WEB_SOCKET is the SDK default anyway, but it silently discarded anything put
  // there, so keep them apart.
  private buildConnector() {
    return {
      fetchCredentials: this.fetchCredentials.bind(this),
      uploadData: this.uploadData.bind(this),
    };
  }

  private buildConnectOptions() {
    return {
      connectionMethod: PowerSyncService.CONNECTION_METHOD,
    };
  }

  // Dev-only: surface the PowerSync SDK's own connection diagnostics.
  //
  // The SDK explains every stream teardown through its internal logger
  // ('Stream input empty', 'Token will expire soon; reconnect', 'No data received
  // on WebSocket in 30000ms, closing connection', ...), but nothing in this app
  // ever configured that logger, so those messages were being discarded — which
  // is why a graceful disconnect looks like it comes from nowhere.
  //
  // DEBUG level is a firehose (every sync line), so the handler forwards only
  // connection-relevant messages.
  private static readonly RELEVANT_LOG =
    /stream|socket|token|reconnect|credential|connect|abort|clos|retry|expir/i;

  private static readonly LEVEL_NAMES: Record<number, string> = {
    [LogLevels.trace]: 'TRACE',
    [LogLevels.debug]: 'DEBUG',
    [LogLevels.info]: 'INFO',
    [LogLevels.warn]: 'WARN',
    [LogLevels.error]: 'ERROR',
  };

  /**
   * The logger handed to PowerSyncDatabase.
   *
   * v2 dropped the js-logger dependency: there is no global logger to
   * configure and no setHandler, so this is passed per database rather than
   * installed once. That is an improvement — the previous version mutated a
   * global base logger through an `any` cast, which is why nothing in this app
   * reliably received the SDK's own diagnostics.
   *
   * DEBUG is a firehose (every sync line), so in dev only connection-relevant
   * messages are forwarded. In production the SDK's chatter would be noise, so
   * only warnings and above pass, unfiltered.
   */
  private createSdkLogger(): PowerSyncLogger {
    if (!__DEV__) {
      return {
        log: ({ level, message, error }) => {
          if (level < LogLevels.warn) return;
          console.warn(`[PowerSyncSDK] ${message}`, error ?? '');
        },
      };
    }

    console.log('🛰️ PowerSync SDK connection logging enabled (dev only)');
    return {
      log: ({ level, message, error }) => {
        const text = error ? `${message} ${String(error)}` : message;
        if (!PowerSyncService.RELEVANT_LOG.test(text)) return;
        const name = PowerSyncService.LEVEL_NAMES[level] ?? String(level);
        console.log(`🛰️ [PowerSyncSDK/${name}] ${text}`);
      },
    };
  }

  // Connect to PowerSync server
  private async connect(): Promise<void> {
    if (!this.db || !this.config) {
      throw new Error('PowerSyncService not initialized');
    }

    try {
      console.log('🔌 Attempting to connect to PowerSync...');
      console.log('🌐 Server URL:', this.config.serverUrl);

      // Test server accessibility first
      try {
        console.log('🔍 Testing PowerSync server accessibility...');
        const testController = new AbortController();
        const testTimeoutId = setTimeout(() => testController.abort(), 5000);
        const testResponse = await fetch(
          `${this.config.serverUrl}/probes/liveness`,
          {
            method: 'GET',
            signal: testController.signal,
          },
        );
        clearTimeout(testTimeoutId);
        console.log(
          '✅ PowerSync server is accessible, status:',
          testResponse.status,
        );
      } catch (testError) {
        console.warn(
          '⚠️ PowerSync server accessibility test failed:',
          errorForLog(testError),
        );
        console.warn(
          '⚠️ This might be OK if server does not expose health endpoint',
        );
      }

      // Connect to PowerSync server.
      //
      // Bounded but non-fatal: a stalled connect used to leave initialize()
      // pending forever, which silently skipped everything downstream of it —
      // the user_settings seeding of data_sync_wifi_only and
      // SyncNetworkController.start() among them. The SDK keeps retrying in the
      // background, so carrying on with local data beats blocking on it.
      try {
        await withTimeout(
          this.db.connect(this.buildConnector(), this.buildConnectOptions()),
          CONNECT_TIMEOUT_MS,
          'Connect',
        );
      } catch (connectError) {
        if (!(connectError instanceof PowerSyncTimeoutError)) throw connectError;
        console.warn(
          '[PowerSync] Connect timed out — continuing offline; the SDK will keep retrying',
        );
      }

      // Report what is actually true, not what was attempted. connect() can
      // return having timed out, and claiming success there is exactly how a
      // silently-never-syncing state stays invisible in the logs.
      console.log(
        this.db.connected
          ? '🔗 Connected to PowerSync server'
          : '🔌 PowerSync not connected yet — proceeding with local data',
      );
    } catch (error) {
      console.error('❌ PowerSync connection failed:', errorForLog(error));
      console.error('📋 Error details:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined,
        serverUrl: this.config.serverUrl,
        hasToken: !!this.config.authToken,
      });
      console.error(
        '💡 Troubleshooting tips:',
        '\n  1. Check PowerSync server is running: docker ps | grep powersync',
        '\n  2. Verify server URL is correct for your platform',
        '\n  3. Check JWT token is valid and includes admin claim',
        '\n  4. Review PowerSync server logs: docker logs powersync-server',
      );
      throw error;
    }
  }

  // Refresh the PowerSync token using the auth token
  private async refreshPowerSyncToken(): Promise<string | null> {
    const authToken = TokenStorage.getAuthToken();
    if (!authToken) {
      console.warn('⚠️ No auth token available to refresh PowerSync token');
      return null;
    }

    try {
      const getApiUrl = await this.loadGetApiUrl();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const response = await fetch(getApiUrl('/auth/refresh-powersync'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          ...phoneAppHeaders(),
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        // Below the server's minimum build: the update notice holds and no token is used.
        if (await updateRequired.noteAnswer(response)) {
          TokenStorage.clearPowerSyncToken();
          return null;
        }
        console.error('❌ PowerSync token refresh failed:', response.status);
        // The session token was refused: let AuthContext ask the server why.
        if (response.status === 401) sessionEvents.emitUnauthorized();
        return null;
      }

      const data = await response.json();
      if (data.success && data.powerSyncToken) {
        TokenStorage.setPowerSyncToken(data.powerSyncToken);
        console.log('✅ PowerSync token refreshed successfully');
        return data.powerSyncToken;
      }

      console.error('❌ PowerSync token refresh returned no token');
      return null;
    } catch (error) {
      console.error(
        '❌ PowerSync token refresh error:',
        errorForLog(error),
      );
      return null;
    }
  }

  // Fetch authentication credentials
  private async fetchCredentials(): Promise<{
    endpoint: string;
    token: string;
  }> {
    if (!this.config) {
      throw new Error('PowerSyncService not configured');
    }
    // Below the server's minimum build: no token until the app is updated.
    updateRequired.stopSyncIfHeld();

    // Get PowerSync-specific token from secure storage
    let token: string | undefined =
      TokenStorage.getPowerSyncToken() || undefined;

    // If no token or token needs refresh, try to refresh it (and once per launch anyway, so
    // the server sees this build and can say it is below its minimum)
    if (!token || TokenStorage.needsPowerSyncRefresh() || updateRequired.askServerOnce()) {
      console.log('🔄 PowerSync token missing or needs refresh, refreshing...');
      const refreshedToken = await this.refreshPowerSyncToken();
      if (refreshedToken) {
        token = refreshedToken;
      }
      updateRequired.stopSyncIfHeld();
    }

    // Fallback 1: Try config token (for backward compatibility)
    if (!token) {
      token = this.config.authToken;
      if (token) {
        console.log('⚠️ Using config.authToken (fallback)');
      }
    }

    // Fallback 2: Try legacy storage (for backward compatibility)
    if (!token) {
      token = storageUtils.getToken() || undefined;
      if (token) {
        console.log('⚠️ Using legacy storage token (fallback)');
      }
    }

    if (!token) {
      console.error('❌ No PowerSync token available');
      console.error(
        '💡 Tip: User may need to log out and log back in to get PowerSync token',
      );
      throw new Error('No PowerSync token available');
    }

    return {
      endpoint: this.config.serverUrl,
      token,
    };
  }

  // Handle data uploads. A batch is marked done only when every change in it is settled:
  // sent, or refused or given up and listed in the sync sheet. Anything else keeps the whole
  // batch queued and the SDK calls this again, so every upload must be safe to send twice.
  //
  //   a change is …                               the batch
  //   sent (2xx)                                  goes on
  //   refused by the server (most 4xx)            goes on; the change is listed (uploadRefusals)
  //   to be sent again (no answer, 401, 408,      stops and stays queued, the changes already
  //     429, a 5xx for up to 15 minutes,          sent included
  //     no session token)
  //   failing inside the app (an error that is    stops and stays queued for up to 15 minutes;
  //     not an answer)                            then the change is given up and listed, and
  //                                               the batch goes on
  //
  // Until the sync rig's F6 a batch was marked done once one table had gone through, whatever
  // had happened in the others ("per-table error isolation"): the changes of a table that
  // threw left the queue unsent. That rule kept one failing change from holding all the others
  // back; the 15 minutes do that now.
  private async uploadData(db: CommonPowerSyncDatabase): Promise<void> {
    try {
      const batch = await db.getCrudBatch();
      if (!batch || batch.crud.length === 0) {
        return;
      }

      console.log(`📤 Uploading ${batch.crud.length} changes to server`);

      // Group changes by table for batch processing (patients before their list items)
      const changesByTable = this.groupChangesByTable(batch.crud);
      this.batchPatientCreates = new Set(
        batch.crud
          .filter(c => c.table === 'patients' && c.op === 'PUT')
          .map(c => c.id),
      );
      this.batchCaseCreates = new Set(
        batch.crud
          .filter(c => c.table === 'surgical_cases' && c.op === 'PUT')
          .map(c => c.id),
      );

      for (const [table, changes] of changesByTable.entries()) {
        try {
          await this.processTableChanges(table, changes);
        } catch (error) {
          // Keep the whole batch queued (don't complete it): the SDK sends it again, and
          // nothing in it or after it is lost.
          if (error instanceof UploadRetryError) {
            console.warn(`🔁 Upload of '${table}' will be retried: ${error.message}`);
            // Refused as not signed in: AuthContext asks the server about the session (at
            // most every 30 s) and ends it when it is over. Without this the SDK sends the
            // same change again until some other request notices that the session ended.
            if (error.status === 401) sessionEvents.emitUnauthorized();
          } else {
            console.error(`❌ Upload failed for table '${table}':`, errorForLog(error));
          }
          throw error;
        }
      }

      await batch.complete();
      console.log(`✅ Upload batch completed: ${changesByTable.size} tables`);
    } catch (error) {
      console.error('❌ Upload failed:', errorForLog(error));
      throw error;
    }
  }

  // Group CRUD changes by table (first-seen order; see uploadRoutes.groupChangesByTable)
  private groupChangesByTable(changes: CrudEntry[]): Map<string, CrudEntry[]> {
    return groupChangesByTable(changes);
  }

  // getApiUrl, loaded lazily to avoid a circular import with config. A method of its own so
  // the connector tests can supply it (jest doesn't run dynamic import() without a VM flag).
  private async loadGetApiUrl(): Promise<(path: string) => string> {
    const { getApiUrl } = await import('../../config');
    return getApiUrl;
  }

  // Process changes for a specific table, one after the other. Returns when each is sent,
  // or dropped and listed; throws when the batch must stay queued (see uploadData).
  private async processTableChanges(
    table: string,
    changes: CrudEntry[],
  ): Promise<void> {
    console.log(`📤 Processing ${changes.length} changes for table: ${table}`);

    // Get auth token for API calls. Without one nothing can be sent, so everything stays
    // queued. Sign-out gets here: it clears the tokens before it closes the database, and an
    // upload may be between two tables at that moment.
    const token = TokenStorage.getAuthToken();
    if (!token) {
      console.warn('⚠️ No auth token available for upload');
      throw new UploadRetryError('no session token');
    }

    // Import getApiUrl dynamically to avoid circular dependency
    const getApiUrl = await this.loadGetApiUrl();

    let succeeded = 0;
    let refused = 0;
    let givenUp = 0;

    for (const change of changes) {
      try {
        await this.processChange(table, change, token, getApiUrl);
        succeeded++;
      } catch (error) {
        // Stop here: this change and everything after it go again with the batch.
        if (error instanceof UploadRetryError) throw error;
        // Refused for good: it leaves the queue, and the sync sheet lists it (DB-6).
        if (error instanceof UploadRefusedError) {
          refused++;
          console.warn(`⚠️ ${change.op} ${table}/${change.id} refused by the server (${error.status}); dropped`);
          uploadRefusalStore.record({
            table,
            op: change.op,
            recordId: change.id,
            status: error.status,
            message: error.serverMessage,
            at: new Date().toISOString(),
            ...(await this.describeRefusedChartEntry(table, change)),
          });
          continue;
        }
        // An error of the app itself, not an answer of the server. Going on would mark the
        // change done unsent, so it goes again with the batch (the next line throws), until
        // it has failed for so long that it must stop holding the others back.
        const msg = error instanceof Error ? error.message : String(error);
        console.error(`❌ Record ${change.id} in ${table} failed: ${msg}`);
        this.uploadIo(change, table).retryOrGiveUp();
        givenUp++;
        uploadRefusalStore.record({
          table,
          op: change.op,
          recordId: change.id,
          status: 0,
          message: NOT_SENT_MESSAGE,
          at: new Date().toISOString(),
          ...(await this.describeRefusedChartEntry(table, change)),
        });
      }
    }

    console.log(
      `📤 Table '${table}': ${succeeded} succeeded, ${refused} refused, ${givenUp} given up out of ${changes.length}`,
    );
  }

  // For the sync sheet's line about a refused list entry, visit, vital or lab result: what
  // kind of entry it was and whose chart it was for. Read from the phone's own rows, which
  // are still there (PowerSync puts the server's state back only once the queue is empty).
  // Best effort: without them the line names the table only.
  private async describeRefusedChartEntry(
    table: string,
    change: CrudEntry,
  ): Promise<Pick<UploadRefusal, 'entry' | 'patientName'>> {
    if (table !== LIST_ITEMS_TABLE && table !== ENCOUNTERS_TABLE && table !== OBSERVATIONS_TABLE) return {};
    const row = await this.localRowOrNull(table, change.id);
    const patientName = await this.localPatientName(change.opData?.patient_id ?? row?.patient_id);
    return {
      entry: refusedEntryLabel(table, change.op, change.opData, row),
      ...(patientName ? { patientName } : {}),
    };
  }

  // The name of a patient as this phone holds it: the chart, or its row in the patient list
  // when the chart is no longer on this phone. Empty when neither is there.
  private async localPatientName(patientId: unknown): Promise<string> {
    const patient =
      typeof patientId === 'string'
        ? (await this.localRowOrNull('patients', patientId)) ?? (await this.localRowOrNull('patient_list', patientId))
        : null;
    return [patient?.first_name, patient?.last_name].filter(Boolean).join(' ');
  }

  private async localRowOrNull(table: string, id: string): Promise<Record<string, unknown> | null> {
    try {
      const rows = await this.db?.getAll<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ? LIMIT 1`, [id]);
      return rows?.[0] ?? null;
    } catch {
      return null;
    }
  }

  // Process a single change and sync to API
  private async processChange(
    table: string,
    change: CrudEntry,
    token: string,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    const { op, opData } = change;
    const recordId = change.id;

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // How this table uploads: uploadRoutes.ts (a guard test keeps it complete)
    const route = uploadRouteFor(table);
    if (!route) {
      console.warn(`⚠️ No upload route for table: ${table}, skipping sync`);
      return;
    }

    if (route.kind === 'serverWrittenOnly') {
      console.log(`⏭️ Skipping ${table} upload (server-written only: ${route.reason})`);
      return;
    }

    if (route.kind === 'special') {
      switch (route.handler) {
        // Notes: API uses /patient/{patientId}/notes/doctor-notes
        case 'notes':
          await this.processNoteChange(change, headers, getApiUrl);
          return;
        // Care team: API uses /patient/care-team
        case 'patient_care_team':
          await this.processCareTeamChange(change, headers, getApiUrl);
          return;
        // Link codes: only the server makes them; a row an earlier build queued is not sent
        case 'telegram_link_codes':
          await this.processTelegramLinkCodeChange(change);
          return;
        // Clinical list items: /patient/{patientId}/list-items (listItemUpload.ts)
        case 'patient_list_items':
          await this.processListItemChange(change, headers, getApiUrl);
          return;
        // Visits and vitals: /patient/{patientId}/encounters, /observations (visitUpload.ts)
        case 'patient_encounters':
        case 'patient_observations':
          await this.processVisitChange(route.handler, change, headers, getApiUrl);
          return;
        // The anesthesia record: /anesthesia/cases and /anesthesia/{entries} (anesthesiaUpload.ts)
        case 'anesthesia':
          await this.processAnesthesiaChange(table, change, headers, getApiUrl);
          return;
        // A planner's case-list draft: PUT /my-cases/drafts, or discard (draftUpload.ts)
        case 'case_list_drafts':
          await this.processDraftChange(change, headers, getApiUrl);
          return;
        // A mission's drugs sheet: PUT /anesthesia/drug-sheet, part by part (drugSheetUpload.ts)
        case 'mission_drug_sheet_rows':
          await this.processDrugSheetChange(change, headers, getApiUrl);
          return;
      }
    }

    const endpoint = route.endpoint;
    const { send, fail } = this.uploadIo(change, table);

    switch (op) {
      case 'PUT': { // New record created locally — POST to create on server
        const apiData = this.convertToApiFormat(table, opData);
        apiData.id = recordId; // include the local ID so server uses it

        // Patients created locally (drafts or published) need POST, not PATCH
        if (table === 'patients') {
          console.log(`📤 Syncing CREATE to POST ${endpoint} (id: ${recordId})`);
          const createResponse = await send(getApiUrl(endpoint), {
            method: 'POST',
            headers,
            body: JSON.stringify(apiData),
          });
          if (createResponse.status === 409) {
            // Already there (an earlier try went through): send it as an update
            console.log(`⚠️ Patient ${recordId} already exists, falling back to PATCH`);
            const patchResponse = await send(getApiUrl(`${endpoint}/${recordId}`), {
              method: 'PATCH',
              headers,
              body: JSON.stringify(apiData),
            });
            if (!patchResponse.ok) await fail(patchResponse);
          } else if (!createResponse.ok) {
            await fail(createResponse);
          }
          console.log(`✅ CREATE synced successfully for ${table}/${recordId}`);
        } else {
          // Other tables: keep original PUT → PATCH behavior
          console.log(`📤 Syncing UPDATE to ${endpoint}/${recordId}`);
          const updateResponse = await send(getApiUrl(`${endpoint}/${recordId}`), {
            method: 'PATCH',
            headers,
            body: JSON.stringify(apiData),
          });
          if (!updateResponse.ok) await fail(updateResponse);
          console.log(`✅ UPDATE synced successfully for ${table}/${recordId}`);
        }
        break;
      }

      case 'PATCH': { // Partial update
        console.log(`📤 Syncing PATCH to ${endpoint}/${recordId}`);
        const patchResponse = await send(getApiUrl(`${endpoint}/${recordId}`), {
          method: 'PATCH',
          headers,
          body: JSON.stringify(this.convertToApiFormat(table, opData)),
        });
        if (!patchResponse.ok) await fail(patchResponse);
        console.log(`✅ PATCH synced successfully for ${table}/${recordId}`);
        break;
      }

      case 'DELETE': {
        console.log(`📤 Syncing DELETE to ${endpoint}/${recordId}`);
        const deleteResponse = await send(getApiUrl(`${endpoint}/${recordId}`), {
          method: 'DELETE',
          headers,
        });
        // 404 = already deleted on server, treat as success
        if (!deleteResponse.ok && deleteResponse.status !== 404) await fail(deleteResponse);
        console.log(`✅ DELETE synced successfully for ${table}/${recordId}`);
        break;
      }

      default:
        console.warn(`⚠️ Unknown operation type: ${op} for table ${table}`);
    }
  }

  // Failure handling shared by the upload handlers (uploadOutcome.ts). The key names the change
  // for the 5xx clock; `what` is for log lines (no field values).
  private uploadIo(change: CrudEntry, table: string) {
    const key = `${change.clientId ?? ''}:${change.op}:${change.id}`;
    const what = `${change.op} ${table}/${change.id}`;
    return {
      send: (url: string, init: RequestInit) => fetchForUpload(what, () => fetch(url, init)),
      fail: (res: Response) => throwForFailedAnswer(what, key, res, this.serverErrorSince),
      retryOrGiveUp: () => retryUnexpectedFailure(what, key, this.serverErrorSince),
    };
  }

  // My cases drafts: the request rules live in draftUpload.ts. The draft is read from the local
  // row (a PATCH carries only changed columns); a discard takes its mission and day from the
  // local `case_draft_seen` row, which is removed once the server has the discard.
  private async processDraftChange(
    change: CrudEntry,
    headers: Record<string, string>,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    const localRow = await this.localRowOrNull(DRAFTS_TABLE, change.id);
    const seen = await this.localRowOrNull(DRAFT_SEEN_TABLE, change.id);
    const seenAt = typeof seen?.seen_edited_at === 'string' ? seen.seen_edited_at : null;
    const seenIso = seenAt ? new Date(Date.parse(seenAt.includes('T') ? seenAt : seenAt.replace(' ', 'T'))) : null;
    const plan = buildDraftRequest(change.op, {
      localRow: localRow as DraftLocalRow | null,
      opData: change.opData ?? null,
      seenEditedAt: seenIso && !Number.isNaN(seenIso.getTime()) ? seenIso.toISOString() : null,
      discardOf:
        seen && typeof seen.day === 'string'
          ? { missionId: typeof seen.mission_id === 'string' && seen.mission_id ? seen.mission_id : null, day: seen.day }
          : null,
    });
    const outcome = await sendDraftRequest(`${change.op} ${DRAFTS_TABLE}/${change.id}`, plan, {
      fetch: (url, init) => fetch(url, init),
      apiUrl: getApiUrl,
      headers,
    });
    if (outcome === 'done' && change.op === 'DELETE' && this.db) {
      await this.db.execute(`DELETE FROM ${DRAFT_SEEN_TABLE} WHERE id = ?`, [change.id]);
    }
  }

  // A mission's drugs sheet: the request, retry and refusal rules live in drugSheetUpload.ts.
  // The parts are read from the local row and its `drug_sheet_typed` notes; the server's answer
  // (a refusal, a unit that changed, the day's clashes) is kept in `drug_sheet_said`.
  private async processDrugSheetChange(
    change: CrudEntry,
    headers: Record<string, string>,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    await uploadSheetChange(
      { op: change.op, id: change.id },
      {
        fetch: (url, init) => fetch(url, init),
        apiUrl: getApiUrl,
        headers,
        loadLocalRow: id => this.localRowOrNull(DRUG_SHEET_TABLE, id),
        loadTyped: async rowId => (await this.db?.getAll<Record<string, unknown>>(SHEET_TYPED_OF_ROW_SQL, [rowId])) ?? [],
        store: async statements => {
          if (!this.db) throw new Error('The local database is not open.');
          await this.db.writeTransaction(async tx => {
            for (const s of statements) await tx.execute(s.sql, s.params as any[]);
          });
        },
      },
    );
  }

  // Telegram link codes: only the server makes them (rig finding F2). A row here was queued by
  // an earlier build, which made a code offline and showed it. Sending the row only asked the
  // server for a new, different code, so the code read out never worked. It is not sent; the
  // sync sheet says that code will not work. The server manages the rows' state otherwise.
  private async processTelegramLinkCodeChange(change: CrudEntry): Promise<void> {
    if (change.op !== 'PUT') return;
    console.warn(`⚠️ telegram_link_codes/${change.id}: a code made offline by an earlier build; not sent`);
    const patientName = await this.localPatientName(change.opData?.patient_id);
    uploadRefusalStore.record({
      table: 'telegram_link_codes',
      op: change.op,
      recordId: change.id,
      status: 0,
      message: OFFLINE_LINK_CODE_NOT_SENT,
      at: new Date().toISOString(),
      ...(patientName ? { patientName } : {}),
    });
  }

  // Clinical list items: the request, retry and refusal rules live in listItemUpload.ts.
  // Throws UploadRetryError when the change must go again (the batch then stays queued), and
  // UploadRefusedError when the server refused it for good (dropped and listed).
  private async processListItemChange(
    change: CrudEntry,
    headers: Record<string, string>,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    await uploadListItemChange(
      { op: change.op, id: change.id, opData: change.opData, clientId: change.clientId },
      {
        fetch: (url, init) => fetch(url, init),
        apiUrl: getApiUrl,
        headers,
        loadLocalRow: async id => {
          if (!this.db) return null;
          const rows = await this.db.getAll<{ patient_id: string | null }>(
            `SELECT patient_id FROM ${LIST_ITEMS_TABLE} WHERE id = ? LIMIT 1`,
            [id],
          );
          return rows[0] ?? null;
        },
        isPatientPending: patientId => this.batchPatientCreates.has(patientId),
        notFoundAttempts: this.listItemNotFoundAttempts,
      },
    );
  }

  // Visits and vitals: the request, retry and refusal rules live in visitUpload.ts.
  // Throws UploadRetryError when the change must go again (the batch then stays queued), and
  // UploadRefusedError when the server refused it for good (dropped and listed).
  private async processVisitChange(
    table: VisitTable,
    change: CrudEntry,
    headers: Record<string, string>,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    await uploadVisitChange(
      table,
      { op: change.op, id: change.id, opData: change.opData, clientId: change.clientId },
      {
        fetch: (url, init) => fetch(url, init),
        apiUrl: getApiUrl,
        headers,
        loadLocalRow: async (t, id) => {
          if (!this.db) return null;
          const rows = await this.db.getAll<{ patient_id: string | null }>(
            `SELECT patient_id FROM ${t} WHERE id = ? LIMIT 1`,
            [id],
          );
          return rows[0] ?? null;
        },
        isPatientPending: patientId => this.batchPatientCreates.has(patientId),
        notFoundAttempts: this.visitNotFoundAttempts,
        // Q95: the chart offers the undo once the server has the removal.
        onVisitRemoved: (id, removedAt) => visitUndoStore.removalUploaded(id, removedAt),
        onVisitRemovalRefused: id => visitUndoStore.removalRefused(id),
        // Q108: the same for a single vital or lab result.
        onReadingRemoved: (id, removedAt) => readingUndoStore.removalUploaded(id, removedAt),
        onReadingRemovalRefused: id => readingUndoStore.removalRefused(id),
      },
    );
  }

  // This phone's id, sent with a change of who is charting an anesthesia case. A method of its
  // own so the connector tests can supply it (the native module isn't there under jest).
  private async loadDeviceId(): Promise<string> {
    const { getDeviceId } = await import('../deviceId');
    return getDeviceId();
  }

  // The anesthesia record: the request, retry and refusal rules live in anesthesiaUpload.ts.
  // A change the server refuses for good is neither retried nor dropped: it is kept in the
  // local-only table `anesthesia_unsent` (utils/anesthesia/unsent.ts), so the case can show it.
  // Throws UploadRetryError when the change must go again (the batch then stays queued).
  private async processAnesthesiaChange(
    table: string,
    change: CrudEntry,
    headers: Record<string, string>,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    if (!isAnesthesiaUploadTable(table)) return;
    await uploadAnesthesiaChange(
      table,
      { op: change.op, id: change.id, opData: change.opData, clientId: change.clientId },
      {
        fetch: (url, init) => fetch(url, init),
        apiUrl: getApiUrl,
        headers,
        deviceId: () => this.loadDeviceId(),
        loadLocalRow: async (t, id) => {
          if (!this.db) return null;
          const rows = await this.db.getAll<Record<string, unknown>>(`SELECT * FROM ${t} WHERE id = ? LIMIT 1`, [id]);
          return rows[0] ?? null;
        },
        isParentPending: ({ caseId, patientId }) =>
          (!!caseId && this.batchCaseCreates.has(caseId)) || (!!patientId && this.batchPatientCreates.has(patientId)),
        notFoundAttempts: this.anesthesiaNotFoundAttempts,
        hold: async refused => {
          if (!this.db) throw new Error('The local database is not open.');
          const statements = holdStatements(refused, new Date().toISOString());
          await this.db.writeTransaction(async tx => {
            for (const s of statements) await tx.execute(s.sql, s.params as any[]);
          });
        },
      },
    );
  }

  // Special handler for notes: API endpoint requires patient_id in URL path
  private async processNoteChange(
    change: CrudEntry,
    headers: Record<string, string>,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    const { op, opData } = change;
    const recordId = change.id;
    const { send, fail } = this.uploadIo(change, 'notes');
    // For DELETE ops, opData is null — use pre-registered lookup (peek, don't consume yet)
    let patientId = opData?.patient_id;
    if (!patientId && op === 'DELETE') {
      patientId = this.getPendingNoteDelete(recordId);
    }

    // For PATCH ops, opData only has changed columns — query local DB for patient_id
    if (!patientId && op === 'PATCH' && this.db) {
      try {
        const rows = await this.db.getAll<{ patient_id: string }>(
          `SELECT patient_id FROM notes WHERE id = ? LIMIT 1`,
          [recordId],
        );
        patientId = rows[0]?.patient_id;
      } catch (e) {
        console.warn('Could not query patient_id for note PATCH:', errorForLog(e));
      }
    }

    if (!patientId) {
      console.error(`❌ Notes record missing patient_id for ${op}, cannot sync (id: ${recordId})`);
      return;
    }

    const noteId = opData?.id || recordId;
    const noteEndpoint = `/patient/${patientId}/notes/doctor-notes`;

    switch (op) {
      case 'PUT': // New note created locally
      case 'PATCH': { // Note updated locally
        console.log(`📤 Syncing note ${op} to ${noteEndpoint}`);
        const apiData = this.convertToApiFormat('notes', opData);
        apiData.noteId = noteId;
        let response = await send(getApiUrl(noteEndpoint), {
          method: 'PATCH',
          headers,
          body: JSON.stringify(apiData),
        });
        // 409: the server doesn't have this note (its create was lost) and an edit carries
        // only the changed columns, so send the whole local note once (DB-12).
        if (response.status === 409 && op === 'PATCH' && this.db) {
          const rows = await this.db.getAll<Record<string, unknown>>(
            `SELECT * FROM notes WHERE id = ? LIMIT 1`,
            [recordId],
          );
          if (rows[0]) {
            const full = this.convertToApiFormat('notes', rows[0]);
            full.noteId = noteId;
            console.log(`📤 Note ${noteId} isn't on the server: sending the whole note`);
            response = await send(getApiUrl(noteEndpoint), {
              method: 'PATCH',
              headers,
              body: JSON.stringify(full),
            });
          }
        }
        if (!response.ok) await fail(response);
        console.log(`✅ Note synced successfully: ${noteId}`);
        break;
      }
      case 'DELETE': {
        console.log(`📤 Syncing note DELETE to ${noteEndpoint}`);
        const response = await send(getApiUrl(noteEndpoint), {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ noteId }),
        });
        // 404 = note already gone on server → treat as success (idempotent delete)
        if (!response.ok && response.status !== 404) await fail(response);
        this.clearPendingNoteDelete(recordId);
        console.log(`✅ Note deleted successfully: ${noteId}`);
        break;
      }
      default:
        console.warn(`⚠️ Unknown operation type: ${op} for notes`);
    }
  }

  // Special handler for care team: API endpoint at /patient/care-team
  private async processCareTeamChange(
    change: CrudEntry,
    headers: Record<string, string>,
    getApiUrl: (path: string) => string,
  ): Promise<void> {
    const { op, opData } = change;
    const recordId = change.id;
    const { send, fail } = this.uploadIo(change, 'patient_care_team');
    const careTeamEndpoint = '/patient/care-team';

    switch (op) {
      case 'PUT':
      case 'PATCH': {
        console.log(`📤 Syncing care team ${op} to ${careTeamEndpoint}`);
        const apiData = this.convertToApiFormat('patient_care_team', opData);
        apiData.id = recordId;
        const method = op === 'PUT' ? 'POST' : 'PATCH';
        const response = await send(getApiUrl(careTeamEndpoint), {
          method,
          headers,
          body: JSON.stringify(apiData),
        });
        if (!response.ok) await fail(response);
        const result = await response.json().catch(() => ({}));
        // Taking the lead is a claim (utils/offlineClaims.ts): the same answer reader and notice
        // as "I can take it" on a case call. Lost = another clinician took the lead meanwhile;
        // the server keeps the care team conflict and the person is told.
        const answer = readClaimAnswer('lead', response.status, result);
        if (answer.kind === 'lost' && opData?.patient_id) {
          console.warn('⚠️ Care team conflict detected for a patient');
          claimEvents.notice({ recordId: String(opData.patient_id), ...lostClaimText('lead', '', null) });
        }
        console.log(`✅ Care team synced successfully: ${recordId}`);
        break;
      }
      case 'DELETE': {
        console.log(`📤 Syncing care team DELETE`);
        const response = await send(getApiUrl(`${careTeamEndpoint}?id=${recordId}`), {
          method: 'DELETE',
          headers,
        });
        if (!response.ok) await fail(response);
        console.log(`✅ Care team deleted successfully: ${recordId}`);
        break;
      }
      default:
        console.warn(`⚠️ Unknown operation type: ${op} for patient_care_team`);
    }
  }

  // Convert SQLite column names (snake_case) to API format (camelCase); JSON stored as
  // text (patient phone, specialties, note content) goes out as objects/arrays.
  private convertToApiFormat(table: string, data: any): any {
    return toApiPayload(table, data);
  }

  // Set up event listeners
  private setupEventListeners(): void {
    if (!this.db) return;

    // TODO: Replace with actual PowerSync listeners when dependencies are installed
    // Sync status listener
    this.db.registerListener({
      statusChanged: (status: SyncStatus) => {
        this.syncStatus = status;
        this.eventListeners.emit('onSyncStatusChange', status);
        this.statusSubscribers.forEach(cb => {
          try {
            cb(status);
          } catch (err) {
            console.error('[PowerSync] status subscriber threw:', errorForLog(err));
          }
        });
        if (__DEV__) {
          // Flat string, not an object — the Metro/debugger log bridge renders a
          // nested object as a bare "Object", which makes this line useless when
          // diagnosing connection flapping.
          const df: any = status.dataFlowStatus ?? {};
          const sinceLast =
            this.lastStatusLogAt > 0
              ? `+${((Date.now() - this.lastStatusLogAt) / 1000).toFixed(1)}s`
              : 'first';
          this.lastStatusLogAt = Date.now();
          console.log(
            `🔄 Sync status [${sinceLast}] connected=${status.connected} connecting=${status.connecting} ` +
              `hasSynced=${status.hasSynced} down=${df.downloading} up=${df.uploading} ` +
              `dlErr=${df.downloadError?.message ?? '-'} ulErr=${df.uploadError?.message ?? '-'}`,
          );
        }

        // Log successful connection and reset BUSY counter
        if (status.connected && !status.connecting) {
          console.log('✅ PowerSync fully connected and ready');
          this.busyErrorCount = 0;
          this.reconnectAttempts = 0;
        }

        // Log connection errors — auto-reset DB on persistent SQLite BUSY
        if (status.dataFlowStatus?.downloadError) {
          const errMsg = status.dataFlowStatus.downloadError?.message || '';
          if (errMsg.includes('BUSY')) {
            this.busyErrorCount++;
            if (this.busyErrorCount <= 3) {
              console.warn(`⚠️ PowerSync SQLite BUSY (${this.busyErrorCount}/3)`);
            }
            if (this.busyErrorCount === 3 && !this.isResettingDb) {
              console.warn('🗑️ Persistent SQLite BUSY — resetting local database...');
              this.resetDatabase();
            }
          } else {
            console.error(
              '❌ PowerSync download error:',
              errorForLog(status.dataFlowStatus.downloadError),
            );
          }
        }
        if (status.dataFlowStatus?.uploadError) {
          console.error(
            '❌ PowerSync upload error:',
            errorForLog(status.dataFlowStatus.uploadError),
          );
        }

        // Log first successful sync
        if (status.hasSynced && this.syncStatistics.recordsSynced === 0) {
          console.log('🎉 PowerSync completed first sync successfully!');
        }
      },
    });

    // Upload queue listener
    this.db.registerListener({
      uploadQueueStatsChanged: (stats: UploadQueueStats) => {
        this.eventListeners.emit('onUploadQueueChange', stats);
        if (__DEV__) {
          console.log('📤 Upload queue stats:', stats);
        }
      },
    });
  }

  // Register conflict resolver for a table
  registerConflictResolver(
    table: string,
    resolver: (conflict: any) => Promise<ConflictResolutionResult>,
  ): void {
    this.conflictResolvers.set(table, resolver);
  }

  // Resolve conflicts
  private async resolveConflict(
    table: string,
    conflict: any,
  ): Promise<ConflictResolutionResult> {
    // Notify listeners
    this.eventListeners.emit('onConflict', conflict);

    // Check if custom resolver exists
    const customResolver = this.conflictResolvers.get(table);
    if (customResolver) {
      try {
        const result = await customResolver(conflict);
        if (result.resolved) {
          this.syncStatistics.conflictsResolved++;
          return result;
        }
      } catch (error) {
        console.error(`Custom conflict resolver failed for ${table}:`, errorForLog(error));
      }
    }

    // Default resolution: client wins
    console.warn(
      `Using default conflict resolution (client wins) for ${table}`,
    );
    return {
      resolved: true,
      data: conflict.clientData,
      strategy: ConflictResolutionStrategy.CLIENT_WINS,
    };
  }

  // Adds an event listener. Returns the function that removes this registration (and only
  // this one: other hook instances listening to the same event keep theirs).
  addEventListener<K extends keyof PowerSyncServiceEvents>(
    event: K,
    listener: PowerSyncServiceEvents[K],
  ): () => void {
    return this.eventListeners.add(event, listener);
  }

  // Watch a query reactively — re-runs whenever underlying tables change.
  // Uses the callback-based watch() overload directly (async iterables are NOT
  // supported in Hermes / React Native without a polyfill for Symbol.asyncIterator).
  watch<T = any>(
    sql: string,
    params?: any[],
    handler?: { onResult: (rows: T[]) => void; onError?: (error: Error) => void },
    options?: { tables?: string[]; signal?: AbortSignal },
  ): void {
    if (!this.db) throw new Error('PowerSyncService not initialized');

    this.db.watch(
      sql,
      params,
      {
        onResult: (result: any) => {
          const rows = (result.rows?._array ?? result) as T[];
          handler?.onResult(rows);
        },
        onError: (error: Error) => {
          handler?.onError?.(error);
        },
      },
      options,
    );
  }

  // Database operations
  async query<T = any>(sql: string, params?: any[]): Promise<T[]> {
    if (!this.db) {
      throw new Error('PowerSyncService not initialized');
    }

    try {
      const result = await this.db.getAll<T>(sql, params);
      return result;
    } catch (error) {
      console.error('Query failed:', sql, `(${params?.length ?? 0} values)`, errorForLog(error));
      throw error;
    }
  }

  // CRUD Helper Methods

  /**
   * Get a single record by ID
   */
  async getById<T = any>(tableName: string, id: string): Promise<T | null> {
    const sql = `SELECT * FROM ${tableName} WHERE id = ? LIMIT 1`;
    const results = await this.query<T>(sql, [id]);
    return results.length > 0 ? results[0] : null;
  }

  /**
   * Get multiple records with optional WHERE clause
   */
  async getAll<T = any>(
    tableName: string,
    whereClause?: string,
    params?: any[],
    orderBy?: string,
    limit?: number,
    offset?: number,
  ): Promise<T[]> {
    let sql = `SELECT * FROM ${tableName}`;

    if (whereClause) {
      sql += ` WHERE ${whereClause}`;
    }

    if (orderBy) {
      sql += ` ORDER BY ${orderBy}`;
    }

    if (limit !== undefined) {
      sql += ` LIMIT ${limit}`;
    }

    if (offset !== undefined) {
      sql += ` OFFSET ${offset}`;
    }

    return this.query<T>(sql, params);
  }

  /**
   * Count records in a table
   */
  async count(
    tableName: string,
    whereClause?: string,
    params?: any[],
  ): Promise<number> {
    let sql = `SELECT COUNT(*) as count FROM ${tableName}`;

    if (whereClause) {
      sql += ` WHERE ${whereClause}`;
    }

    const result = await this.query<{ count: number }>(sql, params);
    return result[0]?.count || 0;
  }

  /**
   * Insert a record
   */
  async insert(tableName: string, data: Record<string, any>): Promise<void> {
    const fields = Object.keys(data);
    const placeholders = fields.map(() => '?').join(', ');
    const values = Object.values(data);

    const sql = `INSERT INTO ${tableName} (${fields.join(
      ', ',
    )}) VALUES (${placeholders})`;

    await this.execute(sql, values);
  }

  /**
   * Update a record
   */
  async update(
    tableName: string,
    id: string,
    data: Record<string, any>,
  ): Promise<void> {
    const fields = Object.keys(data);
    const setClause = fields.map(field => `${field} = ?`).join(', ');
    const values = [...Object.values(data), id];

    const sql = `UPDATE ${tableName} SET ${setClause} WHERE id = ?`;

    await this.execute(sql, values);
  }

  /**
   * Delete a record
   */
  async delete(tableName: string, id: string): Promise<void> {
    const sql = `DELETE FROM ${tableName} WHERE id = ?`;
    await this.execute(sql, [id]);
  }

  /**
   * Get pending changes count
   */
  async getPendingChangesCount(): Promise<number> {
    if (!this.db) {
      return 0;
    }

    try {
      // All rows in ps_crud are pending — PowerSync removes them after upload
      const result = await this.query<{ count: number }>(
        'SELECT COUNT(*) as count FROM ps_crud',
      );
      return result[0]?.count || 0;
    } catch (error) {
      console.warn('Could not get pending changes count:', errorForLog(error));
      return 0;
    }
  }

  async execute(sql: string, params?: any[]): Promise<void> {
    if (!this.db) {
      throw new Error('PowerSyncService not initialized');
    }

    try {
      await this.db.execute(sql, params);
    } catch (error) {
      console.error('Execute failed:', sql, `(${params?.length ?? 0} values)`, errorForLog(error));
      throw error;
    }
  }

  // Get sync status
  getSyncStatus(): SyncStatus {
    return this.syncStatus as SyncStatus;
  }

  /**
   * The live SyncStatus straight off the current database, or null before one
   * exists.
   *
   * Prefer this over getSyncStatus() when seeding UI state: that returns a
   * mirrored copy whose initial value is a placeholder in which dataFlowStatus is
   * the string 'stopped', so `dataFlowStatus?.downloading` reads as undefined
   * until the first real event arrives.
   */
  getLiveSyncStatus(): SyncStatus | null {
    return this.db?.currentStatus ?? null;
  }

  /**
   * Subscribe to sync status changes. Returns an unsubscribe function.
   *
   * Like addEventListener('onSyncStatusChange', ...) it takes any number of
   * subscribers, and it keeps working across resetDatabase() —
   * the fan-out is re-attached to the new database by setupEventListeners().
   */
  subscribeToSyncStatus(callback: (status: SyncStatus) => void): () => void {
    this.statusSubscribers.add(callback);
    return () => {
      this.statusSubscribers.delete(callback);
    };
  }

  // Get sync statistics
  getSyncStatistics(): SyncStatistics {
    return { ...this.syncStatistics };
  }

  // Force sync
  async sync(): Promise<void> {
    if (!this.db) {
      throw new Error('PowerSyncService not initialized');
    }

    try {
      await this.db.waitForReady();
      console.log('🔄 Manual sync completed');
    } catch (error) {
      console.error('Manual sync failed:', errorForLog(error));
      throw error;
    }
  }

  // Check if the database instance exists (regardless of connection state)
  get hasDatabase(): boolean {
    return this.db !== null;
  }

  // Disconnect sync stream only — keeps DB initialized and readable.
  // Used by SyncNetworkController to pause sync on cellular.
  // Unlike disconnect(), does NOT set isInitialized = false.
  async disconnectSync(): Promise<void> {
    if (!this.db) {
      return;
    }
    try {
      await this.db.disconnect();
      this.lastDisconnectTime = Date.now();
      this.eventListeners.emit('onDisconnected');
      console.log('[PowerSync] Sync stream disconnected (DB still active)');
    } catch (error) {
      console.error('[PowerSync] disconnectSync failed:', errorForLog(error));
      throw error;
    }
  }

  // Reconnect sync stream on an already-initialized database.
  // Used by SyncNetworkController to resume sync when WiFi returns.
  // Guarded against duplicate calls, with exponential backoff and cooldown.
  async reconnect(): Promise<void> {
    if (!this.db || !this.config) {
      console.warn('[PowerSync] Cannot reconnect: DB not initialized');
      return;
    }
    if (this.isReconnecting) {
      console.log('[PowerSync] Already reconnecting, skipping');
      return;
    }
    if (this.db.connected) {
      console.log('[PowerSync] Already connected, skipping reconnect');
      return;
    }

    this.isReconnecting = true;
    try {
      // Exponential backoff delay (Phase 1.2)
      if (this.reconnectAttempts > 0) {
        const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
        console.log(`[PowerSync] Backoff: waiting ${delay}ms (attempt ${this.reconnectAttempts})`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }

      // Connection cooldown after disconnect (Phase 2.1)
      if (this.lastDisconnectTime) {
        const elapsed = Date.now() - this.lastDisconnectTime;
        const COOLDOWN_MS = 2000;
        if (elapsed < COOLDOWN_MS) {
          const remaining = COOLDOWN_MS - elapsed;
          console.log(`[PowerSync] Cooldown: waiting ${remaining}ms after disconnect`);
          await new Promise(resolve => setTimeout(resolve, remaining));
        }
      }

      console.log('[PowerSync] Reconnecting sync stream...');
      // Bounded like connect(): the SDK keeps trying on its own, and a connect that never
      // returned would leave isReconnecting set, so every later reconnect (foreground,
      // Wi-Fi back) would be skipped.
      try {
        await withTimeout(
          this.db.connect(this.buildConnector(), this.buildConnectOptions()),
          CONNECT_TIMEOUT_MS,
          'Reconnect',
        );
      } catch (connectError) {
        if (!(connectError instanceof PowerSyncTimeoutError)) throw connectError;
        console.warn('[PowerSync] Reconnect timed out — the SDK will keep retrying');
      }
      this.reconnectAttempts = 0;
      this.eventListeners.emit('onConnected');
      console.log('[PowerSync] Sync stream reconnected');
    } catch (error) {
      this.reconnectAttempts++;
      console.error('[PowerSync] Reconnect failed:', errorForLog(error));
      throw error;
    } finally {
      this.isReconnecting = false;
    }
  }

  // Public wrapper: allow users to manually trigger a full local data reset + resync.
  async resetLocalDatabase(): Promise<void> {
    return this.resetDatabase();
  }

  // Reset the local database when it's in a permanently broken state (e.g. persistent SQLite BUSY).
  // Closes the current DB, deletes it, and re-initializes from scratch. Data re-syncs from server.
  private async resetDatabase(): Promise<void> {
    if (this.isResettingDb || !this.db || !this.config) return;
    this.isResettingDb = true;
    try {
      // 1. Disconnect sync stream
      try { await this.db.disconnect(); } catch { /* ignore */ }

      // 2. Close and delete the database
      // PowerSyncDatabase.close() releases the SQLite handle before we unlink,
      // otherwise SQLite can recreate the file from the still-open handle.
      try { await (this.db as any).close?.(); } catch { /* ignore */ }

      // This deletion is the whole point of a reset and was previously missing:
      // the old code closed and reopened the same file, so "Reset Local Data"
      // left every row in place. Any un-uploaded ps_crud rows are lost here —
      // that is inherent to a reset, and the data re-syncs from the server.
      const removed = await deleteDbFiles(DB_NAME);
      console.log(`🗄️ Deleted ${removed.length} local DB file(s) for reset`);

      // 3. Re-create encrypted database and reconnect.
      // Keep the existing key — the database is being replaced, not recovered
      // from an unreadable state, so there is no reason to rotate it.
      const encryptionKey = await getOrCreateEncryptionKey();
      this.db = new PowerSyncDatabase({
        schema: this.config.schema,
        database: { dbFilename: DB_NAME, sqliteOptions: { encryptionKey } },
        logger: this.createSdkLogger(),
      });
      console.log('🗄️ PowerSync database re-created after reset');

      this.setupEventListeners();

      await this.db.connect(this.buildConnector(), this.buildConnectOptions());

      this.busyErrorCount = 0;
      this.isResettingDb = false;
      console.log('✅ PowerSync database reset and reconnected');
    } catch (error) {
      this.isResettingDb = false;
      console.error('❌ PowerSync database reset failed:', errorForLog(error));
    }
  }

  /**
   * What this phone still has to send, even when nobody is signed in: unsent changes
   * (ps_crud rows), the rows other features keep in the shared `offline_queue` until
   * they can send them (queued messages, photos, …; utils/unsentOnPhone.ts names them) and
   * the anesthesia changes the server refused, held in `anesthesia_unsent`.
   *
   * Signed in, the open database is read. Signed out there is no handle, so the file is
   * opened just long enough to count, without connecting, and closed again. Used before
   * switching organization or account and before removing the data (organization sign-in
   * plan, D3). An unreadable database counts as nothing unsent: it can't be sent anyway.
   */
  async readUnsentOnDisk(schema: any): Promise<UnsentOnPhone> {
    return this.readOnDisk(schema, readUnsent, NOTHING_UNSENT, 'count what is unsent');
  }

  /**
   * The held anesthesia changes themselves, with the patients and cases they belong to, for
   * the copy the person can share before discarding them (utils/anesthesia/heldCopy.ts).
   * Signed in or not, like readUnsentOnDisk; nothing when the database can't be read.
   */
  async readHeldAnesthesiaOnDisk(schema: any): Promise<HeldAnesthesiaOnDisk> {
    return this.readOnDisk(schema, readHeldAnesthesia, NO_HELD_ANESTHESIA, 'read the held anesthesia changes');
  }

  /** Read the open database, or open the file just long enough to read it, without connecting. */
  private async readOnDisk<T>(
    schema: any,
    read: (db: Pick<PowerSyncDatabase, 'getAll'>) => Promise<T>,
    fallback: T,
    what: string,
  ): Promise<T> {
    let probe: PowerSyncDatabase | null = null;
    try {
      if (this.db) return await read(this.db);
      if (!(await this.localDatabaseExists())) return fallback;

      const encryptionKey = await getOrCreateEncryptionKey();
      probe = new PowerSyncDatabase({
        schema,
        database: { dbFilename: DB_NAME, sqliteOptions: { encryptionKey } },
        logger: this.createSdkLogger(),
      });
      await withTimeout(probe.waitForReady(), 15_000, 'Opening the local database');
      return await read(probe);
    } catch (error) {
      console.warn(`[PowerSync] Could not ${what} on disk:`, errorForLog(error));
      return fallback;
    } finally {
      try {
        await probe?.close();
      } catch {
        // ignore
      }
    }
  }

  /** True when a local database file exists (signed in or not). */
  async localDatabaseExists(): Promise<boolean> {
    if (this.db) return true;
    return dbFileExists(DB_NAME);
  }

  /**
   * Delete the local database before another organization or another person uses this
   * phone (organization sign-in plan, D3). Unsent changes are lost: callers ask first.
   *
   * Unlike resetDatabase() this does NOT re-create or reconnect anything: nobody is signed
   * in at this point. The service goes back to its never-initialized state, so the next
   * sign-in's initialize() opens a fresh, empty database for the new server.
   */
  async clearForNewAccount(): Promise<void> {
    // Release the SQLite handle before unlinking, or SQLite can recreate the file.
    await this.releaseDatabase();
    const removed = await deleteDbFiles(DB_NAME);
    console.log(`🗄️ Cleared the local database for a new account (${removed.length} file(s))`);
  }

  /**
   * Sign-out: stop syncing and close the database, keeping the file (the same person
   * signing in again keeps their data). The service goes back to its never-initialized
   * state, so the next sign-in's initialize() opens one database again instead of a
   * second one on the same file.
   */
  async closeForSignOut(): Promise<void> {
    await this.releaseDatabase();
    console.log('🔌 Closed the local database for sign-out');
  }

  /** Disconnect and close the open database (if any) and forget it and its config. */
  private async releaseDatabase(): Promise<void> {
    const db = this.db;
    this.db = null;
    this.config = null;
    this.isInitialized = false;
    this.isConnecting = false;
    this.isReconnecting = false;
    this.reconnectAttempts = 0;
    this.busyErrorCount = 0;
    this.pendingNoteDeletes.clear();
    this.batchPatientCreates.clear();
    this.batchCaseCreates.clear();
    this.anesthesiaNotFoundAttempts.clear();
    this.listItemNotFoundAttempts.clear();
    this.serverErrorSince.clear();
    // Refusals belong to the account that made the changes.
    uploadRefusalStore.dismissAll();

    if (db) {
      // Bounded: a disconnect that never returns must not hold up sign-out (RELEASE_TIMEOUT_MS).
      try {
        await withTimeout(db.disconnect(), RELEASE_TIMEOUT_MS, 'Disconnect');
      } catch (error) {
        console.warn('[PowerSync] Sync did not stop cleanly; closing anyway:', errorForLog(error));
      }
      try {
        await withTimeout(db.close(), RELEASE_TIMEOUT_MS, 'Closing the database');
      } catch (error) {
        console.warn('[PowerSync] Database did not close cleanly:', errorForLog(error));
      }
      this.eventListeners.emit('onDisconnected');
    }
  }

  // Disconnect
  async disconnect(): Promise<void> {
    if (!this.db) {
      return;
    }

    try {
      await this.db.disconnect();
      this.lastDisconnectTime = Date.now();
      this.isInitialized = false;
      this.eventListeners.emit('onDisconnected');
      console.log('🔌 Disconnected from PowerSync');
    } catch (error) {
      console.error('Disconnect failed:', errorForLog(error));
      throw error;
    }
  }

  // Check if connected
  isConnected(): boolean {
    return this.syncStatus.connected;
  }

  // Check if initialized
  isReady(): boolean {
    return this.isInitialized && !this.isConnecting;
  }

  // Get database instance (for advanced operations)
  getDatabase(): PowerSyncDatabase | null {
    return this.db;
  }

  // Clean up resources
  async destroy(): Promise<void> {
    await this.disconnect();
    this.eventListeners.clear();
    this.conflictResolvers.clear();
    PowerSyncService.instance = null as any;
  }

  // Development helpers
  getDebugInfo(): any {
    return {
      isInitialized: this.isInitialized,
      isConnecting: this.isConnecting,
      syncStatus: this.syncStatus,
      syncStatistics: this.syncStatistics,
      config: this.config ? { ...this.config, authToken: '[REDACTED]' } : null,
      conflictResolvers: Array.from(this.conflictResolvers.keys()),
      eventListeners: this.eventListeners.events(),
    };
  }
}

// Export singleton instance
export const powerSyncService = PowerSyncService.getInstance();
