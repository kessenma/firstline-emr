// apps/web/lib/licenseUploadAccess.ts
// Who may add a medical licence file to an account (POST /api/upload-license).
//
// - A signed-in person, for their own account.
// - An admin, for any account.
// - The sign-up step, which has no session yet: both sign-up forms (web and
//   phone) create the account and then send one file per specialty with the
//   new account's id. That is accepted only for a doctor's account that was
//   made in the last SIGNUP_UPLOAD_WINDOW_MINUTES through the sign-up form,
//   has not signed in yet and was not denied, and only for one of the
//   account's own specialties that has no licence yet.
//
// No database import here, so the rule can be tested on its own.

/** How long after sign-up the sign-up step may still send licence files. */
import { isClinician } from "@firstline/shared/user";

export const SIGNUP_UPLOAD_WINDOW_MINUTES = 30;

/** Licence files the sign-up step may store per account (forms offer fewer). */
export const SIGNUP_UPLOAD_MAX_LICENSES = 5;

/** The signed-in caller, when there is one. */
export interface LicenseUploadCaller {
  userId: string;
  isAdmin?: boolean;
}

/** The account the file is for, as stored. */
export interface LicenseUploadAccount {
  id: string;
  accountType: string;
  authorized: boolean | null;
  isAdminCreated: boolean | null;
  createdAt: Date;
  lastLogin: Date | null;
  doctorSpecialty: string[] | null;
  medicalLicenses: { specialty: string }[] | null;
}

/** On whose behalf an upload is accepted, or null when it is not. */
export type LicenseUploadGrant = "self" | "admin" | "signup" | null;

export function licenseUploadGrant(
  caller: LicenseUploadCaller | null,
  account: LicenseUploadAccount | null,
  specialty: string,
  now: Date = new Date(),
): LicenseUploadGrant {
  if (!account) return null;
  if (caller && caller.userId === account.id) return "self";
  if (caller?.isAdmin) return "admin";
  return isSignupStepUpload(account, specialty, now) ? "signup" : null;
}

function isSignupStepUpload(
  account: LicenseUploadAccount,
  specialty: string,
  now: Date,
): boolean {
  if (!isClinician(account.accountType)) return false;
  if (account.isAdminCreated) return false;
  if (account.authorized === false) return false;
  if (account.lastLogin) return false;

  const age = now.getTime() - account.createdAt.getTime();
  if (age < 0 || age > SIGNUP_UPLOAD_WINDOW_MINUTES * 60 * 1000) return false;

  const stored = account.medicalLicenses ?? [];
  if (stored.length >= SIGNUP_UPLOAD_MAX_LICENSES) return false;
  if (stored.some((license) => license.specialty === specialty)) return false;
  return (account.doctorSpecialty ?? []).includes(specialty);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Account ids are UUIDs; anything else is never looked up. */
export function isAccountId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}
