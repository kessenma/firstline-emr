// apps/mobile/src/utils/admin/existingUsersCsv.ts
//
// Admin → Existing Users → Export CSV: the people the screen lists (search and filter applied),
// from the phone's own rows, so it works offline. The columns follow the web's export
// (apps/web/lib/admin/existingUsersCsv.ts); the account type is the word people read
// (Clinician, Triage) and the specialty column says "Specialties". The file leaves the app
// through the same steps as the Medical Orders CSV (saveCsvFile in ./medOrders.ts).
// Pure; tested in __tests__/existingUsersCsv.test.ts.

import { csvText } from '@firstline/shared/my-cases';
import { accountTypeWord } from '@firstline/shared/patient';
import type { ExistingUserSummary } from '../../types/admin';

export const EXISTING_USERS_CSV_HEADER = [
  'Name',
  'Email',
  'User Type',
  'Approval Date',
  'Specialties',
  'Country',
] as const;

const pad = (n: number) => String(n).padStart(2, '0');

/** The phone's own day of a moment, as the list shows it ("Approved Nov 29" is 2026-11-29). */
function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function day(value: string | Date | undefined | null): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : localDay(d);
}

export function existingUsersCsv(users: readonly ExistingUserSummary[]): string {
  const lines: (string | null)[][] = [[...EXISTING_USERS_CSV_HEADER]];
  for (const u of users) {
    lines.push([
      [u.firstName, u.lastName].filter(Boolean).join(' '),
      u.email ?? '',
      u.accountType ? accountTypeWord(u.accountType) : '',
      day(u.approvalDate),
      (u.doctorSpecialty ?? []).join(', '),
      (u.countries ?? []).join(', '),
    ]);
  }
  return csvText(lines);
}

/** The file name of an export made at `now`: `existing-users-2026-12-29.csv`. */
export function existingUsersCsvFileName(now: Date): string {
  return `existing-users-${localDay(now)}.csv`;
}
