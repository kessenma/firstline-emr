// What src/db/specialtySql.ts gives since the cutover (plan
// docs/features/specialties-and-demo-entry, phase C2): a person's and a patient's specialties
// by a local join over the four synced tables, under the result columns the screens always
// read.
//
// How it is shown: a local database is built here in SQLite (Node's own, `node:sqlite`) with
// the tables as the phone holds them since the cutover, and specialties of every awkward
// shape: `&`, an apostrophe, a double quote, a backslash, `%`, `_`, letters outside ASCII,
// two names in an order, and none. Then:
//   - the module's pieces are run on it and the names they give are compared with the fixture;
//   - the SQL the app builds is taken from the app (a hook rendered with the query function
//     recorded, or a file's source with the module's calls filled in) and run on it;
//   - how the specialty filter matches is pinned name by name, and what changed from the
//     LIKE on JSON text the cutover replaced is said where it differs.
// Before the cutover this file held every moved query next to the SQL it replaced and compared
// the rows; that SQL names columns the phone no longer has.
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

import { PATIENT_LIST_COLUMNS, PATIENT_SPECIALTIES_PICK_COLUMN } from '@firstline/shared/patient-dashboard';
import { CLINICIAN } from '@firstline/shared/user';
import * as specialtySql from '../specialtySql';
import * as accountTypeSql from '../accountTypeSql';
import { sqlTextsIn } from '../../testing/specialtySqlScan';
import { SPECIALTY_TABLES_SQL, giveSpecialties } from '../../testing/specialtyTables';
import { toApiPayload } from '../../utils/apiPayload';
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
const D = CLINICIAN;

// Names with every character the old filter treated specially.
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

/** Charts this phone holds (`patients`): id, the names the patient holds, status, priority. */
const HELD: Array<[id: string, names: string[], status: string, priority: string]> = [
  ['h01', [FOOT], 'Pre-Op / Not Cleared', 'Urgent'],
  ['h02', [FOOT, HAND], 'Pre-Op / Cleared', 'High'],
  ['h03', [], 'Pre-Op / Not Cleared', 'Low'],
  ['h06', [APOSTROPHE], 'Pre-Op / Cleared', 'Urgent'],
  ['h07', [PERCENT], 'Pre-Op / Cleared', 'High'],
  ['h08', [PERCENT_VICTIM], 'Pre-Op / Cleared', 'Low'],
  ['h09', [UNDERSCORE], 'Post-Op / Discharged', 'Low'],
  ['h10', [UNDERSCORE_VICTIM], 'Post-Op / Discharged', 'Low'],
  ['h11', [QUOTE], 'Pre-Op / Cleared', 'Medium'],
  ['h12', [BACKSLASH], 'Pre-Op / Cleared', 'Medium'],
  ['h13', [ACCENT], 'Pre-Op / Cleared', 'Medium'],
  ['h14', [ACCENT_CAPITALS], 'Pre-Op / Cleared', 'Medium'],
  ['h16', ['Hand'], 'Pre-Op / Cleared', 'Medium'],
];

/** Patients whose chart this phone does not hold: a list row only. */
const LIST_ONLY: Array<[id: string, names: string[], status: string, priority: string]> = [
  ['s01', [FOOT], 'Pre-Op / Not Cleared', 'High'],
  ['s02', [HAND, FOOT], 'Pre-Op / Cleared', 'Urgent'],
  ['s03', [], 'Pre-Op / Cleared', 'Low'],
  ['s07', [QUOTE], 'Pre-Op / Cleared', 'Low'],
  ['s08', ['Spine'], 'Post-Op / Discharged', 'Medium'],
];
const PATIENTS = [...HELD, ...LIST_ONLY];

/** Staff: id, account type, authorized (1, 0 or NULL), denial date, the names they hold. */
const STAFF: Array<[id: string, type: string, authorized: number | null, denied: string | null, names: string[]]> = [
  ['me', D, 1, null, [FOOT]],
  ['u01', D, 1, null, [FOOT]],
  ['u02', D, 1, null, [HAND, FOOT]],
  ['u03', D, 1, null, []],
  ['u06', 'Triage', 1, null, [HAND]],
  ['u07', D, 0, null, ['Spine']],
  ['u08', D, null, null, [APOSTROPHE]],
  ['u09', D, 0, '2026-12-01 10:00:00.000Z', [APOSTROPHE, PERCENT]],
  ['u11', D, 1, null, [QUOTE, BACKSLASH, ACCENT]],
  ['u12', 'Triage', 0, '2026-12-02 10:00:00.000Z', []],
];

function buildDatabase(): Db {
  const db = openDatabase();
  // The list columns as the local tables hold them: the names are rows, and a pick made on
  // this phone has its own column.
  const listColumns = Object.values(PATIENT_LIST_COLUMNS).map((c) => (c === 'specialties' ? PATIENT_SPECIALTIES_PICK_COLUMN : c));
  db.exec(
    `CREATE TABLE patients (${listColumns.join(', ')}, telegram_chat_id, email, dob, diagnosis);
     CREATE TABLE patient_list (${listColumns.join(', ')}, has_telegram);
     CREATE TABLE users (id, email, first_name, last_name, account_type, missions, image,
                         countries, authorized, approval_date, denial_date, created_at);
     CREATE TABLE telegram_threads (id, patient_id, chat_id, unread_count);
     CREATE TABLE telegram_messages (id, thread_id, text);
     CREATE TABLE case_list (id, patient_id);
     ${SPECIALTY_TABLES_SQL}`,
  );
  const cities = ['Amman', 'Irbid', '', null, 'Zarqa'];
  const patientRow = (id: string, status: string, priority: string, n: number): Row => ({
    id,
    first_name: `First${id}`,
    last_name: n % 3 === 0 ? `Barakat${id}` : `Family${id}`,
    status,
    priority,
    hospital: n % 2 === 0 ? 'North' : 'South',
    [PATIENT_SPECIALTIES_PICK_COLUMN]: null,
    mission_id: n % 4 === 0 ? 'm1' : n % 4 === 1 ? 'm2' : null,
    care_team: n % 2 === 0 ? '[]' : null,
    dashboard_notes: null,
    chief_complaint: 'made up',
    triaged_by: null,
    has_specialty_without_clinicians: n % 5 === 0 ? 1 : 0,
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
  PATIENTS.forEach(([id, names, status, priority], n) => {
    if (n < HELD.length) {
      insert('patients', {
        ...patientRow(id, status, priority, n),
        telegram_chat_id: n % 3 === 0 ? `chat-${id}` : n % 3 === 1 ? '' : null,
        email: `${id}@example.org`,
        dob: '1990-01-01',
        diagnosis: 'made up',
      });
    }
    // Every patient has a list row, held chart or not.
    insert('patient_list', { ...patientRow(id, status, priority, n), has_telegram: n % 3 === 0 ? 1 : 0 });
    giveSpecialties(db, 'patient', id, names);
  });
  STAFF.forEach(([id, type, authorized, denied, names], n) => {
    insert('users', {
      id,
      email: `${id}@example.org`,
      first_name: `First${id}`,
      last_name: n % 2 === 0 ? `aziz${id}` : `Aziz${id}`,
      account_type: type,
      missions: n % 2 === 0 ? '["m1"]' : null,
      image: null,
      countries: '["Jordan"]',
      authorized,
      approval_date: authorized === 1 && n % 3 !== 0 ? `2026-11-${String(10 + n).padStart(2, '0')} 09:00:00.000Z` : null,
      denial_date: denied,
      created_at: `2026-10-${String(10 + n).padStart(2, '0')} 09:00:00.000Z`,
    });
    giveSpecialties(db, 'user', id, names);
  });
  insert('telegram_threads', { id: 't1', patient_id: 'h01', chat_id: 'chat-h01', unread_count: 2 });
  insert('telegram_messages', { id: 'tm1', thread_id: 't1', text: 'hello knee' });
  insert('case_list', { id: 'c1', patient_id: 's02' });
  return db;
}

let db = buildDatabase();
const run = (sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[]));
const ids = (rows: Row[]) => rows.map((r) => String(r.id)).sort();
/** What a row's specialties column says: the names, or [] for NULL. */
const namesIn = (value: unknown): string[] => (value == null ? [] : (JSON.parse(String(value)) as string[]));
const namesOfPatient = (id: string) => PATIENTS.find((p) => p[0] === id)![1];
/** The patients that hold exactly this name, as the filter compares names. */
const holders = (name: string, among = PATIENTS) => {
  const same = (a: string, b: string) => a.replace(/[A-Z]/g, (c) => c.toLowerCase()) === b.replace(/[A-Z]/g, (c) => c.toLowerCase());
  return among.filter(([, names]) => names.some((n) => same(n, name))).map(([id]) => id).sort();
};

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
  db = buildDatabase();
  mockQuery.mockReset();
  mockQuery.mockReturnValue({ data: [], isLoading: false, error: null, refetch: jest.fn() });
});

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
  'Nobody has this',
  '%',
  '_',
  "'; DROP TABLE patients; --",
];

describe('a person\'s specialties, from the rows', () => {
  it('one result column under the key the screens read: the names in the person\'s order, NULL for none', () => {
    const rows = run(`SELECT id, ${specialtySql.userSpecialtiesColumn()} FROM users`);
    expect(rows).toHaveLength(STAFF.length);
    for (const [id, , , , names] of STAFF) {
      const row = rows.find((r) => r.id === id)!;
      expect(Object.keys(row)).toEqual(['id', specialtySql.USER_SPECIALTIES_KEY]);
      expect(`${id}: ${row.doctor_specialty}`).toBe(`${id}: ${names.length ? json(names) : null}`);
    }
    // Under an alias of the table too.
    expect(run(`SELECT u.id, ${specialtySql.userSpecialtiesColumn('u')} FROM users u WHERE u.id = 'u02'`)).toEqual([
      { id: 'u02', doctor_specialty: json([HAND, FOOT]) },
    ]);
  });

  it('whole rows carry it once, beside every column of the row', () => {
    const [row] = run(`SELECT ${specialtySql.userRowsSelect()} FROM users WHERE id = 'u11'`);
    expect(row).toMatchObject({ id: 'u11', account_type: D, authorized: 1, doctor_specialty: json([QUOTE, BACKSLASH, ACCENT]) });
    expect(Object.keys(row).filter((k) => k === 'doctor_specialty')).toHaveLength(1);
  });

  it('"has at least one specialty" is true for exactly the people with a row', () => {
    const having = ids(run(`SELECT id FROM users WHERE ${specialtySql.userHasSpecialties()}`));
    expect(having).toEqual(STAFF.filter((s) => s[4].length > 0).map((s) => s[0]).sort());
  });

  it('the files that list staff run on these tables and give every person their names', () => {
    const files = [
      'viewModels/admin/useDeniedUsersViewModel.ts',
      'viewModels/admin/useNewSignupsViewModel.ts',
      'viewModels/admin/useExistingUsersViewModel.ts',
      'viewModels/admin/useStatisticsViewModel.ts',
      'components/calls/useStaffDirectory.ts',
      'components/patient-chart/RecipientPicker.tsx',
      'hooks/useAvailableSpecialties.ts',
      'utils/anesthesia/settingsPage.ts',
    ];
    let compared = 0;
    for (const file of files) {
      const texts = sqlNow(file).filter((sql) => /\bFROM users\b/.test(sql) && sql.includes('user_specialties'));
      expect(`${file}: ${texts.length > 0}`).toBe(`${file}: true`);
      for (const sql of texts) {
        // Every placeholder of these queries takes a number (a limit) or an id nobody has.
        const rows = run(sql, Array.from({ length: (sql.match(/\?/g) ?? []).length }, () => 50));
        for (const row of rows.filter((r) => 'id' in r)) {
          expect(`${file} ${row.id}: ${json(namesIn(row.doctor_specialty))}`).toBe(
            `${file} ${row.id}: ${json(STAFF.find((s) => s[0] === row.id)![4])}`,
          );
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(30);
  });
});

describe('a patient\'s specialties, from the rows', () => {
  it('a chart row and a list row give the names in the patient\'s order, NULL for none', () => {
    for (const [id, names] of HELD) {
      const [chart] = run(`SELECT id, ${specialtySql.patientSpecialtiesColumn()} FROM patients WHERE id = ?`, [id]);
      expect(chart).toEqual({ id, specialties: names.length ? json(names) : null });
    }
    for (const [id, names] of PATIENTS) {
      const [slim] = run(`SELECT id, ${specialtySql.patientListTableSpecialtiesColumn()} FROM patient_list WHERE id = ?`, [id]);
      expect(slim).toEqual({ id, specialties: names.length ? json(names) : null });
    }
  });

  it('whole chart rows carry them under the key, beside every column of the row', () => {
    const [row] = run(`SELECT ${specialtySql.patientRowsSelect()} FROM patients WHERE id = 'h02'`);
    expect(row).toMatchObject({ id: 'h02', email: 'h02@example.org', specialties: json([FOOT, HAND]) });
    expect(Object.keys(row).filter((k) => k === 'specialties')).toHaveLength(1);
  });

  it('"has at least one specialty" is true for exactly the charts with a name', () => {
    const having = ids(run(`SELECT id FROM patients WHERE ${specialtySql.patientHasSpecialties()}`));
    expect(having).toEqual(HELD.filter((p) => p[1].length > 0).map((p) => p[0]).sort());
  });

  it('the patient list has one row per patient, each with their names', () => {
    const rows = run(`SELECT ${specialtySql.patientListSelect('p')} FROM ${specialtySql.patientListRows()} p`);
    expect(ids(rows)).toEqual(PATIENTS.map((p) => p[0]).sort());
    for (const row of rows) {
      expect(`${row.id}: ${json(namesIn(row.specialties))}`).toBe(`${row.id}: ${json(namesOfPatient(String(row.id)))}`);
    }
  });

  it('the row the chart rule reads: the names and the care team, for a held chart and for any other', () => {
    expect(run(specialtySql.patientChartRuleRowSql(), ['h02'])).toEqual([{ specialties: json([FOOT, HAND]), care_team: null }]);
    expect(run(specialtySql.patientChartRuleRowSql(), ['h03'])).toEqual([{ specialties: null, care_team: '[]' }]);
    expect(run(specialtySql.patientChartRuleRowSql(['first_name']), ['s02'])).toEqual([
      { first_name: 'Firsts02', specialties: json([HAND, FOOT]), care_team: '[]' },
    ]);
    expect(run(specialtySql.patientChartRuleRowSql(), ['nobody'])).toEqual([]);
    for (const file of [
      'components/messages/PatientCardMessage.tsx',
      'components/patient-chart/ChartLookBanner.tsx',
      'components/messages/PatientDetailBottomSheet.tsx',
    ]) {
      expect(`${file}: ${sqlNow(file).some((sql) => sql.includes('specialties, care_team FROM'))}`).toBe(`${file}: true`);
    }
  });
});

describe('a pick made on this phone and not sent yet', () => {
  it('a new patient\'s row carries it in the pick column, or NULL for none; a draft keeps its own column', () => {
    expect(specialtySql.newPatientSpecialtyColumns([FOOT])).toEqual({ specialties_pick: json([FOOT]) });
    expect(specialtySql.newPatientSpecialtyColumns([])).toEqual({ specialties_pick: null });
    expect(specialtySql.patientSpecialtyPickColumns([])).toEqual({ specialties_pick: '[]' });
    const hook = fs.readFileSync(path.join(SRC, 'hooks/usePatientDraftViewModel.ts'), 'utf8');
    expect(hook).toContain('buildPatientData(newPatientSpecialtyColumns(form.specialty ? [form.specialty] : []))');
  });

  it('is what every read says until the server\'s row replaces it: a new patient with no rows yet', () => {
    db.prepare(`INSERT INTO patients (id, first_name, status, priority, ${PATIENT_SPECIALTIES_PICK_COLUMN}) VALUES (?, ?, ?, ?, ?)`).run(
      'new1',
      'Made-up',
      'Pre-Op / Not Cleared',
      'Not Selected',
      specialtySql.newPatientSpecialtyColumns([QUOTE])[PATIENT_SPECIALTIES_PICK_COLUMN],
    );
    expect(run(`SELECT ${specialtySql.patientRowsSelect()} FROM patients WHERE id = 'new1'`)[0].specialties).toBe(json([QUOTE]));
    expect(run(specialtySql.patientChartRuleRowSql(), ['new1'])[0].specialties).toBe(json([QUOTE]));
    const found = specialtySql.patientSpecialtyFilter(QUOTE);
    expect(ids(run(`SELECT id FROM patients WHERE ${found.condition}`, [found.param]))).toEqual(['h11', 'new1']);
  });

  it('wins over the rows, on the row it was written to; an empty pick says none; an empty text is no pick', () => {
    const pick = (table: string, id: string, value: string | null) =>
      db.prepare(`UPDATE ${table} SET ${PATIENT_SPECIALTIES_PICK_COLUMN} = ? WHERE id = ?`).run(value, id);
    const listed = (id: string) =>
      run(`SELECT p.specialties FROM ${specialtySql.patientListRows()} p WHERE p.id = ?`, [id])[0].specialties;
    pick('patients', 'h01', json([HAND]));
    expect(listed('h01')).toBe(json([HAND]));
    pick('patients', 'h01', '[]');
    expect(listed('h01')).toBe('[]');
    expect(ids(run(`SELECT id FROM patients WHERE ${specialtySql.patientHasSpecialties()}`))).not.toContain('h01');
    pick('patients', 'h01', '');
    expect(listed('h01')).toBe(json([FOOT]));
    pick('patients', 'h01', null);
    expect(listed('h01')).toBe(json([FOOT]));
    // A chart this phone does not hold: the pick is on its list row.
    pick('patient_list', 's01', json(['Spine']));
    expect(listed('s01')).toBe(json(['Spine']));
    // A held chart's row wins over its list row, as for every other column.
    pick('patient_list', 'h02', json(['Spine']));
    expect(listed('h02')).toBe(json([FOOT, HAND]));
  });

  it('goes out as the request field `specialties`, a list of names', () => {
    expect(toApiPayload('patients', specialtySql.patientSpecialtyPickColumns([FOOT, HAND]))).toEqual({ specialties: [FOOT, HAND] });
    expect(toApiPayload('patient_list', specialtySql.patientSpecialtyPickColumns([]))).toEqual({ specialties: [] });
  });
});

describe('how the specialty filter matches since the cutover', () => {
  const over = (name: string) => {
    const filter = specialtySql.patientSpecialtyFilter(name);
    return ids(run(`SELECT id FROM patients WHERE ${filter.condition}`, [filter.param]));
  };
  const overList = (name: string) => {
    const filter = specialtySql.patientSpecialtyFilter(name, 'p');
    return ids(run(`SELECT p.id FROM ${specialtySql.patientListRows()} p WHERE ${filter.condition}`, [filter.param]));
  };

  it('takes the name itself as its one parameter', () => {
    expect(specialtySql.patientSpecialtyFilter(FOOT).param).toBe(FOOT);
    expect(specialtySql.patientSpecialtyFilter(FOOT).condition.match(/\?/g)).toHaveLength(1);
    expect(specialtySql.patientSpecialtyFilter(FOOT, 'p').condition).toContain('p.specialties');
  });

  it.each(FILTER_NAMES)('%s: the patients who hold that name, whole; ASCII case is not told apart', (name) => {
    expect(over(name)).toEqual(holders(name, HELD));
    expect(overList(name)).toEqual(holders(name));
  });

  it('whole names only, any of a patient\'s names, `&` and an apostrophe as they are', () => {
    expect(over(FOOT)).toEqual(['h01', 'h02']);
    expect(over('foot & ankle')).toEqual(['h01', 'h02']);
    expect(over(HAND)).toEqual(['h02']);
    expect(over('Hand')).toEqual(['h16']);
    expect(over(APOSTROPHE)).toEqual(['h06']);
    expect(over(ACCENT)).toEqual(['h13']);
    expect(over(ACCENT_CAPITALS)).toEqual(['h14']);
  });

  it('changed from the LIKE on JSON text: `%` and `_` are plain, and a quote or a backslash finds its patient', () => {
    // Before: `100% Ortho` also found `100 beds, Ortho`, `A_B` also found `A-B`, the name `%`
    // found every patient with a name, and a name with a quote or a backslash found nobody.
    expect(over(PERCENT)).toEqual(['h07']);
    expect(over(UNDERSCORE)).toEqual(['h09']);
    expect(over('%')).toEqual([]);
    expect(over('_')).toEqual([]);
    expect(over(QUOTE)).toEqual(['h11']);
    expect(over(BACKSLASH)).toEqual(['h12']);
    expect(overList(QUOTE)).toEqual(['h11', 's07']);
  });

  it('a name is data: text that would end a statement finds nothing and breaks nothing', () => {
    expect(over("'; DROP TABLE patients; --")).toEqual([]);
    expect(run('SELECT COUNT(*) AS n FROM patients')[0].n).toBe(HELD.length);
  });
});

describe('the lists built from what the person chose run on these tables', () => {
  const cases = [undefined, ...FILTER_NAMES];

  it.each(cases)('the dashboard list (usePatientsWithMessages), specialty %s', (name) => {
    renderHook(() => usePatientsWithMessages({ filters: (name ? { specialty: name } : {}) as never, limit: 200 }));
    const now = asked()[0];
    const rows = run(now.sql, now.params);
    expect(ids(rows)).toEqual(name ? holders(name) : PATIENTS.map((p) => p[0]).sort());
    for (const row of rows) expect(namesIn(row.specialties)).toEqual(namesOfPatient(String(row.id)));
  });

  it.each(cases)('whole chart rows and their count (usePatients), specialty %s', (name) => {
    renderHook(() => usePatients({ filters: (name ? { specialty: name } : {}) as never, limit: 200, offset: 0 }));
    const [list, count] = asked();
    const want = name ? holders(name, HELD) : HELD.map((p) => p[0]).sort();
    const rows = run(list.sql, list.params);
    expect(ids(rows)).toEqual(want);
    for (const row of rows) expect(namesIn(row.specialties)).toEqual(namesOfPatient(String(row.id)));
    expect(run(count.sql, count.params)[0].count).toBe(want.length);
  });

  it.each(cases)('the patient search in Messages and its count, specialty %s', (name) => {
    renderHook(() => useMessagePatientSearch('', name ? { specialty: name } : {}, { limit: 200 }));
    const calls = asked();
    const list = calls.find((c) => !/COUNT\(\*\)/.test(c.sql))!;
    const count = calls.find((c) => /COUNT\(\*\)/.test(c.sql))!;
    const want = name ? holders(name) : PATIENTS.map((p) => p[0]).sort();
    expect(ids(run(list.sql, list.params))).toEqual(want);
    expect(run(count.sql, count.params)[0].count).toBe(want.length);
  });

  it('other filters still apply beside the specialty', () => {
    renderHook(() => usePatientsWithMessages({ filters: { specialty: FOOT, status: 'Pre-Op / Cleared' } as never, limit: 200 }));
    const now = asked()[0];
    expect(ids(run(now.sql, now.params))).toEqual(['h02', 's02']);
  });

  it('one chart (usePatient) gives the chart row with its names', () => {
    renderHook(() => usePatient('h02'));
    const now = asked()[0];
    expect(now.params).toEqual(['h02']);
    expect(run(now.sql, now.params)).toHaveLength(1);
    expect(run(now.sql, now.params)[0]).toMatchObject({ id: 'h02', specialties: json([FOOT, HAND]), dob: '1990-01-01' });
  });

  it('My cases and the patient search\'s city lists run too', () => {
    // My cases reads the slim list row of the patients on the case list (and of one status).
    const mine = sqlNow('hooks/useMyCases.ts').filter((sql) => /\bFROM patient_list\b/.test(sql));
    expect(mine).toHaveLength(1);
    const rows = run(mine[0], ['Post-Op / Discharged']);
    expect(ids(rows)).toEqual(['h09', 'h10', 's02', 's08']);
    for (const row of rows) expect(namesIn(row.specialties)).toEqual(namesOfPatient(String(row.id)));
    const staff = sqlNow('hooks/useMyCases.ts').filter((sql) => /\bFROM users\b/.test(sql));
    expect(staff).toHaveLength(1);
    expect(namesIn(run(staff[0]).find((r) => r.id === 'u02')!.doctor_specialty)).toEqual([HAND, FOOT]);
    const cities = sqlNow('components/messages/PatientSearchModal.tsx').filter((sql) => /DISTINCT city/.test(sql));
    expect(cities.length).toBe(2);
    for (const sql of cities) {
      expect(run(sql, Array.from({ length: (sql.match(/\?/g) ?? []).length }, () => 'Jordan')).length).toBeGreaterThan(0);
    }
  });
});
