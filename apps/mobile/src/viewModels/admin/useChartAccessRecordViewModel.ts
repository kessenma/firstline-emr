// apps/mobile/src/viewModels/admin/useChartAccessRecordViewModel.ts
//
// The phone's Chart Access Record section (admin parity M6b), as the web's view model
// (sections/chart-access/ChartAccessRecordViewModel.ts): the record with its filters, page by
// page ("Load more" on a phone, D13), the 24-hour looks running now and ending one early, the
// retention setting, and the CSV of the filtered record to the share sheet. Read from the
// server only: a read with no answer says so (D6) and is never shown as an empty list.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChartAccessRecordRow } from '@firstline/shared/care-team';
import {
  NO_CHART_ACCESS_FILTERS,
  appendRows,
  chartAccessCsvFileName,
  chartAccessHasMore,
  type AdminLook,
  type ChartAccessFilters,
  type ChartAccessPerson,
} from '../../utils/admin/chartAccess';
import {
  endChartLook,
  fetchChartAccessCsv,
  fetchChartAccessPage,
  fetchChartLooks,
  saveChartAccessRetention,
} from '../../utils/admin/chartAccessApi';

/** A failed read: the sentence and whether it got no answer at all. */
export interface ReadProblem {
  message: string;
  offline: boolean;
}

export interface ChartAccessRecordViewModel {
  rows: ChartAccessRecordRow[];
  total: number;
  people: ChartAccessPerson[];
  retentionDays: number | null;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  /** Why the record couldn't be read (the rows already shown stay). */
  error: ReadProblem | null;
  filters: ChartAccessFilters;
  setFilters: (next: Partial<ChartAccessFilters>) => void;
  clearFilters: () => void;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;

  looks: AdminLook[];
  looksLoading: boolean;
  looksError: ReadProblem | null;
  reloadLooks: () => Promise<void>;
  endingLookId: string | null;
  /** Ends a look; answers null when done, else the sentence to show. */
  endLook: (lookId: string, reason: string) => Promise<string | null>;

  savingRetention: boolean;
  retentionNotice: { kind: 'saved' | 'error'; text: string } | null;
  setRetention: (days: number) => Promise<void>;

  exporting: boolean;
  exportError: string | null;
  exportCsv: () => Promise<void>;
}

const problem = (r: { status: number; message: string }): ReadProblem => ({
  message: r.message,
  offline: r.status === 0,
});

export function useChartAccessRecordViewModel(): ChartAccessRecordViewModel {
  const [filters, setFiltersState] = useState<ChartAccessFilters>(NO_CHART_ACCESS_FILTERS);
  const [rows, setRows] = useState<ChartAccessRecordRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pagesRead, setPagesRead] = useState(0);
  const [people, setPeople] = useState<ChartAccessPerson[]>([]);
  const [retentionDays, setRetentionDays] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<ReadProblem | null>(null);

  const [looks, setLooks] = useState<AdminLook[]>([]);
  const [looksLoading, setLooksLoading] = useState(true);
  const [looksError, setLooksError] = useState<ReadProblem | null>(null);
  const [endingLookId, setEndingLookId] = useState<string | null>(null);

  const [savingRetention, setSavingRetention] = useState(false);
  const [retentionNotice, setRetentionNotice] = useState<ChartAccessRecordViewModel['retentionNotice']>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const readId = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const id = ++readId.current;
    setIsLoading(true);
    setError(null);
    const result = await fetchChartAccessPage(filters, 1);
    if (!mounted.current || id !== readId.current) return;
    if (result.ok) {
      setRows(result.data.rows);
      setTotal(result.data.total);
      setPagesRead(1);
      // The person list comes with each page; keep the last good one when a page has none.
      if (result.data.people.length > 0) setPeople(result.data.people);
      if (result.data.retentionDays !== null) setRetentionDays(result.data.retentionDays);
    } else {
      setRows([]);
      setTotal(0);
      setPagesRead(0);
      setError(problem(result));
    }
    setIsLoading(false);
  }, [filters]);

  const loadMore = useCallback(async () => {
    if (isLoading || isLoadingMore || !chartAccessHasMore(rows.length, total)) return;
    const id = readId.current;
    setIsLoadingMore(true);
    const result = await fetchChartAccessPage(filters, pagesRead + 1);
    if (!mounted.current || id !== readId.current) return;
    if (result.ok) {
      setRows(prev => appendRows(prev, result.data.rows));
      setTotal(result.data.total);
      setPagesRead(pagesRead + 1);
      setError(null);
    } else {
      setError(problem(result));
    }
    setIsLoadingMore(false);
  }, [filters, isLoading, isLoadingMore, pagesRead, rows.length, total]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const reloadLooks = useCallback(async () => {
    setLooksLoading(true);
    const result = await fetchChartLooks();
    if (!mounted.current) return;
    if (result.ok) {
      setLooks(result.data);
      setLooksError(null);
    } else {
      setLooksError(problem(result));
    }
    setLooksLoading(false);
  }, []);

  useEffect(() => {
    void reloadLooks();
    // The web reads the looks again every minute; so does the phone while the section is open.
    const timer = setInterval(() => void reloadLooks(), 60_000);
    return () => clearInterval(timer);
  }, [reloadLooks]);

  const endLook = useCallback(
    async (lookId: string, reason: string): Promise<string | null> => {
      setEndingLookId(lookId);
      const result = await endChartLook(lookId, reason);
      if (!mounted.current) return null;
      setEndingLookId(null);
      if (!result.ok) {
        // Already ended elsewhere: read the list again so it goes away here too.
        if (result.status === 409 || result.status === 404) void reloadLooks();
        return result.message;
      }
      setLooks(prev => prev.filter(l => l.id !== lookId));
      void reloadLooks();
      void reload();
      return null;
    },
    [reload, reloadLooks],
  );

  const setRetention = useCallback(
    async (days: number) => {
      if (savingRetention) return;
      setSavingRetention(true);
      setRetentionNotice(null);
      const result = await saveChartAccessRetention(days);
      if (!mounted.current) return;
      if (result.ok) {
        setRetentionDays(result.data.retentionDays ?? days);
        const removed = result.data.removed ?? 0;
        setRetentionNotice({
          kind: 'saved',
          text:
            removed > 0
              ? `Saved. ${removed} older ${removed === 1 ? 'entry was' : 'entries were'} removed.`
              : 'Saved.',
        });
        if (removed > 0) void reload();
      } else {
        setRetentionNotice({ kind: 'error', text: `Not changed: ${result.message}` });
      }
      setSavingRetention(false);
    },
    [reload, savingRetention],
  );

  const exportCsv = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    const result = await fetchChartAccessCsv(filters);
    if (!result.ok) {
      if (mounted.current) {
        setExportError(result.status === 0 ? `No connection. ${result.message}` : result.message);
        setExporting(false);
      }
      return;
    }
    try {
      // Loaded on use: it brings the file-system modules (utils/admin/shareCsvFile.ts), which
      // suites that load this view model would otherwise have to mock.
      const { shareCsvFile } =
        require('../../utils/admin/shareCsvFile') as typeof import('../../utils/admin/shareCsvFile');
      await shareCsvFile(chartAccessCsvFileName(new Date()), result.data);
    } catch {
      if (mounted.current) setExportError('The CSV file could not be shared.');
    } finally {
      if (mounted.current) setExporting(false);
    }
  }, [exporting, filters]);

  const setFilters = useCallback((next: Partial<ChartAccessFilters>) => {
    setFiltersState(prev => ({ ...prev, ...next }));
  }, []);
  const clearFilters = useCallback(() => setFiltersState(NO_CHART_ACCESS_FILTERS), []);

  return {
    rows,
    total,
    people,
    retentionDays,
    isLoading,
    isLoadingMore,
    hasMore: chartAccessHasMore(rows.length, total),
    error,
    filters,
    setFilters,
    clearFilters,
    reload,
    loadMore,
    looks,
    looksLoading,
    looksError,
    reloadLooks,
    endingLookId,
    endLook,
    savingRetention,
    retentionNotice,
    setRetention,
    exporting,
    exportError,
    exportCsv,
  };
}
