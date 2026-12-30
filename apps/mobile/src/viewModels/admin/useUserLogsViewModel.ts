// apps/mobile/src/viewModels/admin/useUserLogsViewModel.ts
//
// The Edit and Call Logs section (admin parity M1b): every person's profile changes
// (GET /api/user-profile-logs?page=&limit=) and every staff call (GET /api/admin/GET/call-logs,
// with a status filter), one page at a time. The web shows both inside Existing Clinicians &
// Triage. Server data only (D6): offline each list says so and offers Try again.

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAllUsersLog, fetchCallLog, LOG_PAGE_SIZE } from '../../utils/admin/userSectionsApi';
import type {
  AdminCallLog,
  AllUsersLogEntry,
  CallLogStatusFilter,
  OffsetPagination,
} from '../../types/admin';

export type UserLogsTab = 'edits' | 'calls';

interface ListState<T> {
  rows: T[];
  pagination: OffsetPagination;
  loading: boolean;
  error: string | null;
  loaded: boolean;
}

const emptyPage = (page = 1): OffsetPagination => ({ total: 0, page, limit: LOG_PAGE_SIZE, totalPages: 0 });

function initial<T>(): ListState<T> {
  return { rows: [], pagination: emptyPage(), loading: false, error: null, loaded: false };
}

export function useUserLogsViewModel() {
  const [tab, setTab] = useState<UserLogsTab>('edits');
  const [edits, setEdits] = useState<ListState<AllUsersLogEntry>>(initial);
  const [calls, setCalls] = useState<ListState<AdminCallLog>>(initial);
  const [editPage, setEditPage] = useState(1);
  const [callPage, setCallPage] = useState(1);
  const [callStatus, setCallStatusState] = useState<CallLogStatusFilter>('all');
  // Each list keeps only the answer to its newest request.
  const editAsk = useRef(0);
  const callAsk = useRef(0);

  const loadEdits = useCallback(async (page: number) => {
    const ask = ++editAsk.current;
    setEdits(s => ({ ...s, loading: true, error: null }));
    const result = await fetchAllUsersLog(page);
    if (ask !== editAsk.current) return;
    if (!result.ok) {
      setEdits(s => ({ ...s, loading: false, error: result.message }));
      return;
    }
    setEdits({
      rows: Array.isArray(result.data.logs) ? result.data.logs : [],
      pagination: result.data.pagination ?? emptyPage(page),
      loading: false,
      error: null,
      loaded: true,
    });
  }, []);

  const loadCalls = useCallback(async (page: number, status: CallLogStatusFilter) => {
    const ask = ++callAsk.current;
    setCalls(s => ({ ...s, loading: true, error: null }));
    const result = await fetchCallLog(page, status);
    if (ask !== callAsk.current) return;
    if (!result.ok) {
      setCalls(s => ({ ...s, loading: false, error: result.message }));
      return;
    }
    setCalls({
      rows: Array.isArray(result.data.calls) ? result.data.calls : [],
      pagination: result.data.pagination ?? emptyPage(page),
      loading: false,
      error: null,
      loaded: true,
    });
  }, []);

  // The open list loads its page (and again when the page or the filter changes).
  useEffect(() => {
    if (tab === 'edits') void loadEdits(editPage);
  }, [tab, editPage, loadEdits]);
  useEffect(() => {
    if (tab === 'calls') void loadCalls(callPage, callStatus);
  }, [tab, callPage, callStatus, loadCalls]);

  const setCallStatus = useCallback((status: CallLogStatusFilter) => {
    setCallStatusState(status);
    setCallPage(1);
  }, []);

  const reload = useCallback(async () => {
    if (tab === 'edits') await loadEdits(editPage);
    else await loadCalls(callPage, callStatus);
  }, [tab, editPage, callPage, callStatus, loadEdits, loadCalls]);

  return {
    tab,
    setTab,
    edits,
    calls,
    editPage,
    setEditPage,
    callPage,
    setCallPage,
    callStatus,
    setCallStatus,
    reload,
  };
}
