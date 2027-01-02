// apps/mobile/src/viewModels/admin/useStatisticsViewModel.ts
// ViewModel for Statistics section - handles fetching and processing statistics data
// HYBRID APPROACH: Reactive PowerSync reads for user counts/specialties (offline-first),
// API for activity metrics, full API fallback when PowerSync is unavailable

import { useState, useCallback, useEffect, useMemo } from 'react';
import { clinicalDateOr } from '@firstline/shared/i18n';
import { Alert, Share } from 'react-native';
import { usePowerSync, usePowerSyncQuery } from '../../hooks/powersync';
import { adminApi } from '../../utils/admin/adminApi';
import type {
  StatisticsData,
  UserCountStatistics,
  SpecialtyBreakdownItem,
  ActivityMetrics,
  DateRange,
} from '../../types/admin';
import {
  patientHasSpecialties,
  patientSpecialtiesColumn,
  userHasSpecialties,
  userSpecialtiesColumn,
} from '../../db/specialtySql';
import { accountIsClinicianSql, accountIsTriageSql } from '../../db/accountTypeSql';
import { errorForLog } from '../../utils/logSafe';
import { statisticsPdfReport } from '../../utils/admin/statisticsPdf';

interface UseStatisticsViewModelResult {
  // Data
  statistics: StatisticsData | null;
  userCounts: UserCountStatistics | null;
  specialtyBreakdown: SpecialtyBreakdownItem[];
  activityMetrics: ActivityMetrics | null;
  lastUpdated: Date | null;

  // Specialty data for charts (matching web version)
  doctorSpecialties: SpecialtyBreakdownItem[];
  patientSpecialties: SpecialtyBreakdownItem[];

  // Loading states
  isLoading: boolean;
  isRefreshing: boolean;
  /** The text export (Export) is being made. */
  isExporting: boolean;
  /** The PDF is being made: its own flag, so the spinner shows on PDF, not on Export (M7). */
  isExportingPdf: boolean;

  // Error state
  error: string | null;

  // Date range
  dateRange: DateRange;
  setDateRange: (range: DateRange) => void;

  // Actions
  fetchStatistics: () => Promise<void>;
  refreshStatistics: () => Promise<void>;
  exportData: () => Promise<void>;
  /** The numbers of each card and chart as a PDF (share sheet / Downloads). */
  exportPdf: () => Promise<void>;
  clearError: () => void;

  // Computed values
  totalUsersCount: number;
  topSpecialties: SpecialtyBreakdownItem[];
  hasData: boolean;
}

// Single reactive UNION ALL query for all user counts (same pattern as
// useSyncDataSummary). db.watch() re-runs it whenever users/admins change.
// - New signups are pending accounts: sign-up writes `authorized` NULL
//   (apps/web/app/api/auth/signup/route.ts); a denial writes false with a denial date.
// - Last week / last month signups: accounts created in the last 7 / 30 days. julianday()
//   reads synced timestamps with a space or a T.
// - Text is in single quotes: a double-quoted "" is an identifier to SQLite.
const USER_COUNTS_SQL = `
  SELECT 'totalUsers' as k, COUNT(*) as cnt FROM users WHERE authorized = 1
  UNION ALL SELECT 'newSignups', COUNT(*) FROM users WHERE authorized IS NULL
  UNION ALL SELECT 'deniedUsers', COUNT(*) FROM users WHERE authorized = 0 AND denial_date IS NOT NULL AND denial_date != ''
  UNION ALL SELECT 'doctorCount', COUNT(*) FROM users WHERE authorized = 1 AND ${accountIsClinicianSql()}
  UNION ALL SELECT 'triageCount', COUNT(*) FROM users WHERE authorized = 1 AND ${accountIsTriageSql()}
  UNION ALL SELECT 'adminUsers', COUNT(*) FROM admins
  UNION ALL SELECT 'lastWeekSignups', COUNT(*) FROM users WHERE julianday(created_at) >= julianday('now', '-7 days')
  UNION ALL SELECT 'lastMonthSignups', COUNT(*) FROM users WHERE julianday(created_at) >= julianday('now', '-30 days')
`;

const DOCTOR_SPECIALTY_SQL = `SELECT ${userSpecialtiesColumn()} FROM users WHERE authorized = 1 AND ${userHasSpecialties()}`;

const PATIENT_SPECIALTY_SQL = `SELECT ${patientSpecialtiesColumn()} FROM patients WHERE ${patientHasSpecialties()}`;

const DEFAULT_ACTIVITY_METRICS: ActivityMetrics = {
  medicalOrdersCount: 0,
  notificationsCount: 0,
  lastWeekSignups: null,
  lastMonthSignups: null,
};

export function useStatisticsViewModel(): UseStatisticsViewModelResult {
  const { isInitialized } = usePowerSync();

  // State
  // Full statistics from the API — only used when PowerSync is unavailable
  const [apiStatistics, setApiStatistics] = useState<StatisticsData | null>(null);
  // Activity metrics always come from the API (non-blocking, zero defaults)
  const [apiActivityMetrics, setApiActivityMetrics] = useState<ActivityMetrics>(
    DEFAULT_ACTIVITY_METRICS,
  );
  // Patient specialties from the API — only used if the PowerSync query fails
  const [apiPatientSpecialties, setApiPatientSpecialties] = useState<SpecialtyBreakdownItem[]>([]);
  const [isFetching, setIsFetching] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Date range state (default to last 30 days)
  const [dateRange, setDateRange] = useState<DateRange>({
    startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
    endDate: new Date(),
  });

  // ─── Reactive PowerSync reads ─────────────────────────────────────────────

  const countsQuery = usePowerSyncQuery<{ k: string; cnt: number }>(
    USER_COUNTS_SQL,
    [],
    { enabled: isInitialized },
  );

  const doctorSpecialtyQuery = usePowerSyncQuery<{ doctor_specialty: string }>(
    DOCTOR_SPECIALTY_SQL,
    [],
    { enabled: isInitialized },
  );

  const patientSpecialtyQuery = usePowerSyncQuery<{ specialties: string }>(
    PATIENT_SPECIALTY_SQL,
    [],
    { enabled: isInitialized },
  );

  // Aggregate the UNION ALL count rows into a UserCountStatistics object
  const localCounts = useMemo(() => {
    const rows = countsQuery.data;
    if (!rows) return null;

    const byKey: Record<string, number> = {};
    for (const row of rows) {
      byKey[row.k] = row.cnt;
    }

    const totalUsers = byKey.totalUsers || 0;
    const userCounts: UserCountStatistics = {
      totalUsers,
      newSignups: byKey.newSignups || 0,
      existingUsers: totalUsers, // Same as totalUsers for authorized users
      deniedUsers: byKey.deniedUsers || 0,
      adminUsers: byKey.adminUsers || 0,
      doctorCount: byKey.doctorCount || 0,
      triageCount: byKey.triageCount || 0,
    };
    return {
      userCounts,
      lastWeekSignups: byKey.lastWeekSignups || 0,
      lastMonthSignups: byKey.lastMonthSignups || 0,
    };
  }, [countsQuery.data]);

  // Parse and aggregate doctor specialties into {specialty, count}[]
  const doctorSpecialtyBreakdown: SpecialtyBreakdownItem[] = useMemo(() => {
    const rows = doctorSpecialtyQuery.data || [];

    const specialtyCounts: Record<string, number> = {};
    rows.forEach(row => {
      try {
        const specialties = JSON.parse(row.doctor_specialty);
        if (Array.isArray(specialties)) {
          specialties.forEach((specialty: string) => {
            specialtyCounts[specialty] = (specialtyCounts[specialty] || 0) + 1;
          });
        }
      } catch {
        // If not valid JSON, treat as single specialty
        if (row.doctor_specialty) {
          specialtyCounts[row.doctor_specialty] = (specialtyCounts[row.doctor_specialty] || 0) + 1;
        }
      }
    });

    return Object.entries(specialtyCounts)
      .map(([specialty, count]) => ({ specialty, count }))
      .sort((a, b) => b.count - a.count);
  }, [doctorSpecialtyQuery.data]);

  // Parse and aggregate patient specialties into {specialty, count}[]
  const patientSpecialties: SpecialtyBreakdownItem[] = useMemo(() => {
    const rows = patientSpecialtyQuery.data;
    if (!rows) return apiPatientSpecialties;

    const patientSpecialtyCounts: Record<string, number> = {};
    rows.forEach(row => {
      try {
        const specialties = typeof row.specialties === 'string'
          ? JSON.parse(row.specialties)
          : row.specialties;
        if (Array.isArray(specialties)) {
          specialties.forEach((specialty: string) => {
            patientSpecialtyCounts[specialty] = (patientSpecialtyCounts[specialty] || 0) + 1;
          });
        }
      } catch {
        // If not valid JSON, treat as single specialty
        if (row.specialties && typeof row.specialties === 'string') {
          patientSpecialtyCounts[row.specialties] = (patientSpecialtyCounts[row.specialties] || 0) + 1;
        }
      }
    });

    return Object.entries(patientSpecialtyCounts)
      .map(([specialty, count]) => ({ specialty, count }))
      .sort((a, b) => b.count - a.count);
  }, [patientSpecialtyQuery.data, apiPatientSpecialties]);

  // Build final statistics object — PowerSync when available, API fallback otherwise
  const statistics: StatisticsData | null = useMemo(() => {
    if (localCounts) {
      return {
        userCounts: localCounts.userCounts,
        specialtyBreakdown: doctorSpecialtyBreakdown,
        // Orders and notifications come from the server; signups by date from the local rows.
        activityMetrics: {
          ...apiActivityMetrics,
          lastWeekSignups: localCounts.lastWeekSignups,
          lastMonthSignups: localCounts.lastMonthSignups,
        },
        lastUpdated: new Date().toISOString(),
      };
    }
    return apiStatistics;
  }, [localCounts, doctorSpecialtyBreakdown, apiActivityMetrics, apiStatistics]);

  // ─── API fallbacks ────────────────────────────────────────────────────────

  // If the reactive counts query fails, fall back to the pure API
  useEffect(() => {
    const watchError = countsQuery.error;
    if (!watchError) return;

    console.error('[Statistics] Error:', watchError);
    setError(watchError.message);

    let cancelled = false;
    (async () => {
      try {
        console.log('[Statistics] Attempting API fallback...');
        const data = await adminApi.getStatistics();
        if (cancelled) return;
        setApiStatistics(data);
        setError(null);
      } catch (apiErr) {
        console.error('[Statistics] API fallback also failed:', errorForLog(apiErr));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [countsQuery.error]);

  // If the reactive patient specialty query fails, fall back to the API
  useEffect(() => {
    const watchError = patientSpecialtyQuery.error;
    if (!watchError) return;

    console.warn('[Statistics] Could not fetch patient specialties from PowerSync:', watchError);

    let cancelled = false;
    (async () => {
      try {
        const patientApiData = await adminApi.getPatientSpecialtyBreakdown();
        if (cancelled) return;
        setApiPatientSpecialties(
          [...patientApiData.specialtyBreakdown].sort((a, b) => b.count - a.count),
        );
      } catch (apiError) {
        console.warn('[Statistics] API fallback for patient specialties also failed:', errorForLog(apiError));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [patientSpecialtyQuery.error]);

  // Fetch API-backed data (activity metrics, or full statistics fallback when
  // PowerSync is not initialized). PowerSync reads are reactive and need no fetch.
  const fetchStatistics = useCallback(async () => {
    try {
      setIsFetching(true);
      setError(null);

      if (!isInitialized) {
        console.warn('[Statistics] PowerSync not ready, falling back to API');
        const data = await adminApi.getStatistics();
        setApiStatistics(data);
        return;
      }

      // Local rows give the user counts and specialties; ask the server only for the two
      // counts it alone has (two calls instead of seven).
      try {
        const counts = await adminApi.getActivityCounts();
        setApiActivityMetrics(prev => ({ ...prev, ...counts }));
      } catch (apiError) {
        console.warn('[Statistics] Could not fetch activity metrics from API:', errorForLog(apiError));
        // Continue with default/zero values
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Failed to fetch statistics';
      setError(errorMessage);
      console.error('[Statistics] Error:', errorForLog(err));
    } finally {
      setIsFetching(false);
      setIsRefreshing(false);
    }
  }, [isInitialized]);

  // Refresh statistics (pull-to-refresh)
  const refreshStatistics = useCallback(async () => {
    setIsRefreshing(true);
    await fetchStatistics();
  }, [fetchStatistics]);

  // Export statistics data
  const exportData = useCallback(async () => {
    if (!statistics) {
      Alert.alert('No Data', 'No statistics data available to export.');
      return;
    }

    try {
      setIsExporting(true);

      // Format data for export
      const exportText = formatStatisticsForExport(statistics, patientSpecialties);

      // Share the data
      await Share.share({
        message: exportText,
        title: 'Statistics Export',
      });
    } catch (err) {
      console.error('Error exporting statistics:', errorForLog(err));
      Alert.alert('Export Failed', 'Failed to export statistics data.');
    } finally {
      setIsExporting(false);
    }
  }, [statistics, patientSpecialties]);

  // The same numbers as a PDF file (admin parity M5c)
  const exportPdf = useCallback(async () => {
    if (!statistics) {
      Alert.alert('No Data', 'No statistics data available to export.');
      return;
    }
    try {
      setIsExportingPdf(true);
      // Loaded on use: it brings the PDF maker and file-system modules (utils/admin/sharePdfFile.ts).
      const { sharePdfReport } =
        require('../../utils/admin/sharePdfFile') as typeof import('../../utils/admin/sharePdfFile');
      await sharePdfReport(statisticsPdfReport({ statistics, patientSpecialties, madeAt: new Date() }));
    } catch (err) {
      console.error('Error making the statistics PDF:', errorForLog(err));
      Alert.alert('Export Failed', 'The PDF file could not be made.');
    } finally {
      setIsExportingPdf(false);
    }
  }, [statistics, patientSpecialties]);

  // Clear error
  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Computed: User counts
  const userCounts = statistics?.userCounts || null;

  // Computed: Specialty breakdown (doctor specialties for backward compatibility)
  const specialtyBreakdown = statistics?.specialtyBreakdown || [];

  // Computed: Doctor specialties (same as specialtyBreakdown, sorted by count)
  const doctorSpecialties = [...specialtyBreakdown].sort((a, b) => b.count - a.count);

  // Computed: Activity metrics
  const activityMetrics = statistics?.activityMetrics || null;

  // Computed: Last updated
  const lastUpdated = statistics?.lastUpdated
    ? new Date(statistics.lastUpdated)
    : null;

  // Computed: Total users count
  const totalUsersCount = userCounts?.totalUsers || 0;

  // Computed: Top 5 specialties
  const topSpecialties = specialtyBreakdown
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Computed: Has data
  const hasData = statistics !== null;

  // Computed: Loading (API fetch or initial reactive query load)
  const isLoading =
    isFetching ||
    (isInitialized &&
      (countsQuery.isLoading || doctorSpecialtyQuery.isLoading || patientSpecialtyQuery.isLoading));

  // Fetch API-backed data on mount, and again once PowerSync initializes
  useEffect(() => {
    fetchStatistics();
  }, [fetchStatistics]);

  return {
    // Data
    statistics,
    userCounts,
    specialtyBreakdown,
    activityMetrics,
    lastUpdated,

    // Specialty data for charts (matching web version)
    doctorSpecialties,
    patientSpecialties,

    // Loading states
    isLoading,
    isRefreshing,
    isExporting,
    isExportingPdf,

    // Error state
    error,

    // Date range
    dateRange,
    setDateRange,

    // Actions
    fetchStatistics,
    refreshStatistics,
    exportData,
    exportPdf,
    clearError,

    // Computed values
    totalUsersCount,
    topSpecialties,
    hasData,
  };
}

// Helper function to format statistics for export
function formatStatisticsForExport(
  statistics: StatisticsData,
  patientSpecialties: SpecialtyBreakdownItem[] = []
): string {
  const { userCounts, specialtyBreakdown, activityMetrics, lastUpdated } =
    statistics;

  let text = '=== Firstline STATISTICS ===\n\n';
  text += `Generated: ${clinicalDateOr(new Date(lastUpdated).toLocaleString(), new Date(lastUpdated), 'dateTime')}\n\n`;

  // User Counts Section
  text += '--- USER COUNTS ---\n';
  text += `Total Users: ${userCounts.totalUsers}\n`;
  text += `New Signups: ${userCounts.newSignups}\n`;
  text += `Existing Users: ${userCounts.existingUsers}\n`;
  text += `Denied Users: ${userCounts.deniedUsers}\n`;
  text += `Admin Users: ${userCounts.adminUsers}\n`;
  text += `Clinicians: ${userCounts.doctorCount}\n`;
  text += `Triage Staff: ${userCounts.triageCount}\n\n`;

  // Doctor Specialty Breakdown Section
  text += '--- CLINICIAN SPECIALTY BREAKDOWN ---\n';
  const sortedDoctorSpecialties = [...specialtyBreakdown]
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count);

  if (sortedDoctorSpecialties.length > 0) {
    sortedDoctorSpecialties.forEach(item => {
      text += `${item.specialty}: ${item.count}\n`;
    });
  } else {
    text += 'No clinician specialty data available\n';
  }
  text += '\n';

  // Patient Specialty Breakdown Section
  text += '--- PATIENT SPECIALTY BREAKDOWN ---\n';
  const sortedPatientSpecialties = [...patientSpecialties]
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count);

  if (sortedPatientSpecialties.length > 0) {
    sortedPatientSpecialties.forEach(item => {
      text += `${item.specialty}: ${item.count}\n`;
    });
  } else {
    text += 'No patient specialty data available\n';
  }
  text += '\n';

  // Activity Metrics Section
  text += '--- ACTIVITY METRICS ---\n';
  text += `Medical Orders: ${activityMetrics.medicalOrdersCount}\n`;
  text += `Notifications: ${activityMetrics.notificationsCount}\n`;
  text += `Last Week Signups: ${activityMetrics.lastWeekSignups ?? 'unknown'}\n`;
  text += `Last Month Signups: ${activityMetrics.lastMonthSignups ?? 'unknown'}\n\n`;

  text += '=== END OF REPORT ===\n';

  return text;
}
