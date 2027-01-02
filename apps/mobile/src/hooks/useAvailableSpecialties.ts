// apps/mobile/src/hooks/useAvailableSpecialties.ts
// Queries PowerSync users table for authorized doctors' specialties (works offline)

import { useMemo } from 'react';
import { usePowerSyncQuery } from './powersync';
import { specialtyNameKey } from '@firstline/shared/org';
import { userSpecialtiesColumn } from '../db/specialtySql';
import { accountIsClinicianSql } from '../db/accountTypeSql';

interface DoctorRow {
  doctor_specialty: string | null;
}

/**
 * Hook to get available doctor specialties from the local PowerSync database.
 * Queries the users table for authorized doctors and extracts their specialties.
 * Works fully offline since the users table is synced via PowerSync.
 */
export function useAvailableSpecialties() {
  const { data, isLoading, error } = usePowerSyncQuery<DoctorRow>(
    `SELECT ${userSpecialtiesColumn()} FROM users WHERE ${accountIsClinicianSql()} AND authorized = 1`,
    [],
    { staleTime: 1000 * 60 * 10 }, // 10 min stale time
  );

  const availableSpecialties = useMemo(() => {
    if (!data) return [];

    const specialtySet = new Set<string>();

    for (const row of data) {
      if (!row.doctor_specialty) continue;
      try {
        const parsed = JSON.parse(row.doctor_specialty);
        if (Array.isArray(parsed)) {
          for (const s of parsed) {
            if (typeof s === 'string') specialtySet.add(s);
          }
        } else if (typeof parsed === 'string') {
          specialtySet.add(parsed);
        }
      } catch {
        // If it's not JSON, treat it as a plain string
        if (typeof row.doctor_specialty === 'string' && row.doctor_specialty.trim()) {
          specialtySet.add(row.doctor_specialty.trim());
        }
      }
    }

    // Every name an approved clinician holds, whatever its field: a telehealth organization's
    // Medicine and mental health names count as much as the orthopedic ones (org-modules D7).
    return [...specialtySet];
  }, [data]);

  // Names compare as everywhere else: outer white space and case ignored.
  const availabilitySet = useMemo(
    () => new Set(availableSpecialties.map(specialtyNameKey)),
    [availableSpecialties],
  );

  return {
    availableSpecialties,
    hasSpecialty: (specialty: string) => availabilitySet.has(specialtyNameKey(specialty)),
    isLoading,
    error,
  };
}
