// apps/mobile/src/screens/patient-dashboard/usePatientDashboardViewModel.ts
// View model hook for patient dashboard screen - FULL OFFLINE-FIRST POWERSYNC
// READS: From PowerSync (offline-first, real-time updates from local SQLite)
// WRITES: To PowerSync (local SQLite first, then synced to server when online)

import { useState, useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { startTodaysCase } from '../../services/myCasesStart';
import { IN_SURGERY, startedWords } from '../../utils/myCases/startChoice';
import { SURGERY_MODULE, useModule } from '../../hooks/useModule';
import { useStatusSet } from '../../hooks/useStatusSet';
import { closedStatusFor } from '@firstline/shared/patient';
import { specialtyPickFields } from '../../utils/patientStatusRules';
import { usePatientsWithMessages } from '../../hooks/usePatients';
import { useMissions } from '../../hooks/useMissions';
import { useFollowUpPatientIds } from '../../hooks/useFollowUpPatientIds';
import { useConflictPatientIds } from '../../hooks/useConflictPatientIds';
import { useLookFirst } from '../../hooks/useLookFirst';
import { lookFirstShown, withLookFirst } from '../../utils/medgemma/lookFirst';
import { isTriage } from '@firstline/shared/user';
import { useAuth } from '../../contexts/AuthContext';
import { powerSyncService } from '../../services/powersync/PowerSyncService';
import { TABLES } from '../../db/powerSyncSchema';
import { generateUUID } from '../../utils/uuid';
import { TokenStorage } from '../../services/TokenStorage';
import { getApiUrl } from '../../config';
import { storageUtils } from '../../utils/storage';
import { savePatientSpecialties } from '../../utils/patientSpecialties';
import { updateDashboardRow } from '../../utils/dashboardRow';
import type { PatientWithMessages, CareTeamRole } from '../../types/patient';
import type { MissionOption } from '../../hooks/useMissions';
import {
  type DashboardFilters,
  DEFAULT_DASHBOARD_FILTERS,
  getActiveFilterCount,
  applyDashboardFilters,
  reduceDashboardFilters,
  clearDashboardFilters,
} from './dashboardFilterTypes';
import { errorForLog } from '../../utils/logSafe';
import { refusalTitle } from '../../utils/myCases/notOnMission';

export interface UsePatientDashboardViewModelReturn {
  // Data
  patients: PatientWithMessages[];
  filteredPatients: PatientWithMessages[];
  /** Patients carrying MedGemma's "look first" mark now (Beta): first in filteredPatients. */
  lookFirstIds: ReadonlySet<string>;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;

  // Filter state
  filters: DashboardFilters;
  activeFilterCount: number;
  availableHospitals: string[];
  missions: MissionOption[];
  conflictCount: number;

  // Filter actions
  updateFilters: (partial: Partial<DashboardFilters>) => void;
  clearFilters: () => void;
  refreshPatients: () => Promise<void>;

  // Patient actions
  updatePatientStatus: (patientId: string, status: string) => Promise<void>;
  updatePatientHospital: (patientId: string, hospital: string | null) => Promise<void>;
  updatePatientPriority: (patientId: string, priority: string) => Promise<void>;
  updatePatientNotes: (patientId: string, notes: string) => Promise<void>;
  /**
   * Triage, coordinators and admins only (canChangePatientSpecialties). Online it goes straight
   * to the server; without a connection it is written here and uploads later.
   */
  updatePatientSpecialties: (patientId: string, specialties: string[]) => Promise<void>;
  takeCaseOffline: (patientId: string, role?: CareTeamRole) => Promise<void>;
}

// Dashboard edits go to the chart row when this phone holds it, else to the list row
// (utils/dashboardRow.ts).
const dashboardRowDeps = {
  query: (sql: string, params: unknown[]) => powerSyncService.query(sql, params as any[]),
  update: (table: string, id: string, data: Record<string, unknown>) =>
    powerSyncService.update(table, id, data),
};

export function usePatientDashboardViewModel(): UsePatientDashboardViewModelReturn {
  const { user } = useAuth();
  // Starting a case is the surgery module's (org-modules seam): off, the status saves as any other.
  const surgeryOn = useModule(SURGERY_MODULE);
  // The organization's status set (org-modules D5): the archive's value, specialty picks.
  const statusSet = useStatusSet();
  const [filters, setFiltersState] = useState<DashboardFilters>(DEFAULT_DASHBOARD_FILTERS);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Data sources for filter options and client-side filtering
  const { missions } = useMissions();
  const { followUpPatientIds } = useFollowUpPatientIds();
  const { conflictPatientIds, conflictCount } = useConflictPatientIds();

  // Derive hospital list from missions
  const availableHospitals = useMemo(() => {
    return Array.from(
      new Set(missions.flatMap(m => (m.hospitals || []).map(h => h.name))),
    );
  }, [missions]);

  // Build PowerSync query options from SQL-level filters
  const powerSyncOptions = useMemo(() => {
    // Map viewMode to status filter: 'discharged' → only the set's closing value
    // ('Post-Op / Discharged' or 'Closed'), 'active' → exclude closed patients
    const statusFilter =
      filters.viewMode === 'discharged'
        ? closedStatusFor(statusSet)
        : filters.status || undefined;

    return {
      filters: {
        status: (filters.viewMode === 'active' && !filters.status
          ? undefined  // 'active' viewMode: show all non-discharged (handled client-side below)
          : statusFilter) as any,
        priority: filters.priority as any,
        specialty: filters.specialty,
        hospital: filters.hospital,
        missionIds: filters.missionIds,
      },
      limit: 200,
    };
  }, [
    statusSet,
    filters.viewMode,
    filters.status,
    filters.priority,
    filters.specialty,
    filters.hospital,
    filters.missionIds,
  ]);

  // ========================================
  // READS: From PowerSync (offline-first)
  // ========================================
  const {
    patients: rawPatients,
    loading: powerSyncLoading,
    error: powerSyncError,
    refresh: powerSyncRefresh,
  } = usePatientsWithMessages(powerSyncOptions);

  // MedGemma's "look first" flag (Beta, docs/features/medgemma/telehealth.md (d)): triage and
  // admins see flagged patients first, marked; nothing else about the order changes.
  const flagged = useLookFirst(isTriage(user?.accountType) || Boolean(user?.isAdmin));

  // Client-side filters, via the predicate shared with web. The PowerSync query
  // above already narrows status/priority/specialty/hospital/missionIds, but
  // re-applying them here is idempotent, so nothing is marked as prefiltered.
  const filteredPatients = useMemo(
    () =>
      withLookFirst(
        applyDashboardFilters(rawPatients, filters, {
          currentUserId: user?.id ? String(user.id) : undefined,
          currentUserEmail: user?.email,
          followUpPatientIds,
          conflictPatientIds,
        }),
        flagged,
      ),
    [rawPatients, filters, user, followUpPatientIds, conflictPatientIds, flagged],
  );
  const lookFirstIds = useMemo(() => lookFirstShown(rawPatients, flagged), [rawPatients, flagged]);

  // Active filter count
  const activeFilterCount = useMemo(
    () => getActiveFilterCount(filters),
    [filters],
  );

  // Mutual-exclusion rules live in the shared reducer so web behaves identically
  const updateFilters = useCallback((partial: Partial<DashboardFilters>) => {
    setFiltersState(prev => reduceDashboardFilters(prev, partial));
  }, []);

  const clearFilters = useCallback(() => {
    setFiltersState(clearDashboardFilters());
  }, []);

  // Refresh patients
  const refreshPatients = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await powerSyncRefresh();
    } finally {
      setIsRefreshing(false);
    }
  }, [powerSyncRefresh]);

  // ========================================
  // WRITES: To PowerSync (offline-first)
  // ========================================

  const updatePatientStatus = useCallback(
    async (patientId: string, status: string) => {
      // D7, Q26 (docs/features/my-cases): only starting a case moves a patient to Peri-Op / In
      // Surgery. Picking it here starts the patient's case of today on the server, or makes one
      // and starts it; without a connection nothing changes, and the person is told why.
      if (surgeryOn && status === IN_SURGERY) {
        const outcome = await startTodaysCase(patientId);
        if (outcome.kind === 'started') {
          Alert.alert(...startedWords(outcome));
          await powerSyncRefresh();
        } else {
          Alert.alert(refusalTitle(outcome.message, 'No case started'), outcome.message);
        }
        return;
      }
      try {
        await updateDashboardRow(dashboardRowDeps, patientId, {
          status,
          updated_at: new Date().toISOString(),
        });
        await powerSyncRefresh();
      } catch (err) {
        console.error('[PatientDashboard] Error updating patient status:', errorForLog(err));
        throw err;
      }
    },
    [powerSyncRefresh, surgeryOn],
  );

  const updatePatientPriority = useCallback(
    async (patientId: string, priority: string) => {
      try {
        await updateDashboardRow(dashboardRowDeps, patientId, {
          priority,
          updated_at: new Date().toISOString(),
        });
        await powerSyncRefresh();
      } catch (err) {
        console.error(
          '[PatientDashboard] Error updating patient priority:',
          errorForLog(err),
        );
        throw err;
      }
    },
    [powerSyncRefresh],
  );

  const updatePatientHospital = useCallback(
    async (patientId: string, hospital: string | null) => {
      try {
        await updateDashboardRow(dashboardRowDeps, patientId, {
          hospital,
          updated_at: new Date().toISOString(),
        });
        await powerSyncRefresh();
      } catch (err) {
        console.error('[PatientDashboard] Error updating patient hospital:', errorForLog(err));
        throw err;
      }
    },
    [powerSyncRefresh],
  );

  const updatePatientNotes = useCallback(
    async (patientId: string, notes: string) => {
      try {
        await updateDashboardRow(dashboardRowDeps, patientId, {
          dashboard_notes: notes,
          updated_at: new Date().toISOString(),
        });
        await powerSyncRefresh();
      } catch (err) {
        console.error('[PatientDashboard] Error updating patient notes:', errorForLog(err));
        throw err;
      }
    },
    [powerSyncRefresh],
  );

  // Specialties go straight to PATCH /api/patient/{id} when the server can be
  // reached: it refuses the change for anyone but triage, coordinators and
  // admins, and the phone should say so at once (it also moves New to In care
  // in a telehealth organization). Without a connection the pick is written to
  // the patient's row here (with In care for a New patient, D6) and uploads as
  // the same PATCH once the phone is online.
  const updatePatientSpecialties = useCallback(
    async (patientId: string, specialties: string[]) => {
      const stored = rawPatients.find((p) => String(p.id) === String(patientId))?.status;
      await savePatientSpecialties(user, patientId, specialties, {
        apiUrl: getApiUrl,
        token: storageUtils.getToken(),
        saveHere: async (names) => {
          await updateDashboardRow(dashboardRowDeps, patientId, {
            ...specialtyPickFields(statusSet, stored, names),
            updated_at: new Date().toISOString(),
          });
        },
      });
      await powerSyncRefresh();
    },
    [user, powerSyncRefresh, rawPatients, statusSet],
  );

  const takeCaseOffline = useCallback(
    async (patientId: string, role: CareTeamRole = 'surgeon') => {
      try {
        const currentUser = TokenStorage.getUser();
        const currentUserId = String(currentUser?.id || '');
        if (!currentUserId) throw new Error('No current user ID');

        const now = new Date().toISOString();
        const isLead = role === 'surgeon';

        await powerSyncService.insert(TABLES.PATIENT_CARE_TEAM, {
          id: generateUUID(),
          patient_id: patientId,
          user_id: currentUserId,
          role,
          is_lead: isLead ? 1 : 0,
          assigned_at: now,
          assigned_by: currentUserId,
          removed_at: null,
          created_at: now,
          updated_at: now,
        });

        if (isLead) {
          const doctorJson = JSON.stringify({
            firstName: currentUser?.firstName || '',
            lastName: currentUser?.lastName || '',
            email: currentUser?.email || '',
          });
          // `doctor` is a chart column: set it only where this phone holds the chart. Joining no
          // longer moves the status (My cases D7): a case start does.
          await updateDashboardRow(
            {
              query: dashboardRowDeps.query,
              update: (table, id, data) =>
                powerSyncService.update(
                  table,
                  id,
                  table === TABLES.PATIENTS ? { doctor: doctorJson, ...data } : data,
                ),
            },
            patientId,
            { updated_at: now },
          );
        }

        await powerSyncRefresh();
      } catch (err) {
        console.error('[PatientDashboard] Error taking case:', errorForLog(err));
        throw err;
      }
    },
    [powerSyncRefresh],
  );

  return {
    patients: rawPatients,
    filteredPatients,
    lookFirstIds,
    isLoading: powerSyncLoading,
    isRefreshing,
    error: powerSyncError?.message || null,

    filters,
    activeFilterCount,
    availableHospitals,
    missions,
    conflictCount,

    updateFilters,
    clearFilters,
    refreshPatients,

    updatePatientStatus,
    updatePatientHospital,
    updatePatientPriority,
    updatePatientNotes,
    updatePatientSpecialties,
    takeCaseOffline,
  };
}
