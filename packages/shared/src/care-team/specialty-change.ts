/**
 * Who may change a patient's specialties.
 *
 * Specialties decide which doctors open a chart without joining its care team
 * (see ./chart-access), so only triage, coordinators and admins set them. The
 * web and phone dashboards hide or disable the control for everyone else, and
 * the patient routes refuse the change.
 */

import { TRIAGE } from '../user/accountTypes';

export interface SpecialtyEditor {
  accountType?: string | null;
  isAdmin?: boolean | null;
}

export const SPECIALTY_EDITOR_ACCOUNT_TYPES: readonly string[] = [TRIAGE, 'Coordinator', 'Admin'];

export const SPECIALTY_CHANGE_DENIED_MESSAGE =
  "Only triage, coordinators and admins can change a patient's specialty.";

export function canChangePatientSpecialties(user: SpecialtyEditor | null | undefined): boolean {
  if (!user) return false;
  if (user.isAdmin) return true;
  return !!user.accountType && SPECIALTY_EDITOR_ACCOUNT_TYPES.includes(user.accountType);
}

function normalise(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
}

/** True when `next` names a different set of specialties than `current` (order and blanks ignored). */
export function specialtiesDiffer(current: unknown, next: unknown): boolean {
  const a = normalise(current);
  const b = normalise(next);
  return a.length !== b.length || a.some((s, i) => s !== b[i]);
}
