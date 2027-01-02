// apps/mobile/src/utils/patientStatusRules.ts
//
// The dashboard's status, priority and specialty rules on the phone, read from the patient's
// status set (docs/features/org-modules/README.md, D5, D6; hooks/useStatusSet.ts). The rules
// themselves are the shared ones (@firstline/shared/patient-dashboard), as on the web:
//
// - Surgical set: unchanged. Triage sets the status before the priority (the phone's stricter
//   order: priority is locked while the patient is 'Pre-Op / Not Cleared'), and a specialty needs
//   both. Clinicians may not set a patient back to 'Pre-Op / Not Cleared'.
// - Telehealth set: priority first; the specialty needs only the priority, and picking it moves
//   New to In care in the same save (offline too: specialtyPickFields). Clinicians may not set a
//   patient back to New.
//
// A patient whose stored status belongs to the other set keeps it: the picker offers the set plus
// that value (statusOptionsFor).

import {
  IN_CARE_STATUS,
  isTelehealthSet,
  statusAfterSpecialtyPick,
  type StatusSet,
} from '@firstline/shared/patient';
import {
  getFilteredStatusOptions,
  hasStatusAndPriority,
  isPriorityLockedForTriage,
  SPECIALTY_NEEDS_PRIORITY,
} from '@firstline/shared/patient-dashboard';
import { isTriage } from '@firstline/shared/user';
import { patientSpecialtyPickColumns } from '../db/specialtySql';

/** Surgical set: the phone's own sentences, as before Phase 5. */
export const PRIORITY_NEEDS_STATUS_MESSAGE =
  "Please select a status other than 'Pre-Op / Not Cleared' before changing priority.";
export const SPECIALTY_NEEDS_STATUS_AND_PRIORITY_MESSAGE =
  'Please select status and priority before changing specialty.';
/** Telehealth set: the shared sentence (the web's specialty cell says the same). */
export const SPECIALTY_NEEDS_PRIORITY_MESSAGE = SPECIALTY_NEEDS_PRIORITY;

export interface DashboardActionInput {
  set: StatusSet;
  accountType: string | null | undefined;
  status: string | null | undefined;
  priority: string | null | undefined;
  /** canChangePatientSpecialties(user) and a handler to save with. */
  canChangeSpecialty: boolean;
}

export interface DashboardActionRules {
  /** What the status sheet offers this person for this patient. */
  statusOptions: readonly string[];
  /** Triage must set a status first (surgical set only). */
  priorityLocked: boolean;
  /** The specialty button is off (no right, or the gate is not met yet). */
  specialtyLocked: boolean;
  /** Why the gate is not met, for the alert (empty when it is met). */
  specialtyGateMessage: string;
}

export function dashboardActionRules({
  set,
  accountType,
  status,
  priority,
  canChangeSpecialty,
}: DashboardActionInput): DashboardActionRules {
  const session = { user: { accountType: accountType ?? undefined } };
  const gateMet = hasStatusAndPriority(status, priority, set);
  return {
    statusOptions: getFilteredStatusOptions(session, set, status),
    priorityLocked: isTriage(accountType) && isPriorityLockedForTriage(status, set),
    specialtyLocked: !canChangeSpecialty || !gateMet,
    specialtyGateMessage: gateMet
      ? ''
      : isTelehealthSet(set)
        ? SPECIALTY_NEEDS_PRIORITY_MESSAGE
        : SPECIALTY_NEEDS_STATUS_AND_PRIORITY_MESSAGE,
  };
}

/**
 * The columns a specialty pick writes on this phone when the server can't be reached: the
 * pick (JSON text of the names, in the row's pick column; db/specialtySql.ts) and, in the
 * telehealth set, In care for a patient who is New (D6). They upload as
 * PATCH /api/patient/{id}, which accepts both (the pick as its field `specialties`).
 */
export function specialtyPickFields(
  set: StatusSet,
  storedStatus: string | null | undefined,
  specialties: readonly string[],
): Record<string, string> {
  const moved = statusAfterSpecialtyPick(set, storedStatus, specialties);
  return {
    ...patientSpecialtyPickColumns(specialties),
    ...(moved ? { status: moved } : {}),
  };
}

/**
 * The middle count on the dashboard header: patients in surgery (surgical set), patients in
 * care (telehealth set, so no surgery word shows with surgery off).
 */
export function dashboardActiveCount(set: StatusSet): { status: string; label: string } {
  return isTelehealthSet(set)
    ? { status: IN_CARE_STATUS, label: IN_CARE_STATUS }
    : { status: 'Peri-Op / In Surgery', label: 'In Surgery' };
}
