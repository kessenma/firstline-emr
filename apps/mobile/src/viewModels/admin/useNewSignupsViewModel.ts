// apps/mobile/src/viewModels/admin/useNewSignupsViewModel.ts
// ViewModel for New Signups section - handles state, data fetching, and user actions
// HYBRID APPROACH: Reads from PowerSync via reactive watch (offline-first), writes via API (reliable)

import { useState, useCallback, useEffect } from 'react';
import { adminApi } from '../../utils/admin/adminApi';
import { fetchSignupTelegram } from '../../utils/admin/userSectionsApi';
import type { ExistingUserSummary, SignupTelegram } from '../../types/admin';
import { usePowerSyncPagedList } from '../../hooks/powersync';
import { useSelection } from '../../hooks/useSelection';
import { userRowsSelect } from '../../db/specialtySql';

export interface NewSignupUser extends ExistingUserSummary {
  // Additional fields specific to new signups
  createdAt?: string;
}

interface UseNewSignupsViewModelResult {
  // Data
  users: NewSignupUser[];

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

  // User actions. `missionId`: also add the approved people to that mission (as the web).
  approveUsers: (userIds: string[], missionId?: string | null) => Promise<void>;
  denyUsers: (userIds: string[]) => Promise<void>;
  approveSelected: (missionId?: string | null) => Promise<void>;
  denySelected: () => Promise<void>;

  /**
   * The staff bot link of each waiting account, by id, read from the server when online
   * (staff bot links don't sync). Empty while offline or before the first answer.
   */
  telegramById: Record<string, SignupTelegram>;
  refreshTelegram: () => Promise<void>;
}

// New signups are the accounts still waiting: authorized IS NULL (web GET/new-users and the
// statistics count the same). A denied account (authorized = 0) is on Denied users instead.
const PENDING_COUNT_SQL =
  'SELECT COUNT(*) as count FROM users WHERE authorized IS NULL';
const PENDING_USERS_SQL = `SELECT ${userRowsSelect()} FROM users WHERE authorized IS NULL ORDER BY created_at DESC LIMIT ?`;

interface PendingUserRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  account_type: string;
  countries: string | null;
  doctor_specialty: string | null;
  created_at: string;
  authorized: number | null;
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

function mapRowToNewSignupUser(row: PendingUserRow): NewSignupUser {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    accountType: row.account_type as 'doctor' | 'triage' | 'coordinator',
    countries: safeParseArray(row.countries),
    doctorSpecialty: safeParseArray(row.doctor_specialty),
    createdAt: row.created_at,
    authorized: row.authorized === 1,
  };
}

export function useNewSignupsViewModel(): UseNewSignupsViewModelResult {
  const [actionError, setActionError] = useState<string | null>(null);

  const list = usePowerSyncPagedList<PendingUserRow, NewSignupUser>({
    listSql: PENDING_USERS_SQL,
    countSql: PENDING_COUNT_SQL,
    mapRow: mapRowToNewSignupUser,
    notReadyMessage:
      'Offline sync not available. Please ensure you are logged in as an admin.',
  });

  const selection = useSelection(list.items.map(user => user.id));

  const { hideRows, refresh: refreshList } = list;
  const { clear: clearSelection } = selection;

  // Telegram links come from the server only; offline the cards simply leave the line out.
  const [telegramById, setTelegramById] = useState<Record<string, SignupTelegram>>({});
  const refreshTelegram = useCallback(async () => {
    const result = await fetchSignupTelegram();
    if (result.ok) setTelegramById(result.data);
  }, []);
  useEffect(() => {
    void refreshTelegram();
  }, [refreshTelegram]);

  const refreshUsers = useCallback(async () => {
    setActionError(null);
    clearSelection();
    await Promise.all([refreshList(), refreshTelegram()]);
  }, [clearSelection, refreshList, refreshTelegram]);

  // Approve/deny via API (hybrid approach). The reactive watch picks up the
  // server-side change when it syncs back; until then the rows are hidden
  // optimistically.
  const approveUsers = useCallback(
    async (userIds: string[], missionId?: string | null) => {
      if (userIds.length === 0) {
        throw new Error('No users selected for approval');
      }

      try {
        await adminApi.approveUsers({ userIds, ...(missionId ? { missionId } : {}) });
        hideRows(userIds);
        clearSelection();
        setActionError(null);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to approve users';
        setActionError(errorMessage);
        throw err;
      }
    },
    [hideRows, clearSelection],
  );

  const denyUsers = useCallback(
    async (userIds: string[]) => {
      if (userIds.length === 0) {
        throw new Error('No users selected for denial');
      }

      try {
        await adminApi.denyUsers({ userIds });
        hideRows(userIds);
        clearSelection();
        setActionError(null);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to deny users';
        setActionError(errorMessage);
        throw err;
      }
    },
    [hideRows, clearSelection],
  );

  const approveSelected = useCallback(async (missionId?: string | null) => {
    await approveUsers(selection.selectedIds, missionId);
  }, [selection.selectedIds, approveUsers]);

  const denySelected = useCallback(async () => {
    await denyUsers(selection.selectedIds);
  }, [selection.selectedIds, denyUsers]);

  return {
    // Data
    users: list.items,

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
    approveUsers,
    denyUsers,
    approveSelected,
    denySelected,

    telegramById,
    refreshTelegram,
  };
}
