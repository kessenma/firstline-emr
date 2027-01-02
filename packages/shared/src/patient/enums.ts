// ─── Patient Status ─────────────────────────────────────────────────────────

import { CLINICIAN, TRIAGE, isClinician } from '../user/accountTypes';

// Two fixed sets share the one `status` column (docs/features/org-modules/README.md, D5, D6):
// the surgical set (today's five) and the telehealth set. Which one a patient follows comes from
// the organization's surgery module (statusSetFor); missions bring their own modules in Phase 7.
// A patient whose stored value belongs to the other set keeps it and shows it as it is.

export type SurgicalStatus =
  | 'Pre-Op / Not Cleared'
  | 'Pre-Op / Cleared'
  | 'Peri-Op / In Surgery'
  | 'Post-Op / In-Patient'
  | 'Post-Op / Discharged';

export type TelehealthStatus = 'New' | 'In care' | 'Follow-up' | 'Closed';

export type PatientStatus = SurgicalStatus | TelehealthStatus;

/** Today's five, in their order. The first is where a new patient starts. */
export const SURGICAL_STATUSES: readonly SurgicalStatus[] = [
  'Pre-Op / Not Cleared',
  'Pre-Op / Cleared',
  'Peri-Op / In Surgery',
  'Post-Op / In-Patient',
  'Post-Op / Discharged',
] as const;

/** The telehealth set (ORG4). The first is where a new patient starts. */
export const TELEHEALTH_STATUSES: readonly TelehealthStatus[] = [
  'New',
  'In care',
  'Follow-up',
  'Closed',
] as const;

/** Every value the database's `status` enum holds (both sets). */
export const ALL_PATIENT_STATUSES: readonly PatientStatus[] = [
  ...SURGICAL_STATUSES,
  ...TELEHEALTH_STATUSES,
] as const;

/**
 * The surgical set. Kept under its old name for the phone, which moves onto statusSetFor() in
 * Phase 5; new code asks statusSetFor() or ALL_PATIENT_STATUSES.
 */
export const PATIENT_STATUS_VALUES: readonly SurgicalStatus[] = SURGICAL_STATUSES;

export const PATIENT_STATUS_LABELS: Record<PatientStatus, string> = {
  'Pre-Op / Not Cleared': 'Pre-Op / Not Cleared',
  'Pre-Op / Cleared': 'Pre-Op / Cleared',
  'Peri-Op / In Surgery': 'Peri-Op / In Surgery',
  'Post-Op / In-Patient': 'Post-Op / In-Patient',
  'Post-Op / Discharged': 'Post-Op / Discharged',
  'New': 'New',
  'In care': 'In care',
  'Follow-up': 'Follow-up',
  'Closed': 'Closed',
} as const;

export const PATIENT_STATUS_COLORS: Record<PatientStatus, string> = {
  'Pre-Op / Not Cleared': '#6B7280',
  'Pre-Op / Cleared': '#3B82F6',
  'Peri-Op / In Surgery': '#F59E0B',
  'Post-Op / In-Patient': '#10B981',
  'Post-Op / Discharged': '#6B7280',
  'New': '#6B7280',
  'In care': '#3B82F6',
  'Follow-up': '#10B981',
  'Closed': '#6B7280',
} as const;

/** A value the database's `status` column can hold (either set). */
export function isValidPatientStatus(value: string): value is PatientStatus {
  return ALL_PATIENT_STATUSES.includes(value as PatientStatus);
}

/** The surgical start value, and the database column's default. */
export const DEFAULT_PATIENT_STATUS: SurgicalStatus = 'Pre-Op / Not Cleared';

/** The telehealth start value: triage has not picked a specialty yet. */
export const NEW_STATUS: TelehealthStatus = 'New';
/** Telehealth: a specialty is picked, someone is on it (D6). */
export const IN_CARE_STATUS: TelehealthStatus = 'In care';

/** Where a patient's care has ended, in either set: the archive holds these. */
export const CLOSED_STATUSES: readonly PatientStatus[] = ['Post-Op / Discharged', 'Closed'] as const;

/** A set of statuses: SURGICAL_STATUSES or TELEHEALTH_STATUSES. */
export type StatusSet = readonly PatientStatus[];

/** The set a patient follows: surgical while the surgery module is on, telehealth otherwise. */
export function statusSetFor(surgeryOn: boolean): StatusSet {
  return surgeryOn ? SURGICAL_STATUSES : TELEHEALTH_STATUSES;
}

export function isTelehealthSet(set: StatusSet): boolean {
  return set[0] === NEW_STATUS;
}

/** Where a new patient of this set starts: the set's first value. */
export function defaultStatusFor(set: StatusSet): PatientStatus {
  return set[0];
}

/** The set's closing value (the archive). */
export function closedStatusFor(set: StatusSet): PatientStatus {
  return set[set.length - 1];
}

export function isClosedStatus(status: string | null | undefined): boolean {
  return CLOSED_STATUSES.includes(status as PatientStatus);
}

/** Not triaged yet: either set's first value (or nothing stored). */
export function isUntriagedStatus(status: string | null | undefined): boolean {
  return !status || status === DEFAULT_PATIENT_STATUS || status === NEW_STATUS;
}

/**
 * The status a new patient is stored with: a missing value or the surgical default becomes
 * the set's first value (the database default stays surgical, and server-side creates, CSV
 * files and older clients rely on it). Anything else is returned as sent; check it with
 * statusChangeProblem().
 */
export function statusOnCreate(set: StatusSet, sent: string | null | undefined): string {
  if (!sent || sent === DEFAULT_PATIENT_STATUS) return defaultStatusFor(set);
  return sent;
}

/**
 * Null when `next` may be stored for a patient of this set: a value of the set, or the value
 * the patient already has. Otherwise the sentence for a 400 answer.
 */
export function statusChangeProblem(
  set: StatusSet,
  next: string,
  stored?: string | null,
): string | null {
  if ((set as readonly string[]).includes(next)) return null;
  if (stored != null && next === stored) return null;
  return `status must be one of: ${set.join(', ')}`;
}

/** What a picker offers: the set, plus a stored value from the other set (shown as it is). */
export function statusOptionsFor(set: StatusSet, current?: string | null): readonly string[] {
  if (!current || (set as readonly string[]).includes(current)) return set;
  return [...set, current];
}

/**
 * Telehealth (D6): picking a specialty moves New to In care in the same save. Returns the new
 * status, or null when the status stays as it is (surgical set, not New, or no specialty).
 */
export function statusAfterSpecialtyPick(
  set: StatusSet,
  stored: string | null | undefined,
  specialties: readonly string[] | null | undefined,
): PatientStatus | null {
  if (!isTelehealthSet(set) || stored !== NEW_STATUS) return null;
  return specialties && specialties.length > 0 ? IN_CARE_STATUS : null;
}

// ─── Patient Priority (DB-canonical values) ─────────────────────────────────

export type PatientPriority =
  | 'Not Selected'
  | 'Routine'
  | 'Moderate'
  | 'Urgent'
  | 'Emergency';

export const PATIENT_PRIORITY_VALUES: readonly PatientPriority[] = [
  'Not Selected',
  'Routine',
  'Moderate',
  'Urgent',
  'Emergency',
] as const;

export const PATIENT_PRIORITY_LABELS: Record<PatientPriority, string> = {
  'Not Selected': 'Not Selected',
  'Routine': 'Routine',
  'Moderate': 'Moderate',
  'Urgent': 'Urgent',
  'Emergency': 'Emergency',
} as const;

export const PATIENT_PRIORITY_ORDER: Record<PatientPriority, number> = {
  'Emergency': 0,
  'Urgent': 1,
  'Moderate': 2,
  'Routine': 3,
  'Not Selected': 4,
} as const;

export const PATIENT_PRIORITY_COLORS: Record<PatientPriority, string> = {
  'Emergency': '#DC2626',
  'Urgent': '#EA580C',
  'Moderate': '#CA8A04',
  'Routine': '#16A34A',
  'Not Selected': '#6B7280',
} as const;

export function isValidPatientPriority(value: string): value is PatientPriority {
  return PATIENT_PRIORITY_VALUES.includes(value as PatientPriority);
}

export function sortByPriority<T extends { priority?: PatientPriority }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aPriority = a.priority || 'Not Selected';
    const bPriority = b.priority || 'Not Selected';
    return PATIENT_PRIORITY_ORDER[aPriority] - PATIENT_PRIORITY_ORDER[bPriority];
  });
}

export const DEFAULT_PATIENT_PRIORITY: PatientPriority = 'Not Selected';

// ─── Baseline Ambulatory ────────────────────────────────────────────────────

export type BaselineAmbu =
  | 'Not Selected'
  | 'Independent'
  | 'Boot'
  | 'Crutches'
  | 'Walker'
  | 'Non-Ambulatory';

export const BASELINE_AMBU_VALUES: readonly BaselineAmbu[] = [
  'Not Selected',
  'Independent',
  'Boot',
  'Crutches',
  'Walker',
  'Non-Ambulatory',
] as const;

// ─── Gender ─────────────────────────────────────────────────────────────────

export type Gender = 'Male' | 'Female' | 'Other' | 'Prefer not to say';

export const GENDER_VALUES: readonly Gender[] = [
  'Male',
  'Female',
  'Other',
  'Prefer not to say',
] as const;

export const GENDER_LABELS: Record<Gender, string> = {
  'Male': 'Male',
  'Female': 'Female',
  'Other': 'Other',
  'Prefer not to say': 'Prefer not to say',
} as const;

export function isValidGender(value: string): value is Gender {
  return GENDER_VALUES.includes(value as Gender);
}

export const DEFAULT_GENDER: Gender | undefined = undefined;

// ─── Account Type ───────────────────────────────────────────────────────────

export type AccountType =
  | typeof CLINICIAN
  | typeof TRIAGE
  | 'Admin'
  | 'Nurse'
  | 'Coordinator';

export const ACCOUNT_TYPE_VALUES: readonly AccountType[] = [
  CLINICIAN,
  TRIAGE,
  'Admin',
  'Nurse',
  'Coordinator',
] as const;

/**
 * The word people read for a stored account type. This map is the one place where a stored
 * account type becomes a word (plan docs/features/specialties-and-demo-entry, D9): screens and
 * server texts call accountTypeWord() and do not spell the word for an account's type
 * themselves.
 *
 * Since the cutover the stored value is the word itself. The value stored before it is still
 * read as "Clinician" by accountTypeWord(): a profile log entry, a note's record of who
 * edited it and a backup made before the cutover keep it (accountTypeWords.test.ts holds
 * both).
 */
export const ACCOUNT_TYPE_WORDS: Readonly<Record<AccountType, string>> = {
  [CLINICIAN]: 'Clinician',
  [TRIAGE]: 'Triage',
  Admin: 'Admin',
  Nurse: 'Nurse',
  Coordinator: 'Coordinator',
};

/**
 * A stored account type as people read it: a clinician's word, the one stored today or the
 * one stored before the cutover, reads "Clinician"; the others read as stored. A value this
 * map does not know is shown as it is; nothing is ever hidden.
 */
export function accountTypeWord(stored: string | null | undefined): string {
  if (!stored) return '';
  const words: Readonly<Record<string, string>> = ACCOUNT_TYPE_WORDS;
  if (words[stored]) return words[stored];
  // Some screens hold the value in lower case ("clinician", "triage").
  const titled = stored.charAt(0).toUpperCase() + stored.slice(1).toLowerCase();
  if (words[titled]) return words[titled];
  // The word from before the cutover, in either case: history keeps it.
  if (isClinician(stored) || isClinician(titled)) return words[CLINICIAN];
  return stored;
}

/** The formal name, where a screen has room for it ("Triage Nurse", "Administrator"). */
export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  [CLINICIAN]: ACCOUNT_TYPE_WORDS[CLINICIAN],
  [TRIAGE]: 'Triage Nurse',
  'Admin': 'Administrator',
  'Nurse': 'Nurse',
  'Coordinator': 'Coordinator',
} as const;

/**
 * Lucide icon *names*, not components.
 *
 * Web imports from `lucide-react` and mobile from `lucide-react-native`; the
 * component types are not portable across the two, so this module carries the
 * mapping and each platform resolves the name to its own icon. Same reason
 * ROLE_BADGE_COLORS in ../care-team/constants.ts ships hex rather than classes.
 *
 * Seeded from the mobile AccountSwitcher's roleConfig so the call directory and
 * the account switcher cannot drift apart.
 */
export const ACCOUNT_TYPE_ICONS: Record<AccountType, string> = {
  [CLINICIAN]: 'Stethoscope',
  [TRIAGE]: 'Users',
  'Admin': 'ShieldCheck',
  'Nurse': 'HeartPulse',
  'Coordinator': 'ClipboardList',
} as const;

export const ACCOUNT_TYPE_PERMISSIONS: Record<AccountType, string[]> = {
  [CLINICIAN]: ['read_patients', 'write_patients', 'read_notes', 'write_notes'],
  [TRIAGE]: ['read_patients', 'write_patients', 'triage_patients'],
  'Admin': ['*'],
  'Nurse': ['read_patients', 'write_notes', 'update_vitals'],
  'Coordinator': ['read_patients', 'write_patients', 'coordination'],
} as const;

export function isValidAccountType(value: string): value is AccountType {
  return ACCOUNT_TYPE_VALUES.includes(value as AccountType);
}

export function hasPermission(accountType: AccountType, permission: string): boolean {
  const permissions = ACCOUNT_TYPE_PERMISSIONS[accountType];
  return permissions.includes('*') || permissions.includes(permission);
}

export const DEFAULT_ACCOUNT_TYPE: AccountType = TRIAGE;
