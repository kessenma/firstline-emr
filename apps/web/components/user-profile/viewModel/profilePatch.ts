// apps/web/components/user-profile/viewModel/profilePatch.ts
// What a profile form sends (own profile and admin → user profile), and when it may reload.
//
// Edge audit ST-19 / ST-21: the forms PATCHed every field from the copy loaded when the page
// opened (accountType included), so an account type switched meanwhile (on the phone, or by an
// admin in another tab) was switched back by an unrelated edit. And next-auth hands out a new
// session object whenever the tab regains focus, which re-ran the load and reset the form under
// the person's typing. Same rule as the phone's utils/profileSync.ts.

import { withoutGatedFields } from "@firstline/shared/user";

/** Profile fields the forms can change (body keys of PATCH /api/user/{id}). */
export const PROFILE_PATCH_FIELDS = [
  "firstName",
  "lastName",
  "dob",
  "gender",
  "countries",
  "languages",
  "languageLevels",
  "doctorSpecialty",
  "accountType",
] as const;

export type ProfilePatchField = (typeof PROFILE_PATCH_FIELDS)[number];
type ProfileLike = { [K in ProfilePatchField]?: unknown };

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const left = Array.isArray(a) ? a : [];
    const right = Array.isArray(b) ? b : [];
    return left.length === right.length && left.every((v, i) => v === right[i]);
  }
  // null, undefined, "" and {} all mean "not set"
  const norm = (v: unknown) =>
    v === null || v === undefined || v === "" || (typeof v === "object" && Object.keys(v as object).length === 0)
      ? null
      : v;
  const left = norm(a);
  const right = norm(b);
  if (left && right && typeof left === "object" && typeof right === "object") {
    // Language levels: the same keys with the same values, in any order.
    const l = left as Record<string, unknown>;
    const r = right as Record<string, unknown>;
    const keys = Object.keys(l);
    return keys.length === Object.keys(r).length && keys.every((k) => l[k] === r[k]);
  }
  return left === right;
}

/** Only the fields the person changed in the form, compared with the loaded profile. */
export function profilePatchBody(
  loaded: ProfileLike,
  edited: ProfileLike,
): Partial<Record<ProfilePatchField, unknown>> {
  const body: Partial<Record<ProfilePatchField, unknown>> = {};
  for (const field of PROFILE_PATCH_FIELDS) {
    if (!sameValue(loaded[field], edited[field])) body[field] = edited[field];
  }
  return body;
}

/**
 * What the own-profile form sends: the changed fields, without account type and specialties
 * unless the person is an admin (edge audit Phase 6: others request those, and the server
 * refuses the whole save when a non-admin's body changes one).
 */
export function profileSaveBody(
  loaded: ProfileLike,
  edited: ProfileLike,
  viewerIsAdmin: boolean,
): Partial<Record<ProfilePatchField, unknown>> {
  const body = profilePatchBody(loaded, edited);
  return viewerIsAdmin ? body : withoutGatedFields(body);
}

/**
 * The key the profile load depends on: the signed-in user's id, never the session object
 * (a new object on every tab focus). Null while not signed in.
 */
export function profileLoadKey(status: string, userId: string | null | undefined): string | null {
  return status === "authenticated" && userId ? userId : null;
}

/** A loaded profile may fill the form only while the person isn't editing it. */
export function mayResetForm(isEditing: boolean): boolean {
  return !isEditing;
}
