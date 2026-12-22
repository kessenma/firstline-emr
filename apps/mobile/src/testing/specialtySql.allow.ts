// apps/mobile/src/testing/specialtySql.allow.ts
// The places outside src/db/specialtySql.ts that name a specialty column, or take whole rows of
// `users`, `patients` or `patient_list`, on purpose (see
// src/db/__tests__/specialtySql.guard.test.ts, which fails for a place that is not listed here
// and for an entry that no longer exists).
//
// `text` is the finding's text, or a part of it that is enough to tell it apart in the file.
// `kind` is the scanner's (src/testing/specialtySqlScan.ts). The cutover (plan
// docs/features/specialties-and-demo-entry, phase C2) goes through this list: every entry
// marked CUTOVER changes that day; the others stay.

import type { SpecialtySqlKind } from './specialtySqlScan';

export interface AllowedSpecialtySql {
  file: string;
  kind: SpecialtySqlKind;
  text: string;
  why: string;
}

const SCHEMA = 'apps/mobile/src/db/powerSyncSchema.ts';
const UPLOAD = 'apps/mobile/src/utils/apiPayload.ts';
const HELPERS = 'apps/mobile/src/db/helpers.ts';
const UNUSED_BUILDER =
  'A query builder nothing calls (exported from db/index.ts since the first PowerSync work): no row of it is read, so no specialties are. Remove it or give it the module\'s select list before anything uses it.';

export const ALLOWED_SPECIALTY_SQL: readonly AllowedSpecialtySql[] = [
  // The local schema's own definitions.
  { file: SCHEMA, kind: 'name', text: 'users.doctor_specialty', why: 'CUTOVER. The column\'s definition in the local schema. Only the cutover changes the local schema.' },
  { file: SCHEMA, kind: 'name', text: 'patients.specialties', why: 'CUTOVER. The column\'s definition in the local schema.' },
  { file: SCHEMA, kind: 'name', text: 'patient_list.specialties', why: 'CUTOVER. The column\'s definition in the local schema.' },
  { file: SCHEMA, kind: 'name', text: 'rx_orders.doctor_specialty', why: 'Another table: the specialty printed on a prescription, a record of what was printed. Not one of the three columns: the cutover renames it with the other prescriber columns and moves nothing to the tables.' },
  { file: SCHEMA, kind: 'name', text: 'patient_drafts.specialties', why: 'Another table, local only: a draft is unchecked input. The cutover keeps it.' },
  // The upload path sends a row as it is.
  { file: UPLOAD, kind: 'name', text: 'patients: specialties', why: 'CUTOVER. The upload path sends a `patients` row as it is; this list says which of its text columns hold JSON (the specialties go out as an array).' },
  { file: UPLOAD, kind: 'name', text: 'patient_list: specialties', why: 'CUTOVER. The same for a `patient_list` row (a dashboard edit of a chart this phone does not hold).' },
  // Whole rows whose specialties nobody reads.
  { file: 'apps/mobile/src/screens/admin/PowerSyncTestScreen.tsx', kind: 'star', text: 'SELECT * FROM users WHERE authorized = 0 ORDER BY created_at DESC LIMIT 5', why: 'The admin\'s sync test screen lists five pending sign-ups by name, e-mail and account type. It reads no specialties.' },
  { file: HELPERS, kind: 'star', text: 'SELECT * FROM patients WHERE id = ?', why: UNUSED_BUILDER },
  { file: HELPERS, kind: 'star', text: 'SELECT * FROM patients WHERE status = ?', why: UNUSED_BUILDER },
  { file: HELPERS, kind: 'star', text: 'SELECT * FROM patients WHERE first_name LIKE ?', why: UNUSED_BUILDER },
];
