// Every query that moved behind src/db/specialtySql.ts (plan
// docs/features/specialties-and-demo-entry, phase G6) gives the rows the SQL it replaced gave.
//
// How it is shown: a local database is built here in SQLite (Node's own, `node:sqlite`) with
// the three tables as the phone holds them and specialties of every awkward shape: `&`, an
// apostrophe, a double quote, a backslash, `%`, `_`, letters outside ASCII, two names, an
// empty list, an empty text, NULL and a text that is not JSON. Then, for each moved query:
//   - the SQL as it stood before the move is written out below, word for word;
//   - the SQL the app builds now is taken from the app (a hook rendered with the query
//     function recorded, or the file's source with the module's calls filled in);
//   - both run on that database and the rows are compared, as is the text.
// The last part pins how the specialty filter matches today, name by name, because the
// cutover replaces LIKE on JSON text with a join and must say what changes.
import fs from 'fs';
import path from 'path';
import { renderHook } from '@testing-library/react-native';

const mockQuery = jest.fn();
jest.mock('../../hooks/powersync', () => ({
  usePowerSyncQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock('@/db', () => ({
  TABLES: {
    USERS: 'users',
    PATIENTS: 'patients',
    PATIENT_LIST: 'patient_list',
    TELEGRAM_THREADS: 'telegram_threads',
    TELEGRAM_MESSAGES: 'telegram_messages',
  },
}));

import {
  PATIENT_LIST_COLUMNS,
  patientListRowsSql,
  patientListSelectSql,
} from '@firstline/shared/patient-dashboard';
import { CLINICIAN, CLINICIAN_WORDS } from '@firstline/shared/user';
import * as specialtySql from '../specialtySql';
import * as accountTypeSql from '../accountTypeSql';
import { sqlTextsIn } from '../../testing/specialtySqlScan';
import { usePatient, usePatients, usePatientsWithMessages } from '../../hooks/usePatients';
import { useMessagePatientSearch } from '../../hooks/useMessagePatientSearch';

// ── The local database ─────────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}

function openDatabase(): Db {
  let sqlite: { DatabaseSync: new (file: string) => Db };
  try {
    sqlite = require('node:sqlite');
  } catch {
    throw new Error('These tests run the phone\'s SQL in SQLite and need Node 22.13 or newer (node:sqlite).');
  }
  return new sqlite.DatabaseSync(':memory:');
}

const json = (names: string[]) => JSON.stringify(names);

/** The word a clinician is stored under today: the fixture's staff are today's accounts. */
const D = CLINICIAN;

// Names with every character the filter treats specially.
const FOOT = 'Foot & Ankle';
const HAND = 'Hand & Upper Extremity';
const APOSTROPHE = "O'Brien's Clinic";
const PERCENT = '100% Ortho';
const PERCENT_VICTIM = '100 beds, Ortho';
const UNDERSCORE = 'A_B';
const UNDERSCORE_VICTIM = 'A-B';
const QUOTE = 'Quote "x" unit';
const BACKSLASH = 'Back\\slash';
const ACCENT = 'épaule';
const ACCENT_CAPITALS = 'ÉPAULE';

/** Charts this phone holds (`patients`): id, the specialties text, and a few list fields. */
const HELD: Array<[id: string, specialties: string | null, status: string, priority: string]> = [
  ['h01', json([FOOT]), 'Pre-Op / Not Cleared', 'Urgent'],
  ['h02', json([FOOT, HAND]), 'Pre-Op / Cleared', 'High'],
  ['h03', '[]', 'Pre-Op / Not Cleared', 'Low'],
  ['h04', null, 'Pre-Op / Not Cleared', 'Medium'],
  ['h05', '', 'Pre-Op / Not Cleared', 'Not Selected'],
  ['h06', json([APOSTROPHE]), 'Pre-Op / Cleared', 'Urgent'],
  ['h07', json([PERCENT]), 'Pre-Op / Cleared', 'High'],
  ['h08', json([PERCENT_VICTIM]), 'Pre-Op / Cleared', 'Low'],
  ['h09', json([UNDERSCORE]), 'Post-Op / Discharged', 'Low'],
  ['h10', json([UNDERSCORE_VICTIM]), 'Post-Op / Discharged', 'Low'],
  ['h11', json([QUOTE]), 'Pre-Op / Cleared', 'Medium'],
  ['h12', json([BACKSLASH]), 'Pre-Op / Cleared', 'Medium'],
  ['h13', json([ACCENT]), 'Pre-Op / Cleared', 'Medium'],
  ['h14', json([ACCENT_CAPITALS]), 'Pre-Op / Cleared', 'Medium'],
  ['h15', 'Spine', 'Pre-Op / Cleared', 'Medium'], // not JSON: a bare name
  ['h16', json(['Hand']), 'Pre-Op / Cleared', 'Medium'],
  ['h17', json(['foot & ankle']), 'Pre-Op / Cleared', 'Medium'],
];

/**
 * The slim list (`patient_list`): a row for EVERY patient. For a held chart the list row is
 * given other specialties than the chart row, to show the chart row is the one read.
 */
const LIST_ONLY: Array<[id: string, specialties: string | null, status: string, priority: string]> = [
  ['s01', json([FOOT]), 'Pre-Op / Not Cleared', 'High'],
  ['s02', json([HAND, FOOT]), 'Pre-Op / Cleared', 'Urgent'],
  ['s03', null, 'Pre-Op / Cleared', 'Low'],
  ['s04', '[]', 'Pre-Op / Cleared', 'Low'],
  ['s05', json([APOSTROPHE]), 'Pre-Op / Cleared', 'Low'],
  ['s06', json([PERCENT]), 'Pre-Op / Cleared', 'Low'],
  ['s07', json([QUOTE]), 'Pre-Op / Cleared', 'Low'],
  ['s08', json(['Spine']), 'Post-Op / Discharged', 'Medium'],
];

/** Staff: id, account type, authorized (1, 0 or NULL), denial date, the specialties text. */
const STAFF: Array<[id: string, type: string, authorized: number | null, denied: string | null, specialties: string | null]> = [
  ['me', D, 1, null, json([FOOT])],
  ['u01', D, 1, null, json([FOOT])],
  ['u02', D, 1, null, json([FOOT, HAND])],
  ['u03', D, 1, null, '[]'],
  ['u04', D, 1, null, null],
  ['u05', D, 1, null, ''],
  ['u06', 'Triage', 1, null, json([HAND])],
  ['u07', D, 0, null, json(['Spine'])],
  ['u08', D, null, null, json([APOSTROPHE])],
  ['u09', D, 0, '2026-12-01 10:00:00.000Z', json([APOSTROPHE, PERCENT])],
  ['u10', D, 1, null, 'Spine'], // not JSON: a bare name
  ['u11', D, 1, null, json([QUOTE, BACKSLASH, ACCENT])],
  ['u12', 'Triage', 0, '2026-12-02 10:00:00.000Z', null],
];

function buildDatabase(): Db {
  const db = openDatabase();
  const listColumns = Object.values(PATIENT_LIST_COLUMNS);
  db.exec(
    `CREATE TABLE patients (${listColumns.join(', ')}, telegram_chat_id, email, dob, diagnosis);
     CREATE TABLE patient_list (${listColumns.join(', ')}, has_telegram);
     CREATE TABLE users (id, email, first_name, last_name, account_type, doctor_specialty, missions, image,
                         languages, language_levels, countries, authorized, approval_date, denial_date, created_at);
     CREATE TABLE telegram_threads (id, patient_id, chat_id, unread_count);
     CREATE TABLE telegram_messages (id, thread_id, text);`,
  );
  const cities = ['Amman', 'Irbid', '', null, 'Zarqa'];
  const patientRow = (
    [id, specialties, status, priority]: [string, string | null, string, string],
    n: number,
  ): Row => ({
    id,
    first_name: `First${id}`,
    last_name: n % 3 === 0 ? `Barakat${id}` : `Family${id}`,
    status,
    priority,
    hospital: n % 2 === 0 ? 'North' : 'South',
    specialties,
    mission_id: n % 4 === 0 ? 'm1' : n % 4 === 1 ? 'm2' : null,
    care_team: n % 2 === 0 ? '[]' : null,
    dashboard_notes: null,
    chief_complaint: 'made up',
    triaged_by: null,
    has_specialty_without_doctors: n % 5 === 0 ? 1 : 0,
    coordinator_id: null,
    city: cities[n % cities.length],
    country: n % 2 === 0 ? 'Jordan' : 'Lebanon',
    language: 'Arabic',
    gender_preference: null,
    created_at: `2026-12-${String(1 + (n % 20)).padStart(2, '0')} 08:00:00.000Z`,
    updated_at: `2026-12-21 08:00:00.000Z`,
  });
  const insert = (table: string, row: Row) => {
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(
      ...keys.map((k) => row[k] as never),
    );
  };
  HELD.forEach((held, n) => {
    insert('patients', {
      ...patientRow(held, n),
      telegram_chat_id: n % 3 === 0 ? `chat-${held[0]}` : n % 3 === 1 ? '' : null,
      email: `${held[0]}@example.org`,
      dob: '1990-01-01',
      diagnosis: 'made up',
    });
    // The list row of the same patient, with specialties the chart row does not have.
    insert('patient_list', {
      ...patientRow([held[0], json(['Only on the list row']), held[2], held[3]], n),
      has_telegram: n % 3 === 0 ? 1 : 0,
    });
  });
  LIST_ONLY.forEach((slim, n) => {
    insert('patient_list', { ...patientRow(slim, n + HELD.length), has_telegram: n % 2 });
  });
  STAFF.forEach(([id, type, authorized, denied, specialties], n) => {
    insert('users', {
      id,
      email: `${id}@example.org`,
      first_name: `First${id}`,
      last_name: n % 2 === 0 ? `aziz${id}` : `Aziz${id}`,
      account_type: type,
      doctor_specialty: specialties,
      missions: n % 2 === 0 ? '["m1"]' : null,
      image: null,
      countries: '["Jordan"]',
      authorized,
      approval_date: authorized === 1 && n % 3 !== 0 ? `2026-11-${String(10 + n).padStart(2, '0')} 09:00:00.000Z` : null,
      denial_date: denied,
      created_at: `2026-10-${String(10 + n).padStart(2, '0')} 09:00:00.000Z`,
    });
  });
  insert('telegram_threads', { id: 't1', patient_id: 'h01', chat_id: 'chat-h01', unread_count: 2 });
  insert('telegram_threads', { id: 't2', patient_id: 's02', chat_id: '', unread_count: 0 });
  insert('telegram_messages', { id: 'tm1', thread_id: 't1', text: 'hello knee' });
  return db;
}

const db = buildDatabase();
const run = (sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[]));
const oneLine = (sql: string) => sql.replace(/\s+/g, ' ').trim();
const ids = (rows: Row[]) => rows.map((r) => String(r.id)).sort();

// ── The SQL as it stood before the move, word for word ─────────────────────────────────────

const OLD_PRIORITY_ORDER = (p: string) => `
        CASE ${p}priority
          WHEN 'Urgent' THEN 1
          WHEN 'High' THEN 2
          WHEN 'Medium' THEN 3
          WHEN 'Low' THEN 4
          ELSE 5
        END,
        ${p}created_at DESC`;

interface ListFilters {
  status?: string;
  priority?: string;
  specialty?: string;
  hospital?: string;
  missionIds?: string[];
  search?: string;
}

/** hooks/usePatients.ts, usePatients: the list of whole chart rows. */
function oldUsePatients(filters: ListFilters, limit: number, offset: number) {
  const conditions: string[] = [];
  const queryParams: unknown[] = [];
  if (filters.status) {
    conditions.push('status = ?');
    queryParams.push(filters.status);
  }
  if (filters.priority) {
    conditions.push('priority = ?');
    queryParams.push(filters.priority);
  }
  if (filters.specialty) {
    conditions.push('specialties LIKE ?');
    queryParams.push(`%"${filters.specialty}"%`);
  }
  if (filters.hospital) {
    conditions.push('hospital = ?');
    queryParams.push(filters.hospital);
  }
  if (filters.missionIds && filters.missionIds.length > 0) {
    const placeholders = filters.missionIds.map(() => '?').join(', ');
    conditions.push(`mission_id IN (${placeholders})`);
    queryParams.push(...filters.missionIds);
  }
  if (filters.search && filters.search.trim()) {
    const searchTerm = `%${filters.search.trim()}%`;
    conditions.push('(first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR telegram_chat_id LIKE ?)');
    queryParams.push(searchTerm, searchTerm, searchTerm, searchTerm);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
      SELECT * FROM patients
      ${whereClause}
      ORDER BY${OLD_PRIORITY_ORDER('')}
      LIMIT ${limit}
      OFFSET ${offset}
    `;
  return { sql, params: queryParams };
}

/** hooks/usePatients.ts, usePatients: its count. */
function oldUsePatientsCount(filters: ListFilters) {
  const conditions: string[] = [];
  const queryParams: unknown[] = [];
  if (filters.status) {
    conditions.push('status = ?');
    queryParams.push(filters.status);
  }
  if (filters.priority) {
    conditions.push('priority = ?');
    queryParams.push(filters.priority);
  }
  if (filters.specialty) {
    conditions.push('specialties LIKE ?');
    queryParams.push(`%"${filters.specialty}"%`);
  }
  if (filters.search && filters.search.trim()) {
    const searchTerm = `%${filters.search.trim()}%`;
    conditions.push('(first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR telegram_chat_id LIKE ?)');
    queryParams.push(searchTerm, searchTerm, searchTerm, searchTerm);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { sql: `SELECT COUNT(*) as count FROM patients ${whereClause}`, params: queryParams };
}

/** hooks/usePatients.ts, usePatientsWithMessages: the dashboard's list. */
function oldUsePatientsWithMessages(filters: ListFilters, limit: number, offset: number) {
  const conditions: string[] = [];
  const queryParams: unknown[] = [];
  if (filters.status) {
    conditions.push('p.status = ?');
    queryParams.push(filters.status);
  }
  if (filters.priority) {
    conditions.push('p.priority = ?');
    queryParams.push(filters.priority);
  }
  if (filters.specialty) {
    conditions.push('p.specialties LIKE ?');
    queryParams.push(`%"${filters.specialty}"%`);
  }
  if (filters.hospital) {
    conditions.push('p.hospital = ?');
    queryParams.push(filters.hospital);
  }
  if (filters.missionIds && filters.missionIds.length > 0) {
    const placeholders = filters.missionIds.map(() => '?').join(', ');
    conditions.push(`p.mission_id IN (${placeholders})`);
    queryParams.push(...filters.missionIds);
  }
  if (filters.search && filters.search.trim()) {
    const searchTerm = `%${filters.search.trim()}%`;
    conditions.push('(p.first_name LIKE ? OR p.last_name LIKE ?)');
    queryParams.push(searchTerm, searchTerm);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
      SELECT
        ${patientListSelectSql('p')},
        CASE WHEN tt.chat_id IS NULL OR tt.chat_id = '' THEN 0 ELSE 1 END AS has_thread,
        COALESCE(tt.unread_count, 0) as unread_messages
      FROM ${patientListRowsSql()} p
      LEFT JOIN telegram_threads tt ON p.id = tt.patient_id
      ${whereClause}
      ORDER BY${OLD_PRIORITY_ORDER('p.')}
      LIMIT ${limit}
      OFFSET ${offset}
    `;
  return { sql, params: queryParams };
}

interface SearchFilters {
  source?: 'telegram' | 'manual';
  specialty?: string;
  status?: string;
  priority?: string;
  city?: string;
  country?: string;
  telegramMessage?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** hooks/useMessagePatientSearch.ts: the patient search in Messages, and its count. */
function oldMessageSearch(term: string, filters: SearchFilters, searchLimit: number) {
  const conditions: string[] = [];
  const queryParams: unknown[] = [];
  if (term && term.trim().length >= 2) {
    const like = `%${term.trim()}%`;
    conditions.push('(p.first_name LIKE ? OR p.last_name LIKE ?)');
    queryParams.push(like, like);
  }
  if (filters.source === 'telegram') {
    conditions.push('p.has_telegram = 1');
  } else if (filters.source === 'manual') {
    conditions.push('p.has_telegram = 0');
  }
  if (filters.specialty) {
    conditions.push('p.specialties LIKE ?');
    // The backslashes stood there (they change nothing in a template).
    // eslint-disable-next-line no-useless-escape
    queryParams.push(`%\"${filters.specialty}\"%`);
  }
  if (filters.status) {
    conditions.push('p.status = ?');
    queryParams.push(filters.status);
  }
  if (filters.priority) {
    conditions.push('p.priority = ?');
    queryParams.push(filters.priority);
  }
  if (filters.city && filters.city.trim()) {
    conditions.push('p.city LIKE ?');
    queryParams.push(`%${filters.city.trim()}%`);
  }
  if (filters.country && filters.country.trim()) {
    conditions.push('p.country LIKE ?');
    queryParams.push(`%${filters.country.trim()}%`);
  }
  if (filters.telegramMessage && filters.telegramMessage.trim().length >= 2) {
    conditions.push(`EXISTS (
        SELECT 1 FROM telegram_threads tt
        INNER JOIN telegram_messages tm ON tm.thread_id = tt.id
        WHERE tt.patient_id = p.id
          AND tm.text LIKE ?
      )`);
    queryParams.push(`%${filters.telegramMessage.trim()}%`);
  }
  if (filters.dateFrom) {
    conditions.push('p.created_at >= ?');
    queryParams.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conditions.push('p.created_at <= ?');
    queryParams.push(filters.dateTo);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return {
    sql: `
        SELECT ${patientListSelectSql('p')}
        FROM ${patientListRowsSql()} p
        ${whereClause}
        ORDER BY p.created_at DESC
        LIMIT ${searchLimit}
      `,
    countSql: `
        SELECT COUNT(*) as count
        FROM ${patientListRowsSql()} p
        ${whereClause}
      `,
    params: queryParams,
  };
}

/**
 * The queries whose text does not depend on what the person chose: the file, the SQL as it
 * stood there, and parameters to run it with.
 */
const OLD_FIXED: Array<{
  file: string;
  what: string;
  was: string;
  /**
   * The text the file builds today, where a later phase changed it on purpose. The rows are
   * still compared with `was` on this fixture, whose staff hold today's stored words.
   */
  now?: string;
  params: unknown[][];
}> = [
  {
    file: 'viewModels/admin/useDeniedUsersViewModel.ts',
    what: "the admin's denied accounts",
    was: 'SELECT * FROM users WHERE authorized = 0 AND denial_date IS NOT NULL ORDER BY denial_date DESC LIMIT ?',
    params: [[50], [1]],
  },
  {
    file: 'viewModels/admin/useNewSignupsViewModel.ts',
    what: "the admin's new sign-ups",
    // Accounts still waiting only (admin API fixes P4): denied accounts (authorized = 0) left
    // New Signups on purpose, so the text it held is not compared any more.
    was: 'SELECT * FROM users WHERE authorized IS NULL ORDER BY created_at DESC LIMIT ?',
    params: [[50], [2]],
  },
  {
    file: 'viewModels/admin/useExistingUsersViewModel.ts',
    what: "the admin's staff list",
    was: 'SELECT * FROM users WHERE authorized = 1 ORDER BY approval_date DESC NULLS LAST',
    params: [[]],
  },
  {
    file: 'viewModels/admin/useStatisticsViewModel.ts',
    what: "statistics: people's specialties",
    was: "SELECT doctor_specialty FROM users WHERE authorized = 1 AND doctor_specialty IS NOT NULL AND doctor_specialty != '' AND doctor_specialty != '[]'",
    params: [[]],
  },
  {
    file: 'viewModels/admin/useStatisticsViewModel.ts',
    what: "statistics: patients' specialties",
    was: "SELECT specialties FROM patients WHERE specialties IS NOT NULL AND specialties != '' AND specialties != '[]'",
    params: [[]],
  },
  {
    file: 'components/calls/useStaffDirectory.ts',
    what: 'the staff directory',
    was: `SELECT id, first_name, last_name, email, account_type,
            doctor_specialty, image
       FROM users
      WHERE authorized = 1 AND id != ?
      ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE`,
    // The languages a person speaks, with levels, joined the list (board voice-tinyasr Q12).
    now: `SELECT id, first_name, last_name, email, account_type, doctor_specialty, image, languages, language_levels FROM users WHERE authorized = 1 AND id != ? ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE`,
    params: [['me'], ['nobody']],
  },
  {
    file: 'components/patient-chart/RecipientPicker.tsx',
    what: 'who a patient can be sent to',
    // `missions` left the column list in PRG9 (the memberships come from team_members now);
    // the rest is the query as it stood before the move.
    was: `SELECT id, email, first_name, last_name, account_type, doctor_specialty, image
       FROM users
      WHERE authorized = 1 AND id != ?
      ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE`,
    params: [['me'], ['u02']],
  },
  {
    file: 'hooks/useAvailableSpecialties.ts',
    what: 'the specialties approved clinicians hold',
    was: `SELECT doctor_specialty FROM users WHERE account_type = '${D}' AND authorized = 1`,
    // Phase G7: the condition comes from db/accountTypeSql.ts and accepts the word a clinician
    // is stored under after the cutover too (accountTypeSql.rows.test.ts holds that side).
    now: `SELECT doctor_specialty FROM users WHERE account_type IN (${CLINICIAN_WORDS.map((w) => `'${w}'`).join(', ')}) AND authorized = 1`,
    params: [[]],
  },
  {
    file: 'hooks/usePatients.ts',
    what: 'one chart',
    was: 'SELECT * FROM patients WHERE id = ? LIMIT 1',
    params: [['h02'], ['h04'], ['s01'], ['nobody']],
  },
  {
    file: 'components/messages/PatientDetailBottomSheet.tsx',
    what: "the patient card's sheet: the chart row",
    was: 'SELECT * FROM patients WHERE id = ? LIMIT 1',
    params: [['h11'], ['s02']],
  },
  {
    file: 'components/messages/PatientDetailBottomSheet.tsx',
    what: "the patient card's sheet: the row the chart rule reads",
    was: `SELECT first_name, last_name, specialties, care_team FROM ${patientListRowsSql()} p WHERE p.id = ? LIMIT 1`,
    params: [['h02'], ['h03'], ['h11'], ['s02'], ['s03'], ['nobody']],
  },
  {
    file: 'components/messages/PatientCardMessage.tsx',
    what: 'a patient card in staff chat: the row the chart rule reads',
    was: `SELECT specialties, care_team FROM ${patientListRowsSql()} p WHERE p.id = ? LIMIT 1`,
    params: [['h02'], ['h04'], ['h12'], ['s07'], ['nobody']],
  },
  {
    file: 'components/patient-chart/ChartLookBanner.tsx',
    what: 'the 24-hour look banner: the row the chart rule reads',
    was: `SELECT specialties, care_team FROM ${patientListRowsSql()} p WHERE p.id = ? LIMIT 1`,
    params: [['h06'], ['h15'], ['s05']],
  },
  {
    file: 'components/messages/PatientSearchModal.tsx',
    what: 'patient search: the cities of one country',
    was: `SELECT DISTINCT city
         FROM ${patientListRowsSql()} p
         WHERE city IS NOT NULL
           AND TRIM(city) != ''
           AND country = ?
         ORDER BY city ASC`,
    params: [['Jordan'], ['Lebanon'], ['Nowhere']],
  },
  {
    file: 'components/messages/PatientSearchModal.tsx',
    what: 'patient search: every city',
    was: `SELECT DISTINCT city
         FROM ${patientListRowsSql()} p
         WHERE city IS NOT NULL
           AND TRIM(city) != ''
         ORDER BY city ASC`,
    params: [[]],
  },
];

const SRC = path.join(__dirname, '..', '..');
/** The SQL a file builds now, read from its source with the module's calls filled in. */
const sqlNow = (file: string) =>
  sqlTextsIn(file, fs.readFileSync(path.join(SRC, file), 'utf8'), {
    ...(specialtySql as unknown as Record<string, unknown>),
    ...(accountTypeSql as unknown as Record<string, unknown>),
  });

/** What the hook under test asked the local database, in order. */
function asked(): Array<{ sql: string; params: unknown[] }> {
  return mockQuery.mock.calls.map(([sql, params]) => ({ sql: String(sql), params: (params ?? []) as unknown[] }));
}

beforeEach(() => {
  mockQuery.mockReset();
  mockQuery.mockReturnValue({ data: [], isLoading: false, error: null, refetch: jest.fn() });
});

// Every name of the fixture, some that match nothing, and the filter left off.
const FILTER_NAMES = [
  FOOT,
  'foot & ankle',
  HAND,
  'Hand',
  APOSTROPHE,
  PERCENT,
  PERCENT_VICTIM,
  UNDERSCORE,
  UNDERSCORE_VICTIM,
  QUOTE,
  BACKSLASH,
  ACCENT,
  ACCENT_CAPITALS,
  'Spine',
  'Only on the list row',
  'Nobody has this',
  '%',
  '_',
  "'; DROP TABLE patients; --",
];

describe('the local database of these tests', () => {
  it('holds what the phone holds: charts, a list row for every patient, staff of every state', () => {
    expect(run('SELECT COUNT(*) AS n FROM patients')[0].n).toBe(HELD.length);
    expect(run('SELECT COUNT(*) AS n FROM patient_list')[0].n).toBe(HELD.length + LIST_ONLY.length);
    expect(run(`SELECT COUNT(*) AS n FROM ${patientListRowsSql()} p`)[0].n).toBe(HELD.length + LIST_ONLY.length);
    expect(run('SELECT COUNT(*) AS n FROM users')[0].n).toBe(STAFF.length);
    // The awkward texts are stored as JSON writes them.
    expect(run("SELECT specialties FROM patients WHERE id = 'h11'")[0].specialties).toBe('["Quote \\"x\\" unit"]');
    expect(run("SELECT specialties FROM patients WHERE id = 'h12'")[0].specialties).toBe('["Back\\\\slash"]');
    expect(run("SELECT specialties FROM patients WHERE id = 'h04'")[0].specialties).toBeNull();
    expect(run("SELECT specialties FROM patients WHERE id = 'h05'")[0].specialties).toBe('');
  });
});

describe('queries whose text is fixed: the same SQL, the same rows', () => {
  it.each(OLD_FIXED.map((q) => [q.what, q] as const))('%s', (_what, q) => {
    const now = sqlNow(q.file);
    // The file still builds exactly the SQL it held (or the text a later phase gave it).
    const text = oneLine(q.now ?? q.was);
    expect(now).toContain(text);
    const same = now.find((sql) => sql === text)!;
    for (const params of q.params) {
      const was = run(q.was, params) as Row[];
      // A later phase may add columns (the staff directory's languages); the old ones match.
      const columnsOfWas = (rows: Row[]) =>
        rows.map((r, i) => Object.fromEntries(Object.keys(was[i] ?? r).map((k) => [k, r[k]])));
      expect(columnsOfWas(run(same, params) as Row[])).toEqual(was);
    }
  });

  it('the fixed queries find something to compare (rows with and without specialties)', () => {
    const specialtiesOf = (rows: Row[], key: string) => rows.map((r) => r[key]);
    const staff = run(OLD_FIXED[2].was);
    expect(specialtiesOf(staff, 'doctor_specialty')).toEqual(
      expect.arrayContaining([json([FOOT, HAND]), '[]', null, '', 'Spine', json([QUOTE, BACKSLASH, ACCENT])]),
    );
    expect(run(OLD_FIXED[0].was, [50]).map((r) => r.id)).toEqual(['u12', 'u09']);
    // New sign-ups: only u08 is still waiting; u07, u09 and u12 have authorized = 0.
    expect(ids(run(OLD_FIXED[1].was, [50]))).toEqual(['u08']);
    // Statistics leave out NULL, the empty text and the empty list, and keep a bare name.
    expect(specialtiesOf(run(OLD_FIXED[3].was), 'doctor_specialty')).toEqual([
      json([FOOT]),
      json([FOOT]),
      json([FOOT, HAND]),
      json([HAND]),
      'Spine',
      json([QUOTE, BACKSLASH, ACCENT]),
    ]);
    expect(run(OLD_FIXED[4].was)).toHaveLength(HELD.length - 3);
    // The chart rule reads the chart row of a held chart, and the list row of any other.
    expect(run(OLD_FIXED[11].was, ['h03'])).toEqual([{ specialties: '[]', care_team: '[]' }]);
    expect(run(OLD_FIXED[11].was, ['s02'])).toEqual([{ specialties: json([HAND, FOOT]), care_team: '[]' }]);
    expect(run(OLD_FIXED[13].was, ['Jordan']).map((r) => r.city)).toEqual(['Amman', 'Irbid', 'Zarqa']);
  });
});

describe('queries built from what the person chose: the same SQL, the same rows', () => {
  const OTHER: ListFilters[] = [
    {},
    { status: 'Pre-Op / Cleared' },
    { priority: 'Low', hospital: 'North' },
    { missionIds: ['m1', 'm2'], search: 'Barakat' },
    { status: 'Post-Op / Discharged', priority: 'Low', hospital: 'South', missionIds: ['m2'], search: 'h' },
  ];
  const cases: Array<[string, ListFilters]> = [];
  for (const other of OTHER) {
    cases.push([`no specialty, ${JSON.stringify(other)}`, other]);
  }
  for (const name of FILTER_NAMES) {
    cases.push([`specialty ${JSON.stringify(name)}`, { specialty: name }]);
    cases.push([`specialty ${JSON.stringify(name)} with other filters`, { ...OTHER[1], specialty: name, search: 'a' }]);
  }

  it.each(cases)('the dashboard list (usePatientsWithMessages): %s', (_label, filters) => {
    renderHook(() => usePatientsWithMessages({ filters: filters as never, limit: 200 }));
    const now = asked()[0];
    const old = oldUsePatientsWithMessages(filters, 200, 0);
    expect(oneLine(now.sql)).toBe(oneLine(old.sql));
    expect(now.params).toEqual(old.params);
    expect(run(now.sql, now.params)).toEqual(run(old.sql, old.params));
  });

  it.each(cases)('whole chart rows and their count (usePatients): %s', (_label, filters) => {
    renderHook(() => usePatients({ filters: filters as never, limit: 7, offset: 1 }));
    const [list, count] = asked();
    const oldList = oldUsePatients(filters, 7, 1);
    const oldCount = oldUsePatientsCount(filters);
    expect(oneLine(list.sql)).toBe(oneLine(oldList.sql));
    expect(list.params).toEqual(oldList.params);
    expect(run(list.sql, list.params)).toEqual(run(oldList.sql, oldList.params));
    expect(oneLine(count.sql)).toBe(oneLine(oldCount.sql));
    expect(count.params).toEqual(oldCount.params);
    expect(run(count.sql, count.params)).toEqual(run(oldCount.sql, oldCount.params));
  });

  const SEARCH_OTHER: SearchFilters[] = [
    {},
    { source: 'telegram', status: 'Pre-Op / Not Cleared' },
    { source: 'manual', priority: 'Low', city: 'Am', country: 'Jordan' },
    { telegramMessage: 'knee', dateFrom: '2026-12-01', dateTo: '2026-12-31' },
  ];
  const searchCases: Array<[string, string, SearchFilters]> = [];
  for (const other of SEARCH_OTHER) searchCases.push([`no specialty, ${JSON.stringify(other)}`, '', other]);
  for (const name of FILTER_NAMES) {
    searchCases.push([`specialty ${JSON.stringify(name)}`, '', { specialty: name }]);
    searchCases.push([`specialty ${JSON.stringify(name)}, a name and other filters`, 'Fam', { ...SEARCH_OTHER[2], specialty: name }]);
  }

  it.each(searchCases)('the patient search in Messages and its count: %s', (_label, term, filters) => {
    renderHook(() => useMessagePatientSearch(term, filters, { limit: 30 }));
    const old = oldMessageSearch(term, filters, 30);
    const calls = asked();
    const list = calls.find((c) => !/COUNT\(\*\)/.test(c.sql))!;
    const count = calls.find((c) => /COUNT\(\*\)/.test(c.sql))!;
    expect(oneLine(list.sql)).toBe(oneLine(old.sql));
    expect(list.params).toEqual(old.params);
    expect(run(list.sql, list.params)).toEqual(run(old.sql, old.params));
    expect(oneLine(count.sql)).toBe(oneLine(old.countSql));
    expect(count.params).toEqual(old.params);
    expect(run(count.sql, count.params)).toEqual(run(old.countSql, old.params));
  });

  it('one chart (usePatient) asks for the chart row as before', () => {
    renderHook(() => usePatient('h02'));
    const now = asked()[0];
    expect(oneLine(now.sql)).toBe('SELECT * FROM patients WHERE id = ? LIMIT 1');
    expect(now.params).toEqual(['h02']);
    expect(run(now.sql, now.params)[0].specialties).toBe(json([FOOT, HAND]));
  });
});

describe('how the specialty filter matches today (what the cutover replaces with a join)', () => {
  /** The patients the filter finds, over the list every screen reads. */
  const found = (name: string) => {
    const filter = specialtySql.patientSpecialtyFilter(name, 'p');
    return ids(run(`SELECT p.id FROM ${specialtySql.patientListRows()} p WHERE ${filter.condition}`, [filter.param]));
  };
  /** The same over the chart rows alone (`patients`), without an alias. */
  const foundHeld = (name: string) => {
    const filter = specialtySql.patientSpecialtyFilter(name);
    return ids(run(`SELECT id FROM patients WHERE ${filter.condition}`, [filter.param]));
  };

  it('is LIKE on the JSON text, with the name between double quotes', () => {
    expect(specialtySql.patientSpecialtyFilter(FOOT)).toEqual({ condition: 'specialties LIKE ?', param: '%"Foot & Ankle"%' });
    expect(specialtySql.patientSpecialtyFilter(QUOTE, 'p')).toEqual({
      condition: 'p.specialties LIKE ?',
      param: '%"Quote "x" unit"%',
    });
  });

  it('finds a patient by any of their names, whole names only, `&` and an apostrophe as they are', () => {
    // h17 holds the name in lower case: LIKE ignores the case of ASCII letters.
    expect(found(FOOT)).toEqual(['h01', 'h02', 'h17', 's01', 's02']);
    expect(found(HAND)).toEqual(['h02', 's02']);
    // `Hand` is not `Hand & Upper Extremity`: the quotes close the name.
    expect(found('Hand')).toEqual(['h16']);
    expect(found(APOSTROPHE)).toEqual(['h06', 's05']);
    expect(found(PERCENT_VICTIM)).toEqual(['h08']);
    expect(found(UNDERSCORE_VICTIM)).toEqual(['h10']);
    expect(found('Nobody has this')).toEqual([]);
    // A name written to break out of the query is a parameter, and finds nothing.
    expect(found("'; DROP TABLE patients; --")).toEqual([]);
    expect(run('SELECT COUNT(*) AS n FROM patients')[0].n).toBe(HELD.length);
  });

  it('ignores the case of ASCII letters, and of no others', () => {
    expect(found('FOOT & ANKLE')).toEqual(found(FOOT));
    expect(found('foot & ankle')).toEqual(found(FOOT));
    expect(found(ACCENT)).toEqual(['h13']);
    expect(found(ACCENT_CAPITALS)).toEqual(['h14']);
  });

  it('treats `%` and `_` in the name as wildcards', () => {
    // `100% Ortho` also finds `100 beds, Ortho`; `A_B` also finds `A-B`.
    expect(found(PERCENT)).toEqual(['h07', 'h08', 's06']);
    expect(found(UNDERSCORE)).toEqual(['h09', 'h10']);
    // `%` alone finds every patient whose text holds a quoted name.
    const withAName = [...HELD, ...LIST_ONLY]
      .filter(([, specialties]) => typeof specialties === 'string' && specialties.includes('"'))
      .map(([id]) => id)
      .sort();
    expect(found('%')).toEqual(withAName);
    // `_` alone finds every patient with two names: the comma between them sits between two
    // quotes (`","`), which is "one character in quotes". It would find a one-letter name too.
    expect(found('_')).toEqual(['h02', 's02']);
  });

  it('never finds a name that holds a double quote or a backslash', () => {
    // The JSON text writes them as \" and \\, which the name as typed does not equal.
    expect(found(QUOTE)).toEqual([]);
    expect(found(BACKSLASH)).toEqual([]);
  });

  it('finds nothing in NULL, an empty text, an empty list or a text that is not JSON', () => {
    const all = FILTER_NAMES.flatMap((name) => found(name));
    for (const id of ['h03', 'h04', 'h05', 's03', 's04']) expect(all).not.toContain(id);
    // h15 holds the bare text `Spine`, with no quotes round it; s08 holds ["Spine"].
    expect(found('Spine')).toEqual(['s08']);
  });

  it('reads the chart row of a held chart, never its list row', () => {
    // Every held chart's list row says "Only on the list row"; no screen sees that.
    expect(found('Only on the list row')).toEqual([]);
    expect(foundHeld(FOOT)).toEqual(['h01', 'h02', 'h17']);
    expect(ids(run("SELECT id FROM patient_list WHERE specialties LIKE '%\"Only on the list row\"%'"))).toEqual(
      HELD.map(([id]) => id).sort(),
    );
  });
});

describe('the pieces of the module', () => {
  it('name the columns as the queries did, with or without an alias', () => {
    expect(specialtySql.userSpecialtiesColumn()).toBe('doctor_specialty');
    expect(specialtySql.userSpecialtiesColumn('u')).toBe('u.doctor_specialty');
    expect(specialtySql.patientSpecialtiesColumn()).toBe('specialties');
    expect(specialtySql.patientSpecialtiesColumn('p')).toBe('p.specialties');
    expect(specialtySql.userRowsSelect()).toBe('*');
    expect(specialtySql.userRowsSelect('u')).toBe('u.*');
    expect(specialtySql.patientRowsSelect()).toBe('*');
    expect(specialtySql.patientRowsSelect('p')).toBe('p.*');
    expect(specialtySql.userHasSpecialties()).toBe(
      "doctor_specialty IS NOT NULL AND doctor_specialty != '' AND doctor_specialty != '[]'",
    );
    expect(specialtySql.patientHasSpecialties('p')).toBe(
      "p.specialties IS NOT NULL AND p.specialties != '' AND p.specialties != '[]'",
    );
    expect(specialtySql.patientListRows()).toBe(patientListRowsSql());
    expect(specialtySql.patientListSelect('p')).toBe(patientListSelectSql('p'));
    expect(specialtySql.patientListSelect()).toBe(patientListSelectSql());
  });

  it('a row built here carries the specialties under the key the callers read', () => {
    const person = run(`SELECT id, ${specialtySql.userSpecialtiesColumn('u')} FROM users u WHERE u.id = 'u02'`)[0];
    expect(person[specialtySql.USER_SPECIALTIES_KEY]).toBe(json([FOOT, HAND]));
    const whole = run(`SELECT ${specialtySql.userRowsSelect()} FROM users WHERE id = 'u02'`)[0];
    expect(whole[specialtySql.USER_SPECIALTIES_KEY]).toBe(json([FOOT, HAND]));
    const chart = run(`SELECT ${specialtySql.patientRowsSelect('p')} FROM patients p WHERE p.id = 'h02'`)[0];
    expect(chart[specialtySql.PATIENT_SPECIALTIES_KEY]).toBe(json([FOOT, HAND]));
    const listRow = run(`SELECT ${specialtySql.patientListSelect('p')} FROM ${specialtySql.patientListRows()} p WHERE p.id = 's02'`)[0];
    expect(listRow[specialtySql.PATIENT_SPECIALTIES_KEY]).toBe(json([HAND, FOOT]));
    const rule = run(specialtySql.patientChartRuleRowSql(['first_name']), ['s02'])[0];
    expect(Object.keys(rule)).toEqual(['first_name', 'specialties', 'care_team']);
  });
});

describe('the one local write of a specialty column: a new patient', () => {
  // Before the move, in hooks/usePatientDraftViewModel.ts:
  //   specialties: form.specialty ? JSON.stringify([form.specialty]) : null,
  const was = (specialty: string) => ({ specialties: specialty ? JSON.stringify([specialty]) : null });
  const now = (specialty: string) => specialtySql.newPatientSpecialtyColumns(specialty ? [specialty] : []);

  it('writes the same column with the same text, or NULL for none', () => {
    for (const name of ['', FOOT, APOSTROPHE, PERCENT, QUOTE, BACKSLASH, ACCENT]) {
      expect(now(name)).toEqual(was(name));
    }
    expect(now('')).toEqual({ specialties: null });
    expect(now(QUOTE)).toEqual({ specialties: '["Quote \\"x\\" unit"]' });
  });

  it('a row written with it reads back as the same list, and the filter finds it as before', () => {
    const scratch = openDatabase();
    scratch.exec('CREATE TABLE patients (id, first_name, specialties, mission_id)');
    const write = (id: string, columns: Record<string, string | null>) => {
      const data: Record<string, string | null> = { first_name: 'New', ...columns, mission_id: null };
      scratch
        .prepare(`INSERT INTO patients (id, ${Object.keys(data).join(', ')}) VALUES (?, ${Object.keys(data).map(() => '?').join(', ')})`)
        .run(id, ...(Object.values(data) as never[]));
    };
    write('old', was(FOOT));
    write('new', now(FOOT));
    write('none', now(''));
    const rows = scratch.prepare('SELECT id, specialties FROM patients ORDER BY id').all();
    expect(rows).toEqual([
      { id: 'new', specialties: '["Foot & Ankle"]' },
      { id: 'none', specialties: null },
      { id: 'old', specialties: '["Foot & Ankle"]' },
    ]);
  });

  it('sits where the column sat in the new patient row, and the draft keeps its own column', () => {
    const source = fs.readFileSync(path.join(SRC, 'hooks/usePatientDraftViewModel.ts'), 'utf8');
    // Between the phone and the mission, as before: the INSERT lists its columns in this order.
    expect(source).toMatch(/phone: form\.phoneNumber[\s\S]{0,220}: null,\n\s+\.\.\.specialtyColumns,\n\s+mission_id:/);
    expect(source).toContain('buildPatientData(newPatientSpecialtyColumns(form.specialty ? [form.specialty] : []))');
    // The draft (patient_drafts, local only) writes its own column, with the text it wrote.
    expect(source).toContain(
      'buildPatientData({ specialties: form.specialty ? JSON.stringify([form.specialty]) : null })',
    );
  });
});
