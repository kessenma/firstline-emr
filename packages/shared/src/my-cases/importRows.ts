// packages/shared/src/my-cases/importRows.ts
// Matching a spreadsheet row to a patient the server has (D17; contract: Import). By record
// number first (exact, trimmed); else by first name, last name (case and outer spaces ignored)
// and date of birth together. No match or two matches: the row is listed, nothing is made.
// Import never creates patients: intake creates patients, the import plans cases.

import type { ImportRow } from './api';

export interface ImportCandidate {
  id: string;
  mrn: string | null;
  firstName: string | null;
  lastName: string | null;
  /** YYYY-MM-DD, or a full time (only the date part is compared). */
  dob: string | null;
}

export type ImportMatchResult =
  | { ok: true; patientId: string; matchedBy: 'mrn' | 'name_dob' }
  | { ok: false; reason: 'no_match' | 'several_matches'; text: string };

const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
const dateOf = (v: string | null | undefined) => {
  const s = (v ?? '').trim();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : s;
};

export function matchImportRow(row: ImportRow, candidates: readonly ImportCandidate[]): ImportMatchResult {
  const mrn = (row.mrn ?? '').trim();
  if (mrn) {
    const hits = candidates.filter((c) => (c.mrn ?? '').trim() === mrn);
    if (hits.length === 1) return { ok: true, patientId: hits[0]!.id, matchedBy: 'mrn' };
    if (hits.length > 1) {
      return { ok: false, reason: 'several_matches', text: `Record number ${mrn} matches several patients.` };
    }
  }
  const first = norm(row.firstName);
  const last = norm(row.lastName);
  const dob = dateOf(row.dob);
  if (first && last && dob) {
    const hits = candidates.filter(
      (c) => norm(c.firstName) === first && norm(c.lastName) === last && dateOf(c.dob) === dob,
    );
    if (hits.length === 1) return { ok: true, patientId: hits[0]!.id, matchedBy: 'name_dob' };
    if (hits.length > 1) {
      return { ok: false, reason: 'several_matches', text: 'Name and date of birth match several patients.' };
    }
  }
  return {
    ok: false,
    reason: 'no_match',
    text: mrn
      ? `No patient has record number ${mrn}${first ? ', and name and date of birth match nobody' : ''}.`
      : 'No patient matches this name and date of birth.',
  };
}
