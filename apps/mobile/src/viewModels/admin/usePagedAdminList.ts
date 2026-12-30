// apps/mobile/src/viewModels/admin/usePagedAdminList.ts
//
// One paged list read from the server for an admin screen (central and per-person
// notifications): the first page on open and whenever the filters change, then "Load more".
// A refusal or no connection is kept as a sentence, never shown as an empty list (D6).

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminAnswer } from '../../utils/admin/notificationsAdminApi';
import { hasMorePages, type PagedAnswer } from '../../utils/admin/notificationsAdmin';

export interface PagedAdminList<T> {
  items: T[];
  totalCount: number;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  /** True when the last read got no answer at all (no connection, server down). */
  offline: boolean;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;
}

/**
 * `fetchPage` must change identity when the filters change (useCallback on them): the list
 * then starts again from page 1. Answers that arrive after a newer read started are dropped.
 */
export function usePagedAdminList<T>(
  fetchPage: (page: number) => Promise<AdminAnswer<PagedAnswer<T>>>,
  enabled = true,
): PagedAdminList<T> {
  const [items, setItems] = useState<T[]>([]);
  const [pagesRead, setPagesRead] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const readId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++readId.current;
    setIsLoading(true);
    setError(null);
    setOffline(false);
    const answer = await fetchPage(1);
    if (id !== readId.current) return;
    if (answer.ok) {
      setItems(answer.data.notifications ?? []);
      setPagesRead(1);
      setTotalPages(answer.data.totalPages ?? 0);
      setTotalCount(answer.data.totalCount ?? 0);
    } else {
      setItems([]);
      setPagesRead(0);
      setTotalPages(0);
      setTotalCount(0);
      setError(answer.error);
      setOffline(answer.offline);
    }
    setIsLoading(false);
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (isLoading || isLoadingMore || !hasMorePages(pagesRead, totalPages)) return;
    const id = readId.current;
    setIsLoadingMore(true);
    const answer = await fetchPage(pagesRead + 1);
    if (id !== readId.current) return;
    if (answer.ok) {
      setItems(prev => [...prev, ...(answer.data.notifications ?? [])]);
      setPagesRead(pagesRead + 1);
      setTotalPages(answer.data.totalPages ?? totalPages);
      setTotalCount(answer.data.totalCount ?? totalCount);
    } else {
      // The rows already shown stay; the sentence says why no more came.
      setError(answer.error);
      setOffline(answer.offline);
    }
    setIsLoadingMore(false);
  }, [fetchPage, isLoading, isLoadingMore, pagesRead, totalPages, totalCount]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return {
    items,
    totalCount,
    isLoading,
    isLoadingMore,
    hasMore: hasMorePages(pagesRead, totalPages),
    error,
    offline,
    reload,
    loadMore,
  };
}
