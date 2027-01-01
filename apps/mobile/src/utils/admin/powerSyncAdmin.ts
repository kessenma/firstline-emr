// apps/mobile/src/utils/admin/powerSyncAdmin.ts
//
// Pure parts of Admin › PowerSync on the phone (docs/features/admin-parity M5a): the
// processed queue's paging and filters, the sync stats' numbers, and the local status card's
// lines read from the real sync status (hooks/powersync/useSyncStatus.ts) instead of "now"
// and 0. Same routes and page size as the web's section (sections/powersync/).
//
// There is no pending-queue view on purpose: the server records no queue to show
// (admin-api-fixes D3). The local card only says what this phone itself still has to send.

export const PROCESSED_PAGE_SIZE = 20;

export type ProcessedOperation = 'create' | 'update' | 'delete';

export interface ProcessedFilters {
  /** 'all' or a table name. */
  table: string;
  /** 'all' or one operation. */
  operation: 'all' | ProcessedOperation;
}

export const NO_PROCESSED_FILTERS: ProcessedFilters = { table: 'all', operation: 'all' };

export const PROCESSED_OPERATIONS: ProcessedFilters['operation'][] = ['all', 'create', 'update', 'delete'];

/** One processed change, as GET /api/powersync/processed-queue answers it. */
export interface ProcessedItem {
  id: string;
  operation: ProcessedOperation;
  tableName: string;
  recordId: string;
  userId?: string | null;
  userEmail?: string;
  userName?: string;
  data?: unknown;
  syncedAt: string;
  source: 'mobile' | 'web';
  duration?: number;
}

export interface ProcessedPage {
  items: ProcessedItem[];
  hasMore: boolean;
  total: number;
}

/** The route's address for one page: the offset of the page, the filters when set. */
export function processedQueuePath(filters: ProcessedFilters, offset: number): string {
  const params = [`limit=${PROCESSED_PAGE_SIZE}`, `offset=${Math.max(0, Math.floor(offset))}`];
  if (filters.table !== 'all') params.push(`table=${encodeURIComponent(filters.table)}`);
  if (filters.operation !== 'all') params.push(`operation=${filters.operation}`);
  return `/powersync/processed-queue?${params.join('&')}`;
}

/** A page as the web reads it: missing fields get the same defaults (processedQueuePaging.ts). */
export function readProcessedPage(body: unknown): ProcessedPage {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const raw = Array.isArray(b.items) ? (b.items as Record<string, unknown>[]) : [];
  const items: ProcessedItem[] = raw
    .filter(item => item && typeof item.id === 'string')
    .map(item => ({
      ...(item as unknown as ProcessedItem),
      operation: (item.operation as ProcessedOperation) || 'update',
      source: item.source === 'mobile' ? 'mobile' : 'web',
      recordId: (item.recordId as string) || (item.id as string),
      tableName: (item.tableName as string) || 'user_profile_logs',
      syncedAt: typeof item.syncedAt === 'string' ? item.syncedAt : '',
    }));
  const total = typeof b.total === 'number' ? b.total : items.length;
  return { items, hasMore: b.hasMore === true, total };
}

/** The list after another page: each id once, in page order. */
export function mergeProcessed(existing: readonly ProcessedItem[], next: readonly ProcessedItem[]): ProcessedItem[] {
  const seen = new Set(existing.map(item => item.id));
  const out = [...existing];
  for (const item of next) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/** The two counts the web shows over the list, and the tables seen (for the filter). */
export function processedStats(
  items: readonly ProcessedItem[],
  total: number,
  now: Date = new Date(),
): { total: number; last24Hours: number; tables: string[] } {
  const dayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  const tables = Array.from(new Set(items.map(item => item.tableName))).sort();
  return {
    total,
    last24Hours: items.filter(item => {
      const t = new Date(item.syncedAt).getTime();
      return Number.isFinite(t) && t > dayAgo;
    }).length,
    tables,
  };
}

/** What changed, one line per field ("specialty: Surgery → Orthopedics"), or one plain line. */
export function processedChangeLines(data: unknown): string[] {
  if (Array.isArray(data)) {
    if (data.length === 0) return ['No fields listed'];
    return data.map(change => {
      if (!change || typeof change !== 'object') return String(change);
      const c = change as { field?: unknown; oldValue?: unknown; newValue?: unknown };
      const field = typeof c.field === 'string' ? c.field : 'change';
      return `${field}: ${shortValue(c.oldValue)} → ${shortValue(c.newValue)}`;
    });
  }
  if (data && typeof data === 'object') {
    const keys = Object.keys(data as object);
    return keys.length ? [`Fields: ${keys.join(', ')}`] : ['No fields listed'];
  }
  return ['No data'];
}

function shortValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'empty';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

/** "3 min ago" from an ISO time; "just now" under a minute; "unknown" when unreadable. */
export function agoLabel(iso: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return 'unknown';
  if (ms < 60_000) return 'just now';
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

// ── Sync stats (GET /api/powersync/sync-stats) ──

export interface SyncTableStat {
  name: string;
  rowCount: number;
  diskSizeBytes: number;
  totalColumns: number;
}

export interface SyncStats {
  tables: SyncTableStat[];
  totalDiskBytes: number;
  totalRows: number;
  tableCount: number;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** Each table's share of the disk total, as the web's "% of Total" column (one decimal). */
export function tableShare(table: SyncTableStat, stats: SyncStats): string {
  if (stats.totalDiskBytes <= 0) return '0.0%';
  return `${((table.diskSizeBytes / stats.totalDiskBytes) * 100).toFixed(1)}%`;
}

// ── This phone's own sync (the local status card) ──

export interface LocalSyncInput {
  /** PowerSync has opened its database on this phone. */
  isInitialized: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  connectionTimedOut: boolean;
  isDownloading: boolean;
  isUploading: boolean;
  hasSynced: boolean;
  lastSyncTime?: Date;
  /** Rows this phone wrote that the server hasn't taken yet (ps_crud), or null when unknown. */
  unsentChanges: number | null;
}

export type LocalSyncState = 'not-started' | 'connected' | 'connecting' | 'offline';

export interface LocalSyncSummary {
  state: LocalSyncState;
  /** The badge's word: never colour alone. */
  label: string;
  rows: { label: string; value: string }[];
}

export function localSyncSummary(input: LocalSyncInput, now: Date = new Date()): LocalSyncSummary {
  const state: LocalSyncState = !input.isInitialized
    ? 'not-started'
    : input.isConnected
      ? 'connected'
      : input.isConnecting && !input.connectionTimedOut
        ? 'connecting'
        : 'offline';
  const label = {
    'not-started': 'Not started',
    connected: 'Connected',
    connecting: 'Connecting',
    offline: 'Offline',
  }[state];

  const activity = input.isUploading && input.isDownloading
    ? 'Sending and receiving'
    : input.isUploading
      ? 'Sending changes'
      : input.isDownloading
        ? 'Receiving changes'
        : 'Idle';

  const rows = [
    { label: 'Connection', value: label },
    { label: 'Activity', value: state === 'connected' ? activity : 'None' },
    { label: 'First full sync', value: input.hasSynced ? 'Done' : 'Not yet' },
    {
      label: 'Last sync',
      value: input.lastSyncTime ? agoLabel(input.lastSyncTime.toISOString(), now) : 'Not yet',
    },
    {
      label: 'Changes not sent yet',
      value: input.unsentChanges === null ? 'Unknown' : String(input.unsentChanges),
    },
  ];
  return { state, label, rows };
}
