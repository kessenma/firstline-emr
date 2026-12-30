// apps/mobile/src/viewModels/admin/usePowerSyncViewModel.ts
// View models for Admin › PowerSync on the phone (docs/features/admin-parity M5a):
// - usePowerSyncViewModel: the sync service's health (as before) and THIS phone's sync, read
//   from the real sync status (hooks/powersync/useSyncStatus.ts) and the count of changes it
//   hasn't sent yet, instead of "now" and 0.
// - useSyncStatsViewModel, useProcessedQueueViewModel: the web's Sync Stats and Processed Queue
//   tabs, read-only, from the same routes. They read the server only while their tab shows and
//   say so when there is no connection (D6).

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { getBaseUrl } from '../../config';
import { useThemeColors } from '../../contexts/ThemeContext';
import { usePowerSync, useSyncStatus } from '../../hooks/powersync';
import {
  localSyncSummary,
  mergeProcessed,
  NO_PROCESSED_FILTERS,
  PROCESSED_PAGE_SIZE,
  processedStats,
  type LocalSyncSummary,
  type ProcessedFilters,
  type ProcessedItem,
  type SyncStats,
} from '../../utils/admin/powerSyncAdmin';
import { getProcessedPage, getSyncStats } from '../../utils/admin/serviceAdminApi';

interface HealthData {
  ready: boolean;
  started: boolean;
  touched_at: string;
  duration?: number;
}

interface UsePowerSyncViewModelReturn {
  // Server Health Data
  healthData: HealthData | null;
  /** This phone's own sync, as lines with words (never colour alone). */
  localSync: LocalSyncSummary;

  // Loading states
  isLoading: boolean;
  isRefreshing: boolean;

  // Error
  error: string | null;

  // Auto-refresh
  autoRefresh: boolean;
  toggleAutoRefresh: () => void;

  // Last checked
  lastChecked: Date | null;

  // Actions
  checkHealth: () => Promise<void>;
  refreshHealth: () => Promise<void>;
  refreshLocalStatus: () => void;

  // Helpers
  getStatusColor: (isHealthy: boolean) => string;
  getStatusText: () => string;
}

export function usePowerSyncViewModel(): UsePowerSyncViewModelReturn {
  const colors = useThemeColors();
  const { service, isInitialized } = usePowerSync();
  const sync = useSyncStatus();
  // State
  const [healthData, setHealthData] = useState<HealthData | null>(null);
  const [unsentChanges, setUnsentChanges] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  // Check server health
  const checkHealth = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      const baseUrl = getBaseUrl();
      const startTime = Date.now();

      const response = await fetch(`${baseUrl}/api/powersync/health`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const duration = Date.now() - startTime;

      if (!response.ok) {
        throw new Error(`Health check failed: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      setHealthData({ ...data, duration });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error occurred';
      setError(errorMessage);
      setHealthData(null);
    } finally {
      // When it was last asked, answered or not (a failed check used to leave "Never").
      setLastChecked(new Date());
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  // Refresh health (for pull-to-refresh)
  const refreshHealth = useCallback(async () => {
    setIsRefreshing(true);
    await checkHealth();
  }, [checkHealth]);

  // The changes this phone wrote that the server hasn't taken yet (ps_crud). Unknown until the
  // local database is open.
  const refreshLocalStatus = useCallback(() => {
    if (!isInitialized) {
      setUnsentChanges(null);
      return;
    }
    service
      .getPendingChangesCount()
      .then(count => setUnsentChanges(count))
      .catch(() => setUnsentChanges(null));
  }, [service, isInitialized]);

  // Re-count whenever an upload starts or ends, or the connection changes.
  useEffect(() => {
    refreshLocalStatus();
  }, [refreshLocalStatus, sync.isUploading, sync.isConnected]);

  const localSync = useMemo(
    () =>
      localSyncSummary({
        isInitialized,
        isConnected: sync.isConnected,
        isConnecting: sync.isConnecting,
        connectionTimedOut: sync.connectionTimedOut,
        isDownloading: sync.isDownloading,
        isUploading: sync.isUploading,
        hasSynced: sync.hasSynced,
        lastSyncTime: sync.lastSyncTime,
        unsentChanges,
      }),
    [
      isInitialized,
      sync.isConnected,
      sync.isConnecting,
      sync.connectionTimedOut,
      sync.isDownloading,
      sync.isUploading,
      sync.hasSynced,
      sync.lastSyncTime,
      unsentChanges,
    ],
  );

  // Toggle auto-refresh
  const toggleAutoRefresh = useCallback(() => {
    setAutoRefresh(prev => !prev);
  }, []);

  // Get status color
  const getStatusColor = useCallback((isHealthy: boolean): string => {
    return isHealthy ? colors.success : colors.error;
  }, [colors]);

  // Get overall status text
  const getStatusText = useCallback((): string => {
    if (!healthData) return 'Unknown';
    if (healthData.ready && healthData.started) return 'Healthy';
    if (healthData.started && !healthData.ready) return 'Starting';
    return 'Unhealthy';
  }, [healthData]);

  // Auto-refresh effect
  useEffect(() => {
    if (!autoRefresh) return;

    const interval = setInterval(() => {
      checkHealth();
      refreshLocalStatus();
    }, 30000);

    return () => clearInterval(interval);
  }, [autoRefresh, checkHealth, refreshLocalStatus]);

  // Initial fetch
  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return {
    healthData,
    localSync,
    isLoading,
    isRefreshing,
    error,
    autoRefresh,
    toggleAutoRefresh,
    lastChecked,
    checkHealth,
    refreshHealth,
    refreshLocalStatus,
    getStatusColor,
    getStatusText,
  };
}

// ── Sync Stats ──

export interface SyncStatsViewModel {
  stats: SyncStats | null;
  isLoading: boolean;
  error: string | null;
  offline: boolean;
  refresh: () => Promise<void>;
}

export function useSyncStatsViewModel(enabled: boolean): SyncStatsViewModel {
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    const answer = await getSyncStats();
    if (!mounted.current) return;
    if (answer.ok) {
      setStats(answer.data);
      setError(null);
      setOffline(false);
    } else {
      // The last numbers stay on screen when a reload fails.
      setError(answer.error);
      setOffline(answer.offline);
    }
    setIsLoading(false);
  }, []);

  const loaded = useRef(false);
  useEffect(() => {
    if (enabled && !loaded.current) {
      loaded.current = true;
      void refresh();
    }
  }, [enabled, refresh]);

  return { stats, isLoading, error, offline, refresh };
}

// ── Processed Queue ──

export interface ProcessedQueueViewModel {
  items: ProcessedItem[];
  total: number;
  last24Hours: number;
  /** Tables seen so far, for the table filter. */
  tables: string[];
  filters: ProcessedFilters;
  setFilters: (filters: ProcessedFilters) => void;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  offline: boolean;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
}

export function useProcessedQueueViewModel(enabled: boolean): ProcessedQueueViewModel {
  const [items, setItems] = useState<ProcessedItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [filters, setFiltersState] = useState<ProcessedFilters>(NO_PROCESSED_FILTERS);
  const [knownTables, setKnownTables] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  // Answers that come back after the filters changed are dropped.
  const generation = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadFirst = useCallback(async (f: ProcessedFilters) => {
    const mine = ++generation.current;
    setIsLoading(true);
    const answer = await getProcessedPage(f, 0);
    if (!mounted.current || mine !== generation.current) return;
    if (answer.ok) {
      setItems(answer.data.items);
      setTotal(answer.data.total);
      setHasMore(answer.data.hasMore);
      setError(null);
      setOffline(false);
    } else {
      setError(answer.error);
      setOffline(answer.offline);
    }
    setIsLoading(false);
  }, []);

  const refresh = useCallback(() => loadFirst(filters), [loadFirst, filters]);

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore || isLoading) return;
    const mine = generation.current;
    setIsLoadingMore(true);
    // The next page's offset counts whole pages, as the web's infinite query does.
    const offset = Math.ceil(items.length / PROCESSED_PAGE_SIZE) * PROCESSED_PAGE_SIZE;
    const answer = await getProcessedPage(filters, offset);
    if (!mounted.current || mine !== generation.current) return;
    if (answer.ok) {
      setItems(prev => mergeProcessed(prev, answer.data.items));
      setHasMore(answer.data.hasMore);
      setTotal(answer.data.total);
      setError(null);
      setOffline(false);
    } else {
      setError(answer.error);
      setOffline(answer.offline);
    }
    setIsLoadingMore(false);
  }, [hasMore, isLoadingMore, isLoading, items.length, filters]);

  const setFilters = useCallback(
    (next: ProcessedFilters) => {
      setFiltersState(next);
      setItems([]);
      void loadFirst(next);
    },
    [loadFirst],
  );

  const loaded = useRef(false);
  useEffect(() => {
    if (enabled && !loaded.current) {
      loaded.current = true;
      void loadFirst(NO_PROCESSED_FILTERS);
    }
  }, [enabled, loadFirst]);

  const stats = useMemo(() => processedStats(items, total), [items, total]);

  // The table filter keeps every table seen, so picking one doesn't empty the list of choices.
  useEffect(() => {
    setKnownTables(prev => {
      const merged = Array.from(new Set([...prev, ...stats.tables])).sort();
      return merged.length === prev.length ? prev : merged;
    });
  }, [stats.tables]);

  return {
    items,
    total: stats.total,
    last24Hours: stats.last24Hours,
    tables: knownTables,
    filters,
    setFilters,
    hasMore,
    isLoading,
    isLoadingMore,
    error,
    offline,
    refresh,
    loadMore,
  };
}
