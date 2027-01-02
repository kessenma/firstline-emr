// apps/mobile/src/testing/specialtySql.allow.ts
// The places outside src/db/specialtySql.ts that name a specialty column, or take whole rows of
// `users`, `patients` or `patient_list`, on purpose (see
// src/db/__tests__/specialtySql.guard.test.ts, which fails for a place that is not listed here
// and for an entry that no longer exists).
//
// `text` is the finding's text, or a part of it that is enough to tell it apart in the file.
// `kind` is the scanner's (src/testing/specialtySqlScan.ts). The cutover (plan
// docs/features/specialties-and-demo-entry, phase C2) took the entries for the three columns
// out: the local schema no longer has them.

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
  { file: SCHEMA, kind: 'name', text: 'patient_drafts.specialties', why: 'Another table, local only: a draft is unchecked input. The cutover kept it.' },
  // The upload path: a pick made on this phone goes out under the request's field name.
  { file: UPLOAD, kind: 'name', text: 'camelKey: specialties', why: 'The request field a pick of specialties made on this phone is sent as (POST and PATCH /api/patient have always taken `specialties`, a list of names). Not a column.' },
  // The tests' own copy of the four tables (no app code imports it).
  { file: 'apps/mobile/src/testing/specialtyTables.ts', kind: 'column', text: 'SELECT id FROM specialties WHERE name = ?', why: 'A helper for tests that run the local SQL in SQLite: it fills the catalogue table of a test database. Names the table `specialties`, not a column.' },
  { file: 'apps/mobile/src/testing/specialtyTables.ts', kind: 'column', text: 'SELECT count(*) AS n FROM specialties', why: 'The same helper, the same table.' },
  { file: 'apps/mobile/src/testing/specialtyTables.ts', kind: 'column', text: 'INSERT INTO specialties (id, key, name, on_patients, sort) VALUES (?, ?, ?, 1, ?)', why: 'The same helper, the same table.' },
  // Whole rows whose specialties nobody reads.
  { file: 'apps/mobile/src/screens/admin/PowerSyncTestScreen.tsx', kind: 'star', text: 'SELECT * FROM users WHERE authorized = 0 ORDER BY created_at DESC LIMIT 5', why: 'The admin\'s sync test screen lists five pending sign-ups by name, e-mail and account type. It reads no specialties.' },
  { file: HELPERS, kind: 'star', text: 'SELECT * FROM patients WHERE id = ?', why: UNUSED_BUILDER },
  { file: HELPERS, kind: 'star', text: 'SELECT * FROM patients WHERE status = ?', why: UNUSED_BUILDER },
  { file: HELPERS, kind: 'star', text: 'SELECT * FROM patients WHERE first_name LIKE ?', why: UNUSED_BUILDER },
];
