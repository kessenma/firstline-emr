// powerSyncAdmin: the pure parts of Admin › PowerSync on the phone (admin-parity M5a): the
// processed queue's paging and filters, sync stats numbers, and the local status card read from
// the real sync status (it used to say "now" and 0 whatever the phone's state).

import {
  agoLabel,
  formatBytes,
  localSyncSummary,
  mergeProcessed,
  NO_PROCESSED_FILTERS,
  PROCESSED_PAGE_SIZE,
  processedChangeLines,
  processedQueuePath,
  processedStats,
  readProcessedPage,
  tableShare,
  type LocalSyncInput,
  type ProcessedItem,
} from '../powerSyncAdmin';

const NOW = new Date('2026-12-29T12:00:00Z');

function item(id: string, over: Partial<ProcessedItem> = {}): ProcessedItem {
  return {
    id,
    operation: 'update',
    tableName: 'users',
    recordId: id,
    syncedAt: '2026-12-29T11:00:00Z',
    source: 'web',
    ...over,
  };
}

describe('processed queue paging', () => {
  it('asks a page of 20 at the offset, with no filters when none are set', () => {
    expect(PROCESSED_PAGE_SIZE).toBe(20);
    expect(processedQueuePath(NO_PROCESSED_FILTERS, 0)).toBe('/powersync/processed-queue?limit=20&offset=0');
    expect(processedQueuePath(NO_PROCESSED_FILTERS, 40)).toBe('/powersync/processed-queue?limit=20&offset=40');
  });

  it('adds the table and operation when picked, and encodes the table', () => {
    expect(processedQueuePath({ table: 'user profile', operation: 'delete' }, 20)).toBe(
      '/powersync/processed-queue?limit=20&offset=20&table=user%20profile&operation=delete',
    );
  });

  it('never sends a negative or broken offset', () => {
    expect(processedQueuePath(NO_PROCESSED_FILTERS, -5)).toContain('offset=0');
    expect(processedQueuePath(NO_PROCESSED_FILTERS, 3.7)).toContain('offset=3');
  });

  it('reads a page with the web defaults for missing fields, and drops items without an id', () => {
    const page = readProcessedPage({
      items: [{ id: 'a', source: 'mobile' }, { nope: true }, { id: 'b', operation: 'create', tableName: 'patients' }],
      hasMore: true,
      total: 57,
    });
    expect(page.total).toBe(57);
    expect(page.hasMore).toBe(true);
    expect(page.items.map(i => i.id)).toEqual(['a', 'b']);
    expect(page.items[0]).toMatchObject({ operation: 'update', source: 'mobile', recordId: 'a', syncedAt: '' });
    expect(page.items[1]).toMatchObject({ operation: 'create', source: 'web', tableName: 'patients' });
  });

  it('reads an odd answer as an empty last page', () => {
    expect(readProcessedPage(null)).toEqual({ items: [], hasMore: false, total: 0 });
    expect(readProcessedPage('nope')).toEqual({ items: [], hasMore: false, total: 0 });
  });

  it('keeps each change once when the next page overlaps', () => {
    const merged = mergeProcessed([item('a'), item('b')], [item('b'), item('c')]);
    expect(merged.map(i => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('counts the loaded changes of the last 24 hours and lists the tables seen', () => {
    const stats = processedStats(
      [
        item('a', { tableName: 'users' }),
        item('b', { tableName: 'patients', syncedAt: '2026-12-27T11:00:00Z' }),
        item('c', { tableName: 'users', syncedAt: 'not a date' }),
      ],
      99,
      NOW,
    );
    expect(stats).toEqual({ total: 99, last24Hours: 1, tables: ['patients', 'users'] });
  });
});

describe('what changed', () => {
  it('says one line per field', () => {
    expect(processedChangeLines([{ field: 'specialty', oldValue: 'Surgery', newValue: 'Orthopedics' }])).toEqual([
      'specialty: Surgery → Orthopedics',
    ]);
  });

  it('says empty values in words and shortens long ones', () => {
    const [line] = processedChangeLines([{ field: 'note', oldValue: null, newValue: 'x'.repeat(60) }]);
    expect(line.startsWith('note: empty → ')).toBe(true);
    expect(line.endsWith('…')).toBe(true);
  });

  it('lists the fields of an object, and says when there is nothing', () => {
    expect(processedChangeLines({ name: 'A', email: 'b' })).toEqual(['Fields: name, email']);
    expect(processedChangeLines([])).toEqual(['No fields listed']);
    expect(processedChangeLines(undefined)).toEqual(['No data']);
  });
});

describe('agoLabel', () => {
  it('says how long ago in plain words', () => {
    expect(agoLabel('2026-12-29T11:59:30Z', NOW)).toBe('just now');
    expect(agoLabel('2026-12-29T11:45:00Z', NOW)).toBe('15 min ago');
    expect(agoLabel('2026-12-29T09:00:00Z', NOW)).toBe('3 h ago');
    expect(agoLabel('2026-12-25T12:00:00Z', NOW)).toBe('4 days ago');
    expect(agoLabel('garbage', NOW)).toBe('unknown');
  });
});

describe('sync stats', () => {
  it('formats sizes as the web does', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(3 * 1024 * 1024 * 1024)).toBe('3.0 GB');
    expect(formatBytes(Number.NaN)).toBe('0 B');
  });

  it("gives each table's share of the disk total, with one decimal", () => {
    const stats = {
      tables: [
        { name: 'a', rowCount: 1, diskSizeBytes: 250, totalColumns: 3 },
        { name: 'b', rowCount: 1, diskSizeBytes: 750, totalColumns: 3 },
      ],
      totalDiskBytes: 1000,
      totalRows: 2,
      tableCount: 2,
    };
    expect(tableShare(stats.tables[0], stats)).toBe('25.0%');
    expect(tableShare(stats.tables[1], { ...stats, totalDiskBytes: 0 })).toBe('0.0%');
  });
});

describe("this phone's sync card", () => {
  const base: LocalSyncInput = {
    isInitialized: true,
    isConnected: true,
    isConnecting: false,
    connectionTimedOut: false,
    isDownloading: false,
    isUploading: false,
    hasSynced: true,
    lastSyncTime: new Date('2026-12-29T11:50:00Z'),
    unsentChanges: 3,
  };
  const value = (input: LocalSyncInput, label: string) =>
    localSyncSummary(input, NOW).rows.find(r => r.label === label)?.value;

  it('reads the real status: connected, last sync, unsent changes', () => {
    const s = localSyncSummary(base, NOW);
    expect(s.state).toBe('connected');
    expect(s.label).toBe('Connected');
    expect(value(base, 'Last sync')).toBe('10 min ago');
    expect(value(base, 'Changes not sent yet')).toBe('3');
    expect(value(base, 'Activity')).toBe('Idle');
  });

  it('never says "now" or 0 when it does not know', () => {
    const input = { ...base, lastSyncTime: undefined, unsentChanges: null, hasSynced: false };
    expect(value(input, 'Last sync')).toBe('Not yet');
    expect(value(input, 'Changes not sent yet')).toBe('Unknown');
    expect(value(input, 'First full sync')).toBe('Not yet');
  });

  it('tells not started, connecting and offline apart', () => {
    expect(localSyncSummary({ ...base, isInitialized: false }, NOW).state).toBe('not-started');
    expect(localSyncSummary({ ...base, isConnected: false, isConnecting: true }, NOW).state).toBe('connecting');
    expect(
      localSyncSummary({ ...base, isConnected: false, isConnecting: true, connectionTimedOut: true }, NOW).state,
    ).toBe('offline');
    const offline = { ...base, isConnected: false, isUploading: true };
    expect(localSyncSummary(offline, NOW).label).toBe('Offline');
    expect(value(offline, 'Activity')).toBe('None');
  });

  it('says what is moving while connected', () => {
    expect(value({ ...base, isUploading: true }, 'Activity')).toBe('Sending changes');
    expect(value({ ...base, isDownloading: true }, 'Activity')).toBe('Receiving changes');
    expect(value({ ...base, isUploading: true, isDownloading: true }, 'Activity')).toBe('Sending and receiving');
  });
});
