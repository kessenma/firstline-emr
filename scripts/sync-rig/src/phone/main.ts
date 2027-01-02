// scripts/sync-rig/src/phone/main.ts
// One headless phone: a process that loads the phone app's own sync code and takes commands
// from the rig over IPC (src/headless.ts). Started with `bun --preload preload.ts main.ts`.
//
// Real app files that run here: config, TokenStorage, EncryptionKeyManager, dbFiles,
// PowerSyncService (with every upload module behind it), powerSyncSchema, LocalDataGuard,
// sessionRights, sessionUser, sessionEnded, uploadRefusals, OfflineAccountSwitcherService.
// Stand-in: this file plays AuthContext and the sign-in screen (React), in the same order.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { drainLog, net, setNet, type Fault } from './net';
import { applyWrite } from './writes';
import { runApiOp } from '../apiOps';

const MOBILE = process.env.RIG_MOBILE_SRC!;
const PHONE_DIR = process.env.RIG_PHONE_DIR!;
const alerts = (globalThis as any).__rigAlerts as { list: any[]; prefer: string[] };

const config = await import(`${MOBILE}/config/index.ts`);
const { TokenStorage } = await import(`${MOBILE}/services/TokenStorage.ts`);
const { PowerSyncService } = await import(`${MOBILE}/services/powersync/PowerSyncService.ts`);
const { powerSyncSchema, TABLES } = await import(`${MOBILE}/db/powerSyncSchema.ts`);
const guard = await import(`${MOBILE}/services/LocalDataGuard.ts`);
const { sessionEvents } = await import(`${MOBILE}/services/sessionEvents.ts`);
const { fetchServerUser } = await import(`${MOBILE}/services/sessionRights.ts`);
const { decideRightsRefresh } = await import(`${MOBILE}/utils/sessionUser.ts`);
const sessionEnded = await import(`${MOBILE}/utils/sessionEnded.ts`);
const { uploadRefusalStore } = await import(`${MOBILE}/services/powersync/uploadRefusals.ts`);
const { offlineAccountSwitcher } = await import(`${MOBILE}/services/powersync/OfflineAccountSwitcherService.ts`);

// On-purpose breaks (README, "Does the rig notice?"). Test-only: each changes one of the
// app's objects in this process's memory, never a file, and only when RIG_BREAK names it.
const BREAK = process.env.RIG_BREAK ?? '';
if (BREAK === 'drop-refusal') {
  // A refused upload is dropped and the sync sheet is told nothing.
  uploadRefusalStore.record = () => undefined;
}
if (BREAK === 'skip-table') {
  // One table falls out of the upload map: its changes are logged and skipped.
  const routes = await import(`${MOBILE}/services/powersync/uploadRoutes.ts`);
  (routes.UPLOAD_ROUTES as Record<string, unknown>).notes = { kind: 'serverWrittenOnly', reason: 'rig break: skip-table' };
}

const SYNCED_TABLES: string[] = (powerSyncSchema.tables as any[])
  .filter((table) => !table.localOnly)
  .map((table) => table.name as string)
  .sort();

type SessionUser = Record<string, any> & { id: string; email: string; authorized?: boolean | null };
let user: SessionUser | null = null;
let syncStart: Promise<void> | null = null;
let rightsInFlight: Promise<void> | null = null;
let lastRightsAt = 0;

// What the app told the person. The app keeps refusals in memory (a restart clears them); the
// rig keeps its own copy on disk so a kill does not hide that something was said.
const TOLD_FILE = join(PHONE_DIR, 'rig-told.jsonl');
const seenRefusals = new Set<string>();
function tell(kind: string, data: Record<string, unknown>): void {
  appendFileSync(TOLD_FILE, JSON.stringify({ kind, at: Date.now(), user: user?.id ?? null, ...data }) + '\n');
}
function toldSoFar(): any[] {
  if (!existsSync(TOLD_FILE)) return [];
  return readFileSync(TOLD_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
uploadRefusalStore.subscribe((list: readonly any[]) => {
  for (const r of list) {
    const key = `${r.table}:${r.op}:${r.recordId}:${r.at}`;
    if (seenRefusals.has(key)) continue;
    seenRefusals.add(key);
    tell('refusal', { table: r.table, op: r.op, recordId: r.recordId, status: r.status, message: r.message, entry: r.entry, patientName: r.patientName });
  }
});
let alertsTold = 0;
function flushAlerts(): void {
  for (; alertsTold < alerts.list.length; alertsTold++) {
    const a = alerts.list[alertsTold];
    tell('alert', { title: a.title, message: a.message, buttons: a.buttons, pressed: a.pressed });
  }
}

const service = () => PowerSyncService.getInstance();

function preferFor(unsent: string | undefined): string[] {
  if (unsent === 'send') return ['Send now', 'Try again', 'Keep them'];
  if (unsent === 'discard') return ['Discard'];
  return [];
}

/** AuthContext.startSync(): the local database must be this person's, then PowerSync opens. */
async function startSync(): Promise<void> {
  if (!user || !user.authorized) return;
  if (syncStart) return syncStart;
  const userId = user.id;
  syncStart = (async () => {
    const powerSync = service();
    if (!powerSync.isReady()) {
      if (!(await guard.ensureLocalDataBelongsTo(userId))) return;
      await powerSync.initialize({ serverUrl: config.API_CONFIG.current.POWERSYNC_URL, schema: powerSyncSchema });
      if (user?.id !== userId) {
        await powerSync.closeForSignOut();
        return;
      }
    }
    const pending = await offlineAccountSwitcher.getPendingCount();
    if (pending > 0) await offlineAccountSwitcher.processPendingQueue();
  })();
  try {
    await syncStart;
  } finally {
    syncStart = null;
  }
}

/** AuthContext.logout(). */
async function logout(options?: { removeLocalData?: boolean }): Promise<void> {
  TokenStorage.clearAll();
  await TokenStorage.flush();
  user = null;
  lastRightsAt = 0;
  sessionEvents.emitSignedOut();
  try {
    await service().closeForSignOut();
  } catch (error) {
    console.warn('[rig phone] closing the local database failed:', error);
  }
  if (options?.removeLocalData) await guard.clearLocalData();
}

/** AuthContext.refreshRights(): ask the server who this is; a 401 ends the session. */
async function refreshRights(): Promise<void> {
  const current = user;
  if (!current || current.authorized === false) return;
  if (rightsInFlight) return rightsInFlight;
  const run = (async () => {
    const reply = await fetchServerUser(current.id);
    if (reply) lastRightsAt = Date.now();
    if (!user || user.id !== current.id) return;
    const decision = decideRightsRefresh(user, reply);
    if (decision.kind === 'signOut') {
      await logout();
      tell('sessionEnded', { reason: decision.reason, title: sessionEnded.SESSION_ENDED_TITLE, message: sessionEnded.sessionEndedMessage(decision.reason) });
      return;
    }
    if (decision.kind === 'update') {
      user = decision.user;
      TokenStorage.setUser(user);
    }
  })();
  rightsInFlight = run;
  try {
    await run;
  } catch (error) {
    console.warn('[rig phone] rights check failed:', error);
  } finally {
    rightsInFlight = null;
  }
}
// As AuthContext: a refused request asks the server about the session, at most every 30 s
// (RIG_RIGHTS_GAP_MS shortens the gap so a scenario does not wait on it).
const RIGHTS_GAP_MS = Number(process.env.RIG_RIGHTS_GAP_MS ?? 3000);
sessionEvents.onUnauthorized(() => {
  if (Date.now() - lastRightsAt < RIGHTS_GAP_MS) return;
  void refreshRights();
});

async function readTables(db: any): Promise<Record<string, any[]>> {
  const out: Record<string, any[]> = {};
  for (const table of SYNCED_TABLES) out[table] = await db.getAll(`SELECT * FROM ${table} ORDER BY id`);
  return out;
}

async function readQueue(db: any): Promise<any[]> {
  const rows = await db.getAll('SELECT id, tx_id, data FROM ps_crud ORDER BY id');
  return rows.map((r: any) => {
    const d = JSON.parse(r.data);
    return { clientId: r.id, tx: r.tx_id, op: d.op, table: d.type, id: d.id, columns: d.data ? Object.keys(d.data) : [] };
  });
}

function statusNow(): Record<string, unknown> {
  const db = service().getDatabase();
  const s: any = db?.currentStatus;
  const flow: any = s?.dataFlowStatus ?? {};
  return {
    signedIn: user?.id ?? null,
    authorized: user?.authorized ?? null,
    dbOpen: !!db,
    connected: !!s?.connected,
    connecting: !!s?.connecting,
    hasSynced: !!s?.hasSynced,
    uploading: !!flow.uploading,
    downloading: !!flow.downloading,
    uploadError: flow.uploadError ? String(flow.uploadError.message ?? flow.uploadError) : null,
    downloadError: flow.downloadError ? String(flow.downloadError.message ?? flow.downloadError) : null,
    net: { api: net.api, sync: net.sync },
  };
}

const commands: Record<string, (a: any) => Promise<unknown>> = {
  /** App start: point at the server, read the stored session, start sync if someone is signed in. */
  async init(a: { apiBase: string; syncBase: string }) {
    net.apiBase = a.apiBase;
    net.syncBase = a.syncBase;
    config.chooseServer(a.apiBase, { powersyncOverride: a.syncBase });
    // Refuse to start when the app would talk to anything but the rig's own stack (a release
    // rule that drops the address, a guess, a built-in default): no quiet fallback.
    const trim = (u: string) => String(u ?? '').replace(/\/+$/, '');
    const syncUrl = trim(config.API_CONFIG.current.POWERSYNC_URL);
    const apiUrl = trim(config.getApiUrl(''));
    if (syncUrl !== trim(a.syncBase) || !apiUrl.startsWith(trim(a.apiBase))) {
      throw new Error(
        `sync rig: the phone would use ${apiUrl} and sync with ${syncUrl}, not the rig's own stack ` +
          `(${trim(a.apiBase)} / ${trim(a.syncBase)}). Refusing to start.`,
      );
    }
    await TokenStorage.load();
    const stored = TokenStorage.getUser();
    if (stored?.id && TokenStorage.getAuthToken()) {
      user = stored;
      // Not awaited, as on the phone: the app is usable while sync starts.
      void startSync().catch((e) => console.warn('[rig phone] sync start failed:', e));
      void refreshRights();
    }
    return { restored: !!user, userId: user?.id ?? null, tables: SYNCED_TABLES };
  },

  /** The sign-in screen: mobile-login, the local-data question, then AuthContext.login(). */
  async signIn(a: { email: string; password: string; unsent?: string }) {
    alerts.prefer = preferFor(a.unsent);
    let res: Response;
    try {
      res = await fetch(config.getApiUrl('/auth/mobile-login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: a.email, password: a.password }),
      });
    } catch {
      return { status: 'offline' };
    }
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok || !body?.user?.id || !body.authToken) return { status: 'refused', http: res.status };
    if (!(await guard.prepareSignIn(body.user.id))) {
      TokenStorage.clearAll();
      flushAlerts();
      return { status: 'cancelled' };
    }
    TokenStorage.setAuthToken(body.authToken);
    if (body.powerSyncToken) TokenStorage.setPowerSyncToken(body.powerSyncToken);
    TokenStorage.setUser(body.user);
    await TokenStorage.flush();
    user = body.user;
    flushAlerts();
    if (!user!.authorized) return { status: 'pending', userId: user!.id };
    await startSync();
    return { status: 'ok', userId: user!.id };
  },

  /** The profile screen's sign-out: the question, unsent changes settled, then logout. */
  async signOut(a: { remove: boolean; unsent?: string }) {
    if (!user) return { status: 'nobody' };
    alerts.prefer = preferFor(a.unsent);
    const answer = await guard.askSignOut(async () => (a.remove ? 'remove' : 'keep'));
    flushAlerts();
    if (!answer) return { status: 'cancelled' };
    await logout(answer);
    return { status: 'ok', removed: answer.removeLocalData };
  },

  /** Foreground / the waiting room's timer: ask the server about this session. */
  async refresh() {
    if (!user) return { signedIn: false, authorized: null };
    if (!user.authorized) {
      // screens/WaitingRoom: GET /user/check-authorization, then AuthContext.markApproved().
      const token = TokenStorage.getAuthToken();
      try {
        const res = await fetch(config.getApiUrl('/user/check-authorization'), {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        });
        const body: any = await res.json().catch(() => null);
        if (res.ok && (body?.authorized === true || body?.user?.authorized === true)) {
          user = { ...user, authorized: true };
          TokenStorage.setUser(user);
          await startSync();
        }
      } catch {
        // offline: the waiting room asks again later
      }
    } else {
      lastRightsAt = 0;
      await refreshRights();
    }
    return { signedIn: !!user, authorized: user?.authorized ?? null };
  },

  async net(a: { api?: 'up' | 'down'; sync?: 'up' | 'down' }) {
    setNet(a);
    return { api: net.api, sync: net.sync };
  },

  async fault(a: Fault & { count?: number }) {
    net.faults.push({ kind: a.kind, status: a.status, method: a.method, path: a.path, left: a.count ?? 1, thenOffline: a.thenOffline === true });
    return { armed: net.faults.length };
  },

  async write(a: { op: any }) {
    return applyWrite(a.op, {
      mobileSrc: MOBILE,
      service: service(),
      user: user as any,
      // The screens' useSyncConnection follows the sync stream.
      connected: net.sync === 'up',
      // An online-only screen's request with the phone's own session (TelegramLinkCode.tsx).
      request: async (path, init) => {
        const token = TokenStorage.getAuthToken();
        const res = await fetch(config.getApiUrl(path), {
          method: init.method,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
        });
        return { status: res.status, body: await res.json().catch(() => null) };
      },
    });
  },

  /** A request from one of the phone's online-only screens, with the phone's own session. */
  async api(a: { op: any; ctx: any }) {
    if (!user) return { status: 0, skipped: 'nobody is signed in' };
    const token = TokenStorage.getAuthToken();
    if (!token) return { status: 0, skipped: 'no session token' };
    const ctx = { ...a.ctx, selfId: user.id, selfEmail: user.email, selfName: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() };
    try {
      return await runApiOp(a.op, ctx, async (req) => {
        const res = await fetch(config.getApiUrl(req.path), {
          method: req.method,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: req.body === undefined ? undefined : JSON.stringify(req.body),
        });
        // services/api.ts: a refused session asks the server why.
        if (res.status === 401) sessionEvents.emitUnauthorized();
        return { status: res.status, body: await res.json().catch(() => null) };
      });
    } catch {
      return { status: 0, writes: [], skipped: 'no connection' };
    }
  },

  /**
   * Rows other features keep in the shared offline queue, with the operation and table their
   * own inserts write, so the app names them as it would on a phone (utils/unsentOnPhone.ts).
   */
  async queueForeign(a: { ids: string[]; held?: boolean }) {
    const db = service().getDatabase();
    if (!db) return { queued: 0, skipped: 'the local database is not open' };
    if (a.held) {
      // Anesthesia changes the server refused for good, held the way the upload connector
      // holds them (utils/anesthesia/unsent.ts, holdStatements): a dose on a signed case.
      const { holdStatements } = await import(`${MOBILE}/utils/anesthesia/unsent.ts`);
      for (const id of a.ids) {
        const change = {
          table: 'case_doses', rowId: id, caseId: null, patientId: null, op: 'PUT',
          data: { drug: 'rig drug', dose: 1 }, code: 'case_signed', message: 'This record is signed.', status: 409,
        };
        for (const s of holdStatements(change, new Date().toISOString())) await db.execute(s.sql, s.params);
      }
      return { queued: a.ids.length };
    }
    const shapes = [
      // screens/messages/threads/useThreadDetailViewModel.ts (a staff message typed offline)
      { operation: 'send_message', table: 'internal_message_threads', data: { text: 'rig staff message', type: 'text' } },
      // components/patient-chart/messaging/hooks/useTelegramMessageSending.ts
      { operation: 'send_telegram_message', table: 'telegram_threads', data: { text: 'rig patient message' } },
      // services/patientPhotoQueue.ts
      { operation: 'upload_patient_photo', table: 'patient_media', data: { fileName: 'rig.jpg' } },
    ];
    let n = 0;
    for (const id of a.ids) {
      const s = shapes[n % shapes.length];
      await db.execute(
        `INSERT INTO ${TABLES.OFFLINE_QUEUE} (id, operation, table_name, record_id, data, retry_count, error, created_at, attempted_at)
         VALUES (?, ?, ?, ?, ?, 0, NULL, ?, NULL)`,
        [id, s.operation, s.table, id, JSON.stringify(s.data), new Date().toISOString()],
      );
      n++;
    }
    return { queued: n };
  },

  /** The account-type switch (Settings): the app's own service, online or queued. */
  async switchType() {
    if (!user) return { skipped: 'nobody is signed in' };
    const next = user.accountType === 'Doctor' ? 'Triage' : 'Doctor';
    try {
      const result = await offlineAccountSwitcher.switchAccountType(user.id, user.accountType, next, user);
      if (result?.success && result.updatedUser) {
        user = { ...user, ...result.updatedUser };
        TokenStorage.setUser(user);
      }
      return { success: !!result?.success, offline: !!result?.isOffline, queued: !!result?.queuedForSync, error: result?.error ?? null, to: next };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error), to: next };
    }
  },

  /** The phone's copy of its own settings row's `updated_at` (the rig's catch-up mark). */
  async mark() {
    const db = service().getDatabase();
    if (!db || !user) return { value: null };
    const rows = await db.getAll('SELECT updated_at FROM user_settings WHERE user_id = ? LIMIT 1', [user.id]);
    return { value: rows[0]?.updated_at ?? null };
  },

  async status() {
    const db = service().getDatabase();
    let pending = -1;
    let foreign = -1;
    if (db) {
      pending = (await db.getAll('SELECT COUNT(*) AS n FROM ps_crud'))[0]?.n ?? 0;
      foreign = (await db.getAll(`SELECT COUNT(*) AS n FROM ${TABLES.OFFLINE_QUEUE}`))[0]?.n ?? 0;
    }
    return { ...statusNow(), pending, offlineQueue: foreign };
  },

  /** Everything the rig compares: the synced tables, the queue, and what the person was told. */
  async read(a: { tables?: boolean }) {
    flushAlerts();
    const db = service().getDatabase();
    const out: Record<string, unknown> = { ...statusNow(), told: toldSoFar(), http: drainLog() };
    if (db) {
      if (a?.tables !== false) out.tables = await readTables(db);
      out.queue = await readQueue(db);
      out.offlineQueue = await db.getAll(`SELECT id, operation, table_name, record_id, retry_count, error FROM ${TABLES.OFFLINE_QUEUE} ORDER BY id`);
      out.unsent = await db.getAll('SELECT * FROM anesthesia_unsent').catch(() => []);
    }
    return out;
  },

  /** What is still in the database file after sign-out (nobody is signed in, nothing syncs). */
  async peekDisk() {
    if (service().getDatabase()) return { open: true };
    if (!(await service().localDatabaseExists())) return { exists: false };
    const { PowerSyncDatabase } = await import('@powersync/react-native');
    const probe: any = new (PowerSyncDatabase as any)({ schema: powerSyncSchema, database: { dbFilename: 'fajr-emr-enc.db' } });
    try {
      await probe.waitForReady();
      return { exists: true, tables: await readTables(probe), queue: await readQueue(probe) };
    } finally {
      await probe.close().catch(() => undefined);
    }
  },

  async exit() {
    setTimeout(() => process.exit(0), 10);
    return { bye: true };
  },
};

process.on('message', async (msg: any) => {
  const { id, cmd, args } = msg ?? {};
  const run = commands[cmd];
  if (!run) {
    process.send!({ id, ok: false, error: `unknown command ${cmd}` });
    return;
  }
  try {
    process.send!({ id, ok: true, result: await run(args ?? {}) });
  } catch (error) {
    process.send!({ id, ok: false, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
  }
});
process.send!({ event: 'ready' });
