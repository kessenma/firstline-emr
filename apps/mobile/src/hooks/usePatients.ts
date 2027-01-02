// apps/mobile/src/hooks/usePatients.ts
// PowerSync-based patients hook with filtering, search, and real-time updates

import { useMemo } from 'react';
import { usePowerSyncQuery } from './powersync';
import { TABLES } from '@/db';
import type { Patient, PatientFilters, PatientListItem, PatientWithMessages } from '@/types/patient';
import { typedMeasuresFromRow } from '@/utils/typedMeasures';
import { decodeJsonText, parsePatientPhone } from '@firstline/shared/patient-utils';
import {
  patientListRows,
  patientListSelect,
  patientRowsSelect,
  patientSpecialtyFilter,
} from '../db/specialtySql';
import { useLeftOutPatientsKey } from './useLeftOutPatients';
import { leftOutPatientsFilter } from '../utils/setupListFilter';

/**
 * Map a raw PowerSync SQLite row to a typed Patient object.
 * Shared across usePatients, usePatient, usePatientsWithMessages.
 */
function mapRowToPatient(row: any): Patient {
  let triagedBy: any = undefined;
  let careTeam: any[] = [];
  let phone: { countryCode?: string; phoneNumber?: string } | undefined;

  try {
    if (row.triaged_by && typeof row.triaged_by === 'string') {
      triagedBy = JSON.parse(row.triaged_by);
    }
  } catch {}
  try {
    if (row.care_team && typeof row.care_team === 'string') {
      careTeam = JSON.parse(row.care_team);
    }
  } catch {}
  // Tolerates rows whose phone was stored as a JSON string by older phone uploads.
  phone = parsePatientPhone(row.phone) ?? undefined;
  const decodedSpecialties = decodeJsonText(row.specialties);

  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    dob: row.dob,
    gender: row.gender,
    city: row.city,
    country: row.country,
    language: row.language,
    phone,
    email: row.email,
    telegramChatId: row.telegram_chat_id,
    bmi: row.bmi,
    occupation: row.occupation,
    chiefComplaint: row.chief_complaint,
    diagnosis: row.diagnosis,
    diagnosisCat: row.diagnosis_cat,
    icd10: row.icd10,
    hospital: row.hospital,
    priority: row.priority,
    specialties: Array.isArray(decodedSpecialties)
      ? decodedSpecialties
      : typeof decodedSpecialties === 'string' && decodedSpecialties.trim()
        ? [decodedSpecialties]
        : [],
    status: row.status,
    baselineAmbu: row.baseline_ambu,
    // The six old history columns are not read: the lists come from patient_list_items.
    smokeCount: row.smoke_count,
    drinkCount: row.drink_count,
    otherDrugs: row.other_drugs,
    dashboardNotes: row.dashboard_notes,
    isPatient: row.is_patient === 1,
    patientRelation: row.patient_relation,
    genderPreference: row.gender_preference,
    previouslyRegistered: row.previously_registered,
    scheduledVidChat: row.scheduled_vid_chat,
    surgeryDate: row.surgery_date,
    hasSubmittedInfo: row.has_submitted_info === 1,
    createdById: row.created_by_id,
    missionId: row.mission_id,
    mrn: row.mrn ?? null,
    ...typedMeasuresFromRow(row),
    coordinator_id: row.coordinator_id,
    triagedBy,
    careTeam,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Map a list row (patientListSelect columns, plus `has_thread` when joined with the
 * chat threads) to the dashboard's list item: list fields only.
 */
export function mapRowToListItem(row: any): PatientListItem {
  const full = mapRowToPatient(row);
  return {
    id: full.id,
    firstName: full.firstName,
    lastName: full.lastName,
    status: full.status,
    priority: full.priority,
    hospital: full.hospital,
    specialties: full.specialties,
    missionId: full.missionId,
    careTeam: full.careTeam,
    dashboardNotes: full.dashboardNotes,
    chiefComplaint: full.chiefComplaint,
    triagedBy: full.triagedBy,
    coordinator_id: full.coordinator_id,
    city: full.city,
    country: full.country,
    language: full.language,
    genderPreference: full.genderPreference,
    createdAt: full.createdAt,
    updatedAt: full.updatedAt,
    hasSpecialtyWithoutDoctors: row.has_specialty_without_clinicians === 1,
    hasTelegram: row.has_telegram === 1 || row.has_thread === 1,
  };
}

interface UsePatientsReturn {
  patients: Patient[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
  isRefetching: boolean;
  totalCount: number;
}

interface UsePatientsOptions {
  filters?: PatientFilters;
  limit?: number;
  offset?: number;
}

/**
 * PowerSync-based patients hook with filtering and real-time updates
 *
 * Features:
 * - Real-time updates (automatically re-renders on data changes)
 * - Offline-first (works without network)
 * - Advanced filtering (status, priority, specialty, search)
 * - Pagination support
 * - Type-safe with proper field mapping
 *
 * @example
 * ```tsx
 * function PatientDashboard() {
 *   const { patients, loading, refresh } = usePatients({
 *     filters: {
 *       status: 'Waiting',
 *       priority: 'Urgent'
 *     },
 *     limit: 50
 *   });
 *
 *   return <PatientList patients={patients} onRefresh={refresh} />;
 * }
 * ```
 */
export function usePatients(options: UsePatientsOptions = {}): UsePatientsReturn {
  const {
    filters = {},
    limit = 100,
    offset = 0,
  } = options;
  // A telehealth demo visitor's lists leave out the surgical seed copies (utils/setupListFilter.ts).
  const leftOutKey = useLeftOutPatientsKey();

  // Build WHERE conditions from filters
  const { sql, params } = useMemo(() => {
    const conditions: string[] = [];
    const queryParams: any[] = [];

    const leftOut = leftOutPatientsFilter(leftOutKey);
    if (leftOut) {
      conditions.push(leftOut.condition);
      queryParams.push(leftOut.param);
    }

    // Status filter
    if (filters.status) {
      conditions.push('status = ?');
      queryParams.push(filters.status);
    }

    // Priority filter
    if (filters.priority) {
      conditions.push('priority = ?');
      queryParams.push(filters.priority);
    }

    // Specialty filter
    if (filters.specialty) {
      const specialty = patientSpecialtyFilter(filters.specialty);
      conditions.push(specialty.condition);
      queryParams.push(specialty.param);
    }

    // Hospital filter
    if (filters.hospital) {
      conditions.push('hospital = ?');
      queryParams.push(filters.hospital);
    }

    // Mission filter (multi-select)
    if (filters.missionIds && filters.missionIds.length > 0) {
      const placeholders = filters.missionIds.map(() => '?').join(', ');
      conditions.push(`mission_id IN (${placeholders})`);
      queryParams.push(...filters.missionIds);
    }

    // Search filter (name, email, telegram)
    if (filters.search && filters.search.trim()) {
      const searchTerm = `%${filters.search.trim()}%`;
      conditions.push(
        '(first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR telegram_chat_id LIKE ?)'
      );
      queryParams.push(searchTerm, searchTerm, searchTerm, searchTerm);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT ${patientRowsSelect()} FROM ${TABLES.PATIENTS}
      ${whereClause}
      ORDER BY
        CASE priority
          WHEN 'Urgent' THEN 1
          WHEN 'High' THEN 2
          WHEN 'Medium' THEN 3
          WHEN 'Low' THEN 4
          ELSE 5
        END,
        created_at DESC
      LIMIT ${limit}
      OFFSET ${offset}
    `;

    return { sql, params: queryParams };
  }, [filters, limit, offset, leftOutKey]);

  // Query patients
  const query = usePowerSyncQuery<any>(sql, params, {
    refetchInterval: 30000, // Refresh every 30 seconds
    retry: 3,
    staleTime: 10000,
  });

  // Get total count (without pagination)
  const countSql = useMemo(() => {
    const conditions: string[] = [];
    const queryParams: any[] = [];

    const leftOut = leftOutPatientsFilter(leftOutKey);
    if (leftOut) {
      conditions.push(leftOut.condition);
      queryParams.push(leftOut.param);
    }

    if (filters.status) {
      conditions.push('status = ?');
      queryParams.push(filters.status);
    }

    if (filters.priority) {
      conditions.push('priority = ?');
      queryParams.push(filters.priority);
    }

    if (filters.specialty) {
      const specialty = patientSpecialtyFilter(filters.specialty);
      conditions.push(specialty.condition);
      queryParams.push(specialty.param);
    }

    if (filters.search && filters.search.trim()) {
      const searchTerm = `%${filters.search.trim()}%`;
      conditions.push(
        '(first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR telegram_chat_id LIKE ?)'
      );
      queryParams.push(searchTerm, searchTerm, searchTerm, searchTerm);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    return {
      sql: `SELECT COUNT(*) as count FROM ${TABLES.PATIENTS} ${whereClause}`,
      params: queryParams,
    };
  }, [filters, leftOutKey]);

  const countQuery = usePowerSyncQuery<{ count: number }>(
    countSql.sql,
    countSql.params,
    { refetchInterval: 30000 }
  );

  // Convert database rows to typed Patient objects
  const patients = useMemo(() => {
    if (!query.data) return [];
    return query.data.map(mapRowToPatient);
  }, [query.data]);

  const totalCount = countQuery.data?.[0]?.count || 0;

  return {
    patients,
    loading: query.isLoading,
    error: query.error,
    refresh: query.refetch,
    isRefetching: query.isRefetching,
    totalCount,
  };
}

/**
 * Hook to get a single patient by ID
 *
 * @param patientId - The patient ID to fetch
 *
 * @example
 * ```tsx
 * function PatientHeader({ patientId }) {
 *   const { patient, loading } = usePatient(patientId);
 *
 *   if (loading) return <LoadingSpinner />;
 *   if (!patient) return <NotFound />;
 *
 *   return <PatientName patient={patient} />;
 * }
 * ```
 */
export function usePatient(
  patientId: string | undefined
): {
  patient: Patient | null;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const query = usePowerSyncQuery<any>(
    `SELECT ${patientRowsSelect()} FROM ${TABLES.PATIENTS} WHERE id = ? LIMIT 1`,
    patientId ? [patientId] : [],
    {
      enabled: !!patientId,
      refetchInterval: 10000,
    }
  );

  const patient = useMemo(() => {
    if (!query.data?.[0]) return null;
    return mapRowToPatient(query.data[0]);
  }, [query.data]);

  return {
    patient,
    loading: query.isLoading,
    error: query.error,
    refresh: query.refetch,
  };
}

/**
 * Hook to get patients with their unread message counts
 *
 * @example
 * ```tsx
 * function PatientListWithMessages() {
 *   const { patients, loading } = usePatientsWithMessages({
 *     filters: { status: 'Triaged' }
 *   });
 *
 *   return patients.map(patient => (
 *     <PatientCard
 *       key={patient.id}
 *       patient={patient}
 *       unreadCount={patient.unreadMessages}
 *     />
 *   ));
 * }
 * ```
 */
export function usePatientsWithMessages(
  options: UsePatientsOptions = {}
): {
  patients: PatientWithMessages[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const {
    filters = {},
    limit = 100,
    offset = 0,
  } = options;
  // A telehealth demo visitor's lists leave out the surgical seed copies (utils/setupListFilter.ts).
  const leftOutKey = useLeftOutPatientsKey();

  // Build query with JOIN to get unread message counts
  const { sql, params } = useMemo(() => {
    const conditions: string[] = [];
    const queryParams: any[] = [];

    if (filters.status) {
      conditions.push('p.status = ?');
      queryParams.push(filters.status);
    }

    if (filters.priority) {
      conditions.push('p.priority = ?');
      queryParams.push(filters.priority);
    }

    if (filters.specialty) {
      const specialty = patientSpecialtyFilter(filters.specialty, 'p');
      conditions.push(specialty.condition);
      queryParams.push(specialty.param);
    }

    // Hospital filter
    if (filters.hospital) {
      conditions.push('p.hospital = ?');
      queryParams.push(filters.hospital);
    }

    // Mission filter (multi-select)
    if (filters.missionIds && filters.missionIds.length > 0) {
      const placeholders = filters.missionIds.map(() => '?').join(', ');
      conditions.push(`p.mission_id IN (${placeholders})`);
      queryParams.push(...filters.missionIds);
    }

    // Search by name only: the list holds no contact details.
    if (filters.search && filters.search.trim()) {
      const searchTerm = `%${filters.search.trim()}%`;
      conditions.push('(p.first_name LIKE ? OR p.last_name LIKE ?)');
      queryParams.push(searchTerm, searchTerm);
    }

    const leftOut = leftOutPatientsFilter(leftOutKey, 'p');
    if (leftOut) {
      conditions.push(leftOut.condition);
      queryParams.push(leftOut.param);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // The shared list columns only (PATIENT_LIST_FIELDS), plus the chat's unread count.
    const sql = `
      SELECT
        ${patientListSelect('p')},
        CASE WHEN tt.chat_id IS NULL OR tt.chat_id = '' THEN 0 ELSE 1 END AS has_thread,
        COALESCE(tt.unread_count, 0) as unread_messages
      FROM ${patientListRows()} p
      LEFT JOIN ${TABLES.TELEGRAM_THREADS} tt ON p.id = tt.patient_id
      ${whereClause}
      ORDER BY
        CASE p.priority
          WHEN 'Urgent' THEN 1
          WHEN 'High' THEN 2
          WHEN 'Medium' THEN 3
          WHEN 'Low' THEN 4
          ELSE 5
        END,
        p.created_at DESC
      LIMIT ${limit}
      OFFSET ${offset}
    `;

    return { sql, params: queryParams };
  }, [filters, limit, offset, leftOutKey]);

  const query = usePowerSyncQuery<any>(sql, params, {
    refetchInterval: 15000,
    retry: 3,
  });

  const patients = useMemo(() => {
    if (!query.data) return [];
    return query.data.map((row): PatientWithMessages => ({
      ...mapRowToListItem(row),
      unreadMessages: row.unread_messages || 0,
    }));
  }, [query.data]);

  return {
    patients,
    loading: query.isLoading,
    error: query.error,
    refresh: query.refetch,
  };
}
