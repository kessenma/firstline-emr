import type { DashboardFilters, DashboardUserSession, MissionStatusGroup } from './types';
import {
  PATIENT_PRIORITY_VALUES,
  SURGICAL_STATUSES,
  DEFAULT_PATIENT_STATUS,
  NEW_STATUS,
  isTelehealthSet,
  statusOptionsFor,
  type StatusSet,
} from '../patient/enums';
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
//
// Each rule takes the patient's status set (docs/features/org-modules/README.md, D5, D6). Left
// out, it is the surgical set: today's rules, which the phone keeps until Phase 5.

/** The sentence under a locked specialty picker (surgical set). */
export const SPECIALTY_NEEDS_STATUS_AND_PRIORITY =
  'Select both Status and Priority before choosing a specialty.';
/** Telehealth: priority first; picking the specialty moves New to In care (D6). */
export const SPECIALTY_NEEDS_PRIORITY = 'Select a Priority before choosing a specialty.';

const hasPriority = (priority?: string | null) => Boolean(priority && priority !== 'Not Selected');

/**
 * May a specialty be chosen yet? Surgical set: once the patient has a status past
 * 'Pre-Op / Not Cleared' and a priority. Telehealth set: once the patient has a priority (the
 * specialty then moves New to In care).
 */
export function hasStatusAndPriority(
  status?: string | null,
  priority?: string | null,
  set: StatusSet = SURGICAL_STATUSES,
): boolean {
  if (isTelehealthSet(set)) return hasPriority(priority);
  const hasValidStatus = Boolean(status && status !== DEFAULT_PATIENT_STATUS);
  return hasValidStatus && hasPriority(priority);
}

export function canEditSpecialty(
  session: DashboardUserSession | null,
  status?: string,
  priority?: string,
  set: StatusSet = SURGICAL_STATUSES,
): boolean {
  return canChangePatientSpecialties(session?.user) && hasStatusAndPriority(status, priority, set);
}

export function getSpecialtyTooltipMessage(
  session: DashboardUserSession | null,
  status?: string,
  priority?: string,
  set: StatusSet = SURGICAL_STATUSES,
): string | null {
  if (!canChangePatientSpecialties(session?.user)) {
    return SPECIALTY_CHANGE_DENIED_MESSAGE;
  }
  if (!hasStatusAndPriority(status, priority, set)) {
    return isTelehealthSet(set) ? SPECIALTY_NEEDS_PRIORITY : SPECIALTY_NEEDS_STATUS_AND_PRIORITY;
  }
  return null;
}

/**
 * Must triage set a status before the priority? Only in the surgical set, while the patient is
 * still 'Pre-Op / Not Cleared'. In telehealth the priority comes first.
 */
export function isPriorityLockedForTriage(
  status: string | null | undefined,
  set: StatusSet = SURGICAL_STATUSES,
): boolean {
  if (isTelehealthSet(set)) return false;
  return status === DEFAULT_PATIENT_STATUS;
}

/**
 * The statuses a person may pick: the patient's set, plus the patient's own stored value when
 * it belongs to the other set (`current`, shown as it is). Clinicians can't set a patient back
 * to the set's first value ('Pre-Op / Not Cleared', 'New').
 */
export function getFilteredStatusOptions(
  session: DashboardUserSession | null,
  set: StatusSet = SURGICAL_STATUSES,
  current?: string | null,
): readonly string[] {
  const options = statusOptionsFor(set, current);
  if (isClinician(session?.user?.accountType)) {
    return options.filter((s) => s !== set[0]);
  }
  return options;
}

/**
 * May this account set a patient to a start value ('Pre-Op / Not Cleared', 'New')? Clinicians
 * may not (D6); everyone may pick any other value.
 */
export function maySetStartStatus(accountType: string | null | undefined, next: string): boolean {
  if (next !== DEFAULT_PATIENT_STATUS && next !== NEW_STATUS) return true;
  return !isClinician(accountType);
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
