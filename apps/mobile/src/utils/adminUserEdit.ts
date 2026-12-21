// apps/mobile/src/utils/adminUserEdit.ts
//
// Admin → Existing Users → Edit: what to send. PATCH /api/user/{id} changes names (and
// account type / specialties, which this form only shows); it never changes an email, so the
// form shows the email read-only. Only fields that changed are sent, so a colleague's change
// to another field isn't overwritten. Pure; tested in __tests__/adminUserEdit.test.ts.

export interface AdminUserChanges {
  firstName?: string;
  lastName?: string;
}

export interface AdminUserNames {
  firstName: string;
  lastName: string;
}

export type AdminUserEdit =
  | { kind: 'invalid'; message: string }
  | { kind: 'unchanged' }
  | { kind: 'changes'; changes: AdminUserChanges };

export function adminUserEdit(original: AdminUserNames, edited: AdminUserNames): AdminUserEdit {
  const firstName = edited.firstName.trim();
  const lastName = edited.lastName.trim();
  if (!firstName || !lastName) {
    return { kind: 'invalid', message: 'First and last name are required.' };
  }
  const changes: AdminUserChanges = {};
  if (firstName !== original.firstName) changes.firstName = firstName;
  if (lastName !== original.lastName) changes.lastName = lastName;
  return Object.keys(changes).length > 0 ? { kind: 'changes', changes } : { kind: 'unchanged' };
}
