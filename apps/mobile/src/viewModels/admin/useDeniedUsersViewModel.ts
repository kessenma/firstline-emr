// apps/mobile/src/viewModels/admin/useDeniedUsersViewModel.ts
// ViewModel for Denied Users section - handles denied users management
// HYBRID APPROACH: Reads from PowerSync via reactive watch (offline-first), writes via API (reliable)
// Account-type tabs with counts, as Existing Users and the web's Denied users have them.

import { useState, useCallback, useMemo } from 'react';
import { adminApi } from '../../utils/admin/adminApi';
import type { ExistingUserSummary } from '../../types/admin';
import { usePowerSync, usePowerSyncPagedList, usePowerSyncQuery } from '../../hooks/powersync';
import { useSelection } from '../../hooks/useSelection';
import { userRowsSelect } from '../../db/specialtySql';
import { accountIsClinicianSql, accountIsTriageSql } from '../../db/accountTypeSql';
import { accountTabCounts, type AccountTab, type AccountTabCounts } from '../../utils/admin/accountTabs';

export interface DeniedUser extends ExistingUserSummary {
  denialDate?: string | Date;
}

interface UseDeniedUsersViewModelResult {
  // Data
  users: DeniedUser[];

  /** The account-type tab shown (All, Clinicians, Triage), and every tab's count. */
  accountTab: AccountTab;
  setAccountTab: (tab: AccountTab) => void;
  tabCounts: AccountTabCounts;

  // Loading states
  isLoading: boolean;
  isRefreshing: boolean;
  isLoadingMore: boolean;

  // Pagination
  currentPage: number;
  totalPages: number;
  hasMore: boolean;

  // Selection
  selectedUserIds: string[];
  isAllSelected: boolean;

  // Error handling
  error: string | null;

  // Actions
  fetchUsers: () => Promise<void>;
  refreshUsers: () => Promise<void>;
  loadMore: () => Promise<void>;

  // Selection actions
  toggleUserSelection: (userId: string) => void;
  toggleSelectAll: () => void;
  clearSelection: () => void;

  // User actions
  reinstateUsers: (userIds: string[]) => Promise<void>;
  reinstateSelected: () => Promise<void>;
}

// One list and one count per tab (utils/admin/accountTabs.ts). The tabs compare the stored word
// only through db/accountTypeSql.ts, so a clinician under either stored word is a clinician.
// Each statement is written out whole, so the SQL guards read it as it runs.
const DENIED_LIST_SQL: Record<AccountTab, string> = {
  all: `SELECT ${userRowsSelect()} FROM users WHERE authorized = 0 AND denial_date IS NOT NULL ORDER BY denial_date DESC LIMIT ?`,
  clinicians: `SELECT ${userRowsSelect()} FROM users WHERE authorized = 0 AND denial_date IS NOT NULL AND ${accountIsClinicianSql()} ORDER BY denial_date DESC LIMIT ?`,
  triage: `SELECT ${userRowsSelect()} FROM users WHERE authorized = 0 AND denial_date IS NOT NULL AND ${accountIsTriageSql()} ORDER BY denial_date DESC LIMIT ?`,
};
const DENIED_COUNT_SQL: Record<AccountTab, string> = {
  all: 'SELECT COUNT(*) as count FROM users WHERE authorized = 0 AND denial_date IS NOT NULL',
  clinicians: `SELECT COUNT(*) as count FROM users WHERE authorized = 0 AND denial_date IS NOT NULL AND ${accountIsClinicianSql()}`,
  triage: `SELECT COUNT(*) as count FROM users WHERE authorized = 0 AND denial_date IS NOT NULL AND ${accountIsTriageSql()}`,
};
/** Every tab's count at once, for the badges, whichever tab is open. */
const DENIED_TAB_COUNTS_SQL = `SELECT 'all' AS tab, COUNT(*) AS count FROM users WHERE authorized = 0 AND denial_date IS NOT NULL
  UNION ALL SELECT 'clinicians', COUNT(*) FROM users WHERE authorized = 0 AND denial_date IS NOT NULL AND ${accountIsClinicianSql()}
  UNION ALL SELECT 'triage', COUNT(*) FROM users WHERE authorized = 0 AND denial_date IS NOT NULL AND ${accountIsTriageSql()}`;

// Database row type from PowerSync
interface DeniedUserRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  account_type: string;
  countries: string | null;
  doctor_specialty: string | null;
  created_at: string;
  authorized: number;
  approval_date: string | null;
  denial_date: string | null;
}

// JSON columns arrive as text from PowerSync; a single malformed value must not
// blank the whole list
function safeParseArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapRowToDeniedUser(row: DeniedUserRow): DeniedUser {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    accountType: row.account_type,
    countries: safeParseArray(row.countries),
    doctorSpecialty: safeParseArray(row.doctor_specialty),
    authorized: row.authorized === 1,
    approvalDate: row.approval_date ?? undefined,
    denialDate: row.denial_date ?? undefined,
  };
}

export function useDeniedUsersViewModel(): UseDeniedUsersViewModelResult {
  const [actionError, setActionError] = useState<string | null>(null);
  const [accountTab, setTab] = useState<AccountTab>('all');

  const list = usePowerSyncPagedList<DeniedUserRow, DeniedUser>({
    listSql: DENIED_LIST_SQL[accountTab],
    countSql: DENIED_COUNT_SQL[accountTab],
    mapRow: mapRowToDeniedUser,
    notReadyMessage:
      'Offline sync not available. Please ensure you are logged in as an admin.',
  });
  const { isInitialized } = usePowerSync();
  const countsQuery = usePowerSyncQuery<{ tab: string; count: number }>(DENIED_TAB_COUNTS_SQL, [], {
    enabled: isInitialized,
  });
  const tabCounts = useMemo(() => accountTabCounts(countsQuery.data), [countsQuery.data]);

  const selection = useSelection(list.items.map(user => user.id));

  const { hideRows, refresh: refreshList } = list;
  const { clear: clearSelection } = selection;

  // A tab shows other people: what was picked on the last one is let go.
  const setAccountTab = useCallback(
    (tab: AccountTab) => {
      clearSelection();
      setTab(tab);
    },
    [clearSelection],
  );

  const refreshUsers = useCallback(async () => {
    setActionError(null);
    clearSelection();
    await refreshList();
  }, [clearSelection, refreshList]);

  // Reinstate via API (hybrid approach). The reactive watch picks up the
  // server-side change when it syncs back; until then the rows are hidden
  // optimistically.
  const reinstateUsers = useCallback(
    async (userIds: string[]) => {
      if (userIds.length === 0) {
        throw new Error('No users selected for reinstatement');
      }

      try {
        await adminApi.reApproveUsers({ userIds });
        hideRows(userIds);
        clearSelection();
        setActionError(null);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to reinstate users';
        setActionError(errorMessage);
        throw err;
      }
    },
    [hideRows, clearSelection],
  );

  const reinstateSelected = useCallback(async () => {
    await reinstateUsers(selection.selectedIds);
  }, [selection.selectedIds, reinstateUsers]);

  return {
    // Data
    users: list.items,

    // Account-type tabs, with every tab's count
    accountTab,
    setAccountTab,
    tabCounts,

    // Loading states
    isLoading: list.isLoading,
    isRefreshing: list.isRefreshing,
    isLoadingMore: list.isLoadingMore,

    // Pagination
    currentPage: list.currentPage,
    totalPages: list.totalPages,
    hasMore: list.hasMore,

    // Selection
    selectedUserIds: selection.selectedIds,
    isAllSelected: selection.isAllSelected,

    // Error handling
    error: actionError ?? list.error,

    // Actions
    fetchUsers: refreshUsers,
    refreshUsers,
    loadMore: list.loadMore,

    // Selection actions
    toggleUserSelection: selection.toggle,
    toggleSelectAll: selection.toggleAll,
    clearSelection: selection.clear,

    // User actions
    reinstateUsers,
    reinstateSelected,
  };
}
