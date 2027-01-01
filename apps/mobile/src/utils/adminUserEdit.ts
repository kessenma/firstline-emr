// apps/mobile/src/utils/adminUserEdit.ts
//
// Admin → Existing Users → a person → Edit: what to send. PATCH /api/user/{id} changes names,
// account type, specialties, languages, countries, gender and date of birth, as the web's admin
// edit does (sections/userProfileAdminViewModel.ts); it never changes an email, so the form
// shows the email read-only. Only fields that changed are sent (utils/profileSync.ts), so a
// colleague's change to another field isn't overwritten. The checks are the server's, so the
// form never sends a value the route refuses. Pure; tested in __tests__/adminUserEdit.test.ts.

import {
  LAST_SPECIALTY_MESSAGE,
  MAX_DOCTOR_SPECIALTIES,
  STORED_ACCOUNT_TYPES,
  isClinician,
  removesLastSpecialty,
} from '@firstline/shared/user';
import { profilePatchBody } from './profileSync';
import { parseLanguageLevels, type LanguageLevels } from '@firstline/shared/constants/knownLanguages';

/** The genders the server stores (the Postgres `gender` enum); null clears it. */
export const ADMIN_GENDER_CHOICES = ['Male', 'Female'] as const;
export type AdminGender = (typeof ADMIN_GENDER_CHOICES)[number];

export interface AdminUserChanges {
  firstName?: string;
  lastName?: string;
  accountType?: string;
  doctorSpecialty?: string[];
  languages?: string[];
  /** A level for some languages (board voice-tinyasr Q12); null clears them. */
  languageLevels?: LanguageLevels | null;
  countries?: string[];
  gender?: AdminGender | null;
  /** `YYYY-MM-DD`, or null to clear. */
  dob?: string | null;
}

/**
 * What the form holds. Names are always there; the other fields are there once the person's
 * profile has loaded (GET /api/user/{id}), and a field the form doesn't hold is never sent.
 */
export interface AdminUserForm {
  firstName: string;
  lastName: string;
  accountType?: string;
  doctorSpecialty?: string[];
  languages?: string[];
  languageLevels?: LanguageLevels | null;
  countries?: string[];
  gender?: AdminGender | null;
  dob?: string | null;
}

export type AdminUserEdit =
  | { kind: 'invalid'; message: string }
  | { kind: 'unchanged' }
  | { kind: 'changes'; changes: AdminUserChanges };

/** What an edit is compared with: the loaded profile, where an older row may hold a null list. */
export type AdminUserOriginal = Omit<AdminUserForm, 'doctorSpecialty' | 'languages' | 'countries'> & {
  doctorSpecialty?: string[] | null;
  languages?: string[] | null;
  countries?: string[] | null;
};

export const NAMES_REQUIRED_MESSAGE = 'First and last name are required.';
export const TOO_MANY_SPECIALTIES_MESSAGE = `Choose at most ${MAX_DOCTOR_SPECIALTIES} specialties.`;
export const CLINICIAN_NEEDS_A_SPECIALTY_MESSAGE = 'Choose at least one specialty for a clinician.';
export const DOB_INVALID_MESSAGE = 'The date of birth must be a past date.';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Is `day` a real calendar day written `YYYY-MM-DD`? */
export function isCalendarDay(day: string): boolean {
  const m = DAY.exec(day);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * The day of a stored date of birth: the route answers an ISO timestamp at midnight UTC
 * (`1990-05-01T00:00:00.000Z`), so the day is its first ten characters, never the phone's
 * local reading of it (which is the day before west of Greenwich).
 */
export function dobDay(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  return isCalendarDay(day) ? day : null;
}

/** A picked date (the phone's local day) as `YYYY-MM-DD`. */
export function dayOfLocalDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `YYYY-MM-DD` as a local Date at midnight (what a date picker shows); null when not a day. */
export function localDateOfDay(day: string | null | undefined): Date | null {
  if (!day || !isCalendarDay(day)) return null;
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function textList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function levelsOrNull(value: unknown): LanguageLevels | null {
  const levels = parseLanguageLevels(value);
  return Object.keys(levels).length > 0 ? levels : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The form's fields from GET /api/user/{id}'s answer (PROFILE_COLUMNS of that route). */
export function adminUserFormFromAnswer(body: unknown): AdminUserForm & { id: string; email: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const gender = ADMIN_GENDER_CHOICES.find((g) => g === b.gender) ?? null;
  return {
    id: text(b.id),
    email: text(b.email),
    firstName: text(b.firstName),
    lastName: text(b.lastName),
    accountType: text(b.accountType),
    doctorSpecialty: textList(b.doctorSpecialty),
    languages: textList(b.languages),
    languageLevels: levelsOrNull(b.languageLevels),
    countries: textList(b.countries),
    gender,
    dob: dobDay(b.dob),
  };
}

/** Today as `YYYY-MM-DD` on the phone (a date of birth may not be later). */
function today(now: Date): string {
  return dayOfLocalDate(now);
}

export function adminUserEdit(
  original: AdminUserOriginal,
  edited: AdminUserForm,
  now: Date = new Date(),
): AdminUserEdit {
  const firstName = edited.firstName.trim();
  const lastName = edited.lastName.trim();
  if (!firstName || !lastName) {
    return { kind: 'invalid', message: NAMES_REQUIRED_MESSAGE };
  }
  const form: AdminUserForm = { ...edited, firstName, lastName };

  if (form.accountType !== undefined && !(STORED_ACCOUNT_TYPES as readonly string[]).includes(form.accountType)) {
    return { kind: 'invalid', message: 'Choose an account type.' };
  }
  if (form.doctorSpecialty !== undefined) {
    if (form.doctorSpecialty.length > MAX_DOCTOR_SPECIALTIES) {
      return { kind: 'invalid', message: TOO_MANY_SPECIALTIES_MESSAGE };
    }
    const typeAfter = form.accountType ?? original.accountType;
    if (removesLastSpecialty(typeAfter, original.doctorSpecialty ?? [], form.doctorSpecialty)) {
      return { kind: 'invalid', message: LAST_SPECIALTY_MESSAGE };
    }
    // Becoming a clinician: the server keeps a clinician with a specialty, so ask for one.
    const becomesClinician = isClinician(typeAfter) && !isClinician(original.accountType);
    if (becomesClinician && form.doctorSpecialty.length === 0) {
      return { kind: 'invalid', message: CLINICIAN_NEEDS_A_SPECIALTY_MESSAGE };
    }
  }
  if (form.dob) {
    if (!isCalendarDay(form.dob) || form.dob > today(now)) {
      return { kind: 'invalid', message: DOB_INVALID_MESSAGE };
    }
  }

  // Only the fields the form holds take part (undefined = not loaded, never sent).
  const loaded: Record<string, unknown> = {};
  const changed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(form)) {
    if (value === undefined) continue;
    changed[key] = value;
    loaded[key] = (original as unknown as Record<string, unknown>)[key];
  }
  const changes = profilePatchBody(loaded, changed) as AdminUserChanges;
  return Object.keys(changes).length > 0 ? { kind: 'changes', changes } : { kind: 'unchanged' };
}
