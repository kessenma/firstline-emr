import type { DashboardFilters, DashboardUserSession, MissionStatusGroup } from './types';
import { PATIENT_STATUS_VALUES, PATIENT_PRIORITY_VALUES } from '../patient/enums';
import {
  canChangePatientSpecialties,
  SPECIALTY_CHANGE_DENIED_MESSAGE,
} from '../care-team/specialty-change';
import { isClinician, isKnownAccountType, isTriage } from '../user/accountTypes';

// ── Filter counting ──

export function getActiveFilterCount(filters: DashboardFilters): number {
  let count = 0;
  if (filters.status) count++;
  if (filters.priority) count++;
  if (filters.specialty) count++;
  if (filters.hospital) count++;
  if (filters.missionIds.length > 0) count++;
  if (filters.careTeamScope !== 'all') count++;
  if (filters.showFollowUps) count++;
  if (filters.showUnassignedSpecialty) count++;
  if (filters.showConflictsOnly) count++;
  if (filters.showTelegramOnly) count++;
  return count;
}

// ── Mission grouping ──

export function classifyMissionStatus(status: string): MissionStatusGroup {
  const lower = status.toLowerCase();
  if (lower === 'completed' || lower === 'archived') return 'completed';
  if (lower === 'planned' || lower === 'upcoming' || lower === 'draft') return 'planned';
  return 'active';
}

// ── Business rules ──

/** A specialty is chosen only after the patient has a status and a priority. */
export function hasStatusAndPriority(status?: string | null, priority?: string | null): boolean {
  const hasValidStatus = Boolean(status && status !== 'Pre-Op / Not Cleared');
  const hasValidPriority = Boolean(priority && priority !== 'Not Selected');
  return hasValidStatus && hasValidPriority;
}

export function canEditSpecialty(
  session: DashboardUserSession | null,
  status?: string,
  priority?: string,
): boolean {
  return canChangePatientSpecialties(session?.user) && hasStatusAndPriority(status, priority);
}

export function getSpecialtyTooltipMessage(
  session: DashboardUserSession | null,
  status?: string,
  priority?: string,
): string | null {
  if (!canChangePatientSpecialties(session?.user)) {
    return SPECIALTY_CHANGE_DENIED_MESSAGE;
  }
  if (!status || status === 'Pre-Op / Not Cleared' || !priority || priority === 'Not Selected') {
    return 'Select both Status and Priority before choosing a specialty.';
  }
  return null;
}

export function getFilteredStatusOptions(session: DashboardUserSession | null): readonly string[] {
  if (isClinician(session?.user?.accountType)) {
    return PATIENT_STATUS_VALUES.filter((s) => s !== 'Pre-Op / Not Cleared');
  }
  return PATIENT_STATUS_VALUES;
}

export function getFilteredPriorityOptions(session: DashboardUserSession | null): readonly string[] {
  if (isClinician(session?.user?.accountType)) {
    return PATIENT_PRIORITY_VALUES.filter((p) => p !== 'Not Selected');
  }
  return PATIENT_PRIORITY_VALUES;
}

export function isTriageUser(session: DashboardUserSession | null): boolean {
  return isTriage(session?.user?.accountType);
}

export function isDoctorUser(session: DashboardUserSession | null): boolean {
  return isClinician(session?.user?.accountType);
}

export function shouldShowCareTeamScope(accountType?: string): boolean {
  return isKnownAccountType(accountType);
}
