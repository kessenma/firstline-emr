// apps/mobile/src/utils/profileSync.ts
// Keeps the Profile screen's copy of the signed-in user in step with the rest of the app.
//
// The Profile screen loads GET /api/user/{id} into its own state. Other places change the same
// account (Settings -> Switch Account Type, the web, an admin), so the screen must notice and
// never send back a value it only holds because it is stale.

/**
 * Profile fields the phone's edit form can change and the server stores (the body of
 * PATCH /api/user/{id}). Users have no city column: the route ignores one.
 */
export const EDITABLE_PROFILE_FIELDS = [
  'firstName',
  'lastName',
  'dob',
  'gender',
  'countries',
  'languages',
  'languageLevels',
  'doctorSpecialty',
  'accountType',
] as const;

export type EditableProfileField = (typeof EDITABLE_PROFILE_FIELDS)[number];

// An object type (not Record<string, unknown>) so interfaces without an index signature fit.
type ProfileLike = { [K in EditableProfileField]?: unknown };

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const left = Array.isArray(a) ? a : [];
    const right = Array.isArray(b) ? b : [];
    return left.length === right.length && left.every((v, i) => v === right[i]);
  }
  // null, undefined, '' and {} all mean "not set".
  const norm = (v: unknown) =>
    v === null || v === undefined || v === '' || (typeof v === 'object' && Object.keys(v as object).length === 0)
      ? null
      : v;
  const left = norm(a);
  const right = norm(b);
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    // Language levels: the same keys with the same values, in any order.
    const l = left as Record<string, unknown>;
    const r = right as Record<string, unknown>;
    const keys = Object.keys(l);
    return keys.length === Object.keys(r).length && keys.every((k) => l[k] === r[k]);
  }
  return left === right;
}

/**
 * The PATCH body for a profile edit: only the fields the person changed in the form.
 *
 * Sending the whole form wrote back every value the screen had loaded, so an account type
 * switched elsewhere after the screen loaded was switched back by an unrelated edit
 * (a new city, a language).
 */
export function profilePatchBody(
  loaded: ProfileLike,
  edited: ProfileLike,
): Partial<Record<EditableProfileField, unknown>> {
  const body: Partial<Record<EditableProfileField, unknown>> = {};
  for (const field of EDITABLE_PROFILE_FIELDS) {
    if (!sameValue(loaded[field], edited[field])) {
      body[field] = edited[field];
    }
  }
  return body;
}

/**
 * What the screen should do when the signed-in user (AuthContext) and its loaded profile
 * disagree about the account type:
 * - 'none': they agree, or nothing is loaded yet;
 * - 'refetch': not editing, so load the profile again (the server has the new value);
 * - 'merge': editing, so take the new account type into the loaded copy and the form,
 *   unless the person already picked a type in the form themselves ('keep').
 */
export function accountTypeChangeAction(params: {
  authAccountType: string | null | undefined;
  loaded: ProfileLike | null;
  edited: ProfileLike | null;
  isEditing: boolean;
}): 'none' | 'refetch' | 'merge' | 'keep' {
  const { authAccountType, loaded, edited, isEditing } = params;
  if (!authAccountType || !loaded) return 'none';
  if (loaded.accountType === authAccountType) return 'none';
  if (!isEditing) return 'refetch';
  if (edited && edited.accountType !== loaded.accountType) return 'keep';
  return 'merge';
}

/**
 * The signed-in user with the saved profile's fields laid over it, for AuthContext.updateUser,
 * so Home, Settings and the role colours change with the Profile screen.
 */
export function userAfterProfileSave<U extends object>(user: U, saved: ProfileLike): U {
  const next: Record<string, unknown> = { ...(user as Record<string, unknown>) };
  for (const field of EDITABLE_PROFILE_FIELDS) {
    if (saved[field] !== undefined) next[field] = saved[field];
  }
  return next as U;
}
