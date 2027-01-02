// scripts/sync-rig/src/driver.ts
// What a "phone" is to the rig. The headless phone (src/headless.ts) is one driver; a later
// package can add a simulator driver and an Android driver that run the SAME scenarios. The
// invariants look at the server and at what a driver reads back, so they do not change.
import type { Account } from './accounts';
import type { ApiContext, ApiResult } from './apiOps';
import type { HttpLog } from './phone/net';
import type { WriteResult } from './phone/writes';
import type { ApiOp, WriteOp } from './scenario';

export interface PhoneStatus {
  signedIn: string | null;
  authorized: boolean | null;
  dbOpen: boolean;
  connected: boolean;
  hasSynced: boolean;
  uploading: boolean;
  downloading: boolean;
  uploadError: string | null;
  downloadError: string | null;
  /** Rows waiting in PowerSync's upload queue; -1 when the database is closed. */
  pending: number;
  /** Rows in the shared offline queue; -1 when the database is closed. */
  offlineQueue: number;
  /** The headless phone's own network switches (a fault can take the web API down). */
  net?: { api: 'up' | 'down'; sync: 'up' | 'down' };
}

export interface QueueEntry {
  clientId: number;
  tx: number | null;
  op: 'PUT' | 'PATCH' | 'DELETE';
  table: string;
  id: string;
  columns: string[];
}

/** One thing the app told its person: a refused change, a question, a session that ended. */
export interface Told {
  kind: 'refusal' | 'alert' | 'sessionEnded';
  at: number;
  user: string | null;
  [key: string]: unknown;
}

export interface PhoneRead extends PhoneStatus {
  /** The synced tables, as rows, keyed by table name. Absent when the database is closed. */
  tables?: Record<string, Record<string, unknown>[]>;
  queue?: QueueEntry[];
  offlineQueueRows?: { id: string; table_name: string }[];
  unsent?: Record<string, unknown>[];
  told: Told[];
  /** Requests since the last read (a real device has no such log: the server's log stands in). */
  http: HttpLog[];
}

export type SignInResult = { status: 'ok' | 'pending' | 'refused' | 'cancelled' | 'offline'; userId?: string; http?: number };

export interface PhoneDriver {
  readonly name: string;
  /** Launch the app. `restored`: a stored session was found and sync started for it. */
  start(): Promise<{ restored: boolean; userId: string | null }>;
  /** Kill the app with no goodbye. Its files stay. */
  kill(): Promise<void>;
  /** Sign in. `unsent` answers the app's question about someone else's unsent changes. */
  signIn(account: Account, unsent?: 'send' | 'discard' | 'cancel'): Promise<SignInResult>;
  signOut(options: { remove: boolean; unsent?: 'send' | 'discard' | 'cancel' }): Promise<{ status: string; removed?: boolean }>;
  /**
   * The app asks the server about its session, as it does when it comes to the foreground
   * and, for an account waiting for approval, on the waiting room's timer.
   */
  refreshSession(): Promise<{ signedIn: boolean; authorized: boolean | null }>;
  /** Apply one local write the way the app's screen would. */
  write(op: WriteOp): Promise<WriteResult>;
  /** One of the app's online-only actions (a request with the phone's own session). */
  api(op: ApiOp, ctx: Omit<ApiContext, 'selfId' | 'selfEmail'>): Promise<ApiResult>;
  /** Go offline / come back: the web API, the sync stream, or both. */
  setNetwork(state: { api?: 'up' | 'down'; sync?: 'up' | 'down' }): Promise<void>;
  /**
   * Make the next matching upload go wrong. Headless only: a real device cannot lose one
   * answer on purpose without a proxy in front of the server.
   */
  fault(fault: { kind: 'loseAnswer' | 'status'; status?: number; count?: number; path?: string; thenOffline?: boolean }): Promise<void>;
  /**
   * Put rows of other features into the shared offline queue, or (held) refused anesthesia
   * changes into `anesthesia_unsent`. Headless only.
   */
  queueForeign(ids: string[], held?: boolean): Promise<{ queued: number; skipped?: string }>;
  /** Settings → switch account type. */
  switchType(): Promise<Record<string, unknown>>;
  status(): Promise<PhoneStatus>;
  /** `updated_at` of the phone's copy of its own settings row; the rig's catch-up mark. */
  mark(): Promise<string | null>;
  /** The phone's tables, queue and what the person was told. */
  read(options?: { tables?: boolean }): Promise<PhoneRead>;
  /** The database file's content while nobody is signed in. */
  peekDisk(): Promise<{ exists?: boolean; open?: boolean; tables?: Record<string, Record<string, unknown>[]>; queue?: QueueEntry[] }>;
  /** Stop the app and, unless asked to keep them, delete its files. */
  dispose(keepFiles: boolean): Promise<void>;
}
