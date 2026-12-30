// apps/mobile/src/viewModels/admin/useExistingUsersViewModel.ts
// ViewModel for managing existing users in the admin dashboard
// HYBRID APPROACH: Reads from PowerSync via reactive watch (offline-first), writes via API (reliable)

import { useState, useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { adminApi } from '../../utils/admin/adminApi';
import { existingUsersCsv, existingUsersCsvFileName } from '../../utils/admin/existingUsersCsv';
import { errorForLog } from '../../utils/logSafe';
import type { ExistingUserSummary } from '../../types/admin';
import { usePowerSync, usePowerSyncQuery } from '../../hooks/powersync';
import { TokenStorage } from '../../services/TokenStorage';
import { hiddenFromDemoViewer } from '@firstline/shared/demo';
import { userRowsSelect } from '../../db/specialtySql';
import { isClinician, isTriage, type StoredAccountType } from '@firstline/shared/user';
import { sameAccountKind } from '../../utils/accountKind';

/** 'All', or the stored word of the kind of account to show. */
export type AccountTypeFilter = 'All' | StoredAccountType;

interface UseExistingUsersViewModelReturn {
  // Data
  users: ExistingUserSummary[];
  filteredUsers: ExistingUserSummary[];

  // Loading states
  isLoading: boolean;
  isRefreshing: boolean;

  // Error state
  error: Error | null;

  // Filter state
  accountTypeFilter: AccountTypeFilter;
  searchQuery: string;

  // Actions
  setAccountTypeFilter: (filter: AccountTypeFilter) => void;
  setSearchQuery: (query: string) => void;
  loadUsers: () => Promise<void>;
  refreshUsers: () => Promise<void>;
  moveUserToDenied: (userId: string) => Promise<void>;

  /** The people the screen lists (search and filter applied) as a CSV file. */
  exportCsv: () => Promise<void>;
  isExporting: boolean;

  // Computed
  doctorCount: number;
  triageCount: number;
}

// SQLite 3.30+ supports NULLS LAST — keep the ordering identical to the
// previous one-shot query.
const AUTHORIZED_USERS_SQL = `SELECT ${userRowsSelect()} FROM users WHERE authorized = 1 ORDER BY approval_date DESC NULLS LAST`;

const NOT_READY_MESSAGE =
  'Offline sync not available. Please ensure you are logged in as an admin.';

interface AuthorizedUserRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  account_type: string;
  countries: string | null;
  doctor_specialty: string | null;
  created_at: string;
  authorized: number | null;
  approval_date: string | null;
}

// Extra columns kept for the details modal even though they are not part of
// the shared AdminUserSummary type.
type ExistingUserRecord = ExistingUserSummary & {
  createdAt?: string;
};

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

function mapRowToExistingUser(row: AuthorizedUserRow): ExistingUserRecord {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    accountType: row.account_type as StoredAccountType,
    countries: safeParseArray(row.countries),
    doctorSpecialty: safeParseArray(row.doctor_specialty),
    createdAt: row.created_at,
    authorized: row.authorized === 1,
    approvalDate: row.approval_date ?? undefined,
  };
}

export function useExistingUsersViewModel(): UseExistingUsersViewModelReturn {
  const [accountTypeFilter, setAccountTypeFilter] =
    useState<AccountTypeFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const { isInitialized } = usePowerSync();

  // Reactive watch — re-emits whenever the users table changes locally or via
  // sync, so no manual refresh loops are needed.
  const usersQuery = usePowerSyncQuery<AuthorizedUserRow>(
    AUTHORIZED_USERS_SQL,
    [],
    { enabled: isInitialized },
  );

  // A demo leaves other visitors' own accounts out (docs/features/demo-per-visitor.md);
  // everywhere else nothing is left out.
  const users = useMemo<ExistingUserSummary[]>(() => {
    const viewer = TokenStorage.getUser();
    return (usersQuery.data ?? [])
      .map(mapRowToExistingUser)
      .filter((u) => !hiddenFromDemoViewer(u, viewer));
  }, [usersQuery.data]);

  const error = useMemo<Error | null>(
    () => (isInitialized ? usersQuery.error : new Error(NOT_READY_MESSAGE)),
    [isInitialized, usersQuery.error],
  );

  // Move an approved user to denied: POST deny-existing-users, as the web's Existing users
  // does (deny-users is for pending sign-ups). The reactive watch drops the row once the
  // authorized flag change syncs back from the server.
  const moveUserToDenied = useCallback(async (userId: string) => {
    try {
      await adminApi.denyExistingUsers({ userIds: [userId] });
    } catch (err) {
      const denyError = err as Error;
      console.error('[ExistingUsers] Error denying user:', denyError);
      throw denyError;
    }
  }, []);

  // Filter users by account type and search query
  const filteredUsers = useMemo(() => {
    let filtered = users;

    // Filter by account type
    if (accountTypeFilter !== 'All') {
      filtered = filtered.filter(
        user => sameAccountKind(user.accountType, accountTypeFilter),
      );
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      filtered = filtered.filter(user => {
        const fullName = `${user.firstName} ${user.lastName}`.toLowerCase();
        const email = user.email.toLowerCase();
        const specialty = user.doctorSpecialty?.join(' ').toLowerCase() || '';

        return (
          fullName.includes(query) ||
          email.includes(query) ||
          specialty.includes(query)
        );
      });
    }

    return filtered;
  }, [users, accountTypeFilter, searchQuery]);

  const [isExporting, setIsExporting] = useState(false);
  const exportCsv = useCallback(async () => {
    if (filteredUsers.length === 0) {
      Alert.alert('Nothing to export', 'No users are listed.');
      return;
    }
    setIsExporting(true);
    try {
      // Loaded on use: it brings the file-system modules (utils/admin/shareCsvFile.ts), which
      // suites that load this view model for other reasons can't parse.
      const { shareCsvFile } =
        require('../../utils/admin/shareCsvFile') as typeof import('../../utils/admin/shareCsvFile');
      await shareCsvFile(existingUsersCsvFileName(new Date()), existingUsersCsv(filteredUsers));
    } catch (err) {
      console.error('[ExistingUsers] Export error:', errorForLog(err));
      Alert.alert('Export failed', 'The CSV file could not be made.');
    } finally {
      setIsExporting(false);
    }
  }, [filteredUsers]);

  // Computed counts
  const doctorCount = useMemo(
    () => users.filter(u => isClinician(u.accountType)).length,
    [users],
  );

  const triageCount = useMemo(
    () => users.filter(u => isTriage(u.accountType)).length,
    [users],
  );

  return {
    users,
    filteredUsers,
    isLoading: usersQuery.isLoading,
    isRefreshing: usersQuery.isRefetching,
    error,
    accountTypeFilter,
    searchQuery,
    setAccountTypeFilter,
    setSearchQuery,
    loadUsers: usersQuery.refetch,
    refreshUsers: usersQuery.refetch,
    moveUserToDenied,
    exportCsv,
    isExporting,
    doctorCount,
    triageCount,
  };
}
