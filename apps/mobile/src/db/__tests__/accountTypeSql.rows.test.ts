// The stored account word in the phone's local SQL (plan
// docs/features/specialties-and-demo-entry, "The one risk", D23 and phase G7).
//
// After the cutover the synced `users` rows say `Clinician` where they say `Doctor` today. A
// local query left on the old word would then find no clinician. So the conditions come from
// one module, src/db/accountTypeSql.ts, which accepts both words. These tests build the
// `users` table in SQLite (Node's own, `node:sqlite`) with an approved account of every kind
// there can be:
//
//   the word of today · the word after the rename · triage · a word nobody knows · NULL
//   (and an empty text, and the first word in lower case)
//
// and run the SQL the app builds, taken from the app's own source with the module's calls
// filled in. They hold:
//   - each query with a condition on the word finds both clinicians and no one else;
//   - on today's data it gives the rows the SQL before this phase gave;
//   - no other local SQL in the app decides on the word: every query that reads
//     `account_type` hands all the rows back with the word as stored;
//   - the code that decides in TypeScript from such a row treats both words as a clinician.
import fs from 'fs';
import path from 'path';
import { renderHook } from '@testing-library/react-native';

const mockQuery = jest.fn();
jest.mock('../../hooks/powersync', () => ({
  usePowerSyncQuery: (...args: unknown[]) => mockQuery(...args),
  usePowerSync: () => ({ isInitialized: true }),
}));
jest.mock('@/db', () => ({ TABLES: { USERS: 'users', PATIENTS: 'patients', PATIENT_LIST: 'patient_list' } }));
jest.mock('../../utils/admin/adminApi', () => ({ adminApi: {} }));
jest.mock('../../services/TokenStorage', () => ({ TokenStorage: { getUser: () => null } }));

import { act } from '@testing-library/react-native';
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE, isClinician, isTriage } from '@firstline/shared/user';
import { canWriteAnesthesia } from '@firstline/shared/anesthesia';
import * as accountTypeSql from '../accountTypeSql';
import { userSpecialtiesColumn } from '../specialtySql';
import { SPECIALTY_TABLES_SQL, giveSpecialties, namesOf } from '../../testing/specialtyTables';
import * as specialtySql from '../specialtySql';
import { sqlTextsIn } from '../../testing/specialtySqlScan';
import { useAvailableSpecialties } from '../../hooks/useAvailableSpecialties';
import { useExistingUsersViewModel } from '../../viewModels/admin/useExistingUsersViewModel';
import { sameAccountKind } from '../../utils/accountKind';

const { ACCOUNT_TYPE_COLUMN, accountIsClinicianSql, accountIsTriageSql } = accountTypeSql;

/** The word of today and the word after the rename, from the helper: never spelled here. */
const [TODAY, RENAMED] = CLINICIAN_WORDS;
const UNKNOWN_WORD = 'Pilot';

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
    throw new Error("These tests run the phone's SQL in SQLite and need Node 22.13 or newer (node:sqlite).");
  }
  return new sqlite.DatabaseSync(':memory:');
}

/** Staff: id, the stored word, approved, the specialties text. One approved row per word. */
const STAFF: Array<[id: string, word: string | null, authorized: number | null, specialties: string | null]> = [
  ['today', TODAY, 1, '["Spine"]'],
  ['renamed', RENAMED, 1, '["Foot & Ankle"]'],
  ['triage', TRIAGE, 1, null],
  ['unknown', UNKNOWN_WORD, 1, '["Orthopedic Trauma"]'],
  ['null', null, 1, '["Pediatric Orthopedics"]'],
  ['empty', '', 1, '["Orthopedic Oncology"]'],
  ['lower', TODAY.toLowerCase(), 1, '["Total Joints & Arthroplasty"]'],
  // Not approved: found by nothing that asks for approved staff, whatever the word. Waiting
  // accounts are stored as sign-up writes them (authorized NULL), a denied one as false.
  ['today-waiting', TODAY, null, '["Hand & Upper Extremity"]'],
  ['renamed-waiting', RENAMED, null, '["Hand & Upper Extremity"]'],
  ['triage-denied', TRIAGE, 0, null],
];
const APPROVED = STAFF.filter((s) => s[2] === 1).map((s) => s[0]);

function buildDatabase(words: 'all' | 'today'): Db {
  const db = openDatabase();
  db.exec(
    `CREATE TABLE users (id, email, first_name, last_name, account_type, missions, image,
                         countries, authorized, approval_date, denial_date, created_at);
     CREATE TABLE admins (id, user_id);
     ${SPECIALTY_TABLES_SQL}`,
  );
  const insert = db.prepare(
    `INSERT INTO users (id, email, first_name, last_name, account_type, missions, image,
                        countries, authorized, approval_date, denial_date, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, NULL, '["Jordan"]', ?, ?, ?, ?)`,
  );
  STAFF.forEach(([id, word, authorized, specialties], n) => {
    // "Today's data": the accounts the database can hold before the cutover.
    if (words === 'today' && word !== TODAY && word !== TRIAGE) return;
    insert.run(
      id,
      `${id}@example.org`,
      `First${n}`,
      `Family${String(n).padStart(2, '0')}`,
      word,
      authorized,
      authorized === 1 ? '2026-11-10 09:00:00.000Z' : null,
      id === 'triage-denied' ? '2026-12-02 10:00:00.000Z' : null,
      `2026-10-${String(10 + n)} 09:00:00.000Z`,
    );
    // What the person holds: rows of their own since the cutover.
    giveSpecialties(db, 'user', id, namesOf(specialties));
  });
  db.prepare('INSERT INTO admins (id, user_id) VALUES (?, ?)').run('a1', 'triage');
  return db;
}

const db = buildDatabase('all');
const dbToday = buildDatabase('today');
const run = (sql: string, params: unknown[] = [], on: Db = db) => on.prepare(sql).all(...(params as never[]));
const ids = (rows: Row[]) => rows.map((r) => String(r.id));
const oneLine = (sql: string) => sql.replace(/\s+/g, ' ').trim();

const SRC = path.join(__dirname, '..', '..');
const FUNCTIONS = {
  ...(specialtySql as unknown as Record<string, unknown>),
  ...(accountTypeSql as unknown as Record<string, unknown>),
};
/** The SQL a file builds, read from its source with the two modules' calls filled in. */
const sqlNow = (file: string) => sqlTextsIn(file, fs.readFileSync(path.join(SRC, file), 'utf8'), FUNCTIONS);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '__tests__' || name === '__mocks__' || name === 'assets') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

beforeEach(() => {
  mockQuery.mockReset();
  // The hooks under test ask the local database: answer from SQLite.
  mockQuery.mockImplementation((sql: string, params: unknown[] = []) => ({
    data: run(sql, params),
    isLoading: false,
    loading: false,
    error: null,
    refetch: jest.fn(),
  }));
});

// ── The module ─────────────────────────────────────────────────────────────────────────────

describe('the one module that turns the stored words into SQL', () => {
  it('builds its conditions from the shared words and spells none itself', () => {
    const quoted = CLINICIAN_WORDS.map((w) => `'${w}'`).join(', ');
    expect(accountIsClinicianSql()).toBe(`account_type IN (${quoted})`);
    expect(accountIsClinicianSql('u')).toBe(`u.account_type IN (${quoted})`);
    expect(accountIsTriageSql()).toBe(`account_type = '${TRIAGE}'`);
    expect(accountIsTriageSql('u')).toBe(`u.account_type = '${TRIAGE}'`);
    expect(ACCOUNT_TYPE_COLUMN).toBe('account_type');
    // Both words are in it from before the rename, and the word writers store is one of them.
    expect(CLINICIAN_WORDS).toHaveLength(2);
    expect(CLINICIAN_WORDS).toContain(CLINICIAN);
    expect(TODAY).not.toBe(RENAMED);
  });

  it('a clinician is found under the word of today and under the word after the rename', () => {
    expect(ids(run(`SELECT id FROM users WHERE ${accountIsClinicianSql()} ORDER BY id`))).toEqual([
      'renamed',
      'renamed-waiting',
      'today',
      'today-waiting',
    ]);
    expect(ids(run(`SELECT u.id FROM users u WHERE ${accountIsClinicianSql('u')} AND u.authorized = 1 ORDER BY u.id`))).toEqual([
      'renamed',
      'today',
    ]);
  });

  it('triage is found under its word', () => {
    expect(ids(run(`SELECT id FROM users WHERE ${accountIsTriageSql()} ORDER BY id`))).toEqual(['triage', 'triage-denied']);
  });

  it('a word nobody knows, an empty text, another capitalisation and NULL are neither (D23)', () => {
    const neither = ids(
      run(`SELECT id FROM users WHERE NOT (${accountIsClinicianSql()}) AND NOT (${accountIsTriageSql()}) ORDER BY id`),
    );
    expect(neither).toEqual(['empty', 'lower', 'unknown']);
    // NULL is not even "not a clinician" in SQL: it matches no condition on the word at all.
    const either = ids(run(`SELECT id FROM users WHERE ${accountIsClinicianSql()} OR ${accountIsTriageSql()}`));
    expect(either).not.toContain('null');
    expect(neither).not.toContain('null');
    expect(run("SELECT id FROM users WHERE id = 'null'")).toHaveLength(1);
  });

  it('agrees with the shared helpers word for word', () => {
    for (const [id, word] of STAFF) {
      const inSql = (condition: string) => run(`SELECT id FROM users WHERE id = ? AND ${condition}`, [id]).length === 1;
      expect([id, inSql(accountIsClinicianSql())]).toEqual([id, isClinician(word)]);
      expect([id, inSql(accountIsTriageSql())]).toEqual([id, isTriage(word)]);
    }
  });
});

// ── The queries with a condition on the word ───────────────────────────────────────────────

describe('the specialties approved clinicians hold (hooks/useAvailableSpecialties.ts)', () => {
  const [sql] = sqlNow('hooks/useAvailableSpecialties.ts');

  it('is the one query of the file, with the condition from the module', () => {
    expect(sqlNow('hooks/useAvailableSpecialties.ts')).toHaveLength(1);
    expect(sql).toBe(`SELECT ${userSpecialtiesColumn()} FROM users WHERE ${accountIsClinicianSql()} AND authorized = 1`);
  });

  it('reads both clinicians and nobody else', () => {
    expect(run(sql).map((r) => r.doctor_specialty).sort()).toEqual(['["Foot & Ankle"]', '["Spine"]']);
  });

  it("on today's data: the rows the query gave before this phase", () => {
    const before = `SELECT ${userSpecialtiesColumn()} FROM users WHERE account_type = '${TODAY}' AND authorized = 1`;
    expect(run(sql, [], dbToday)).toEqual(run(before, [], dbToday));
    expect(run(sql, [], dbToday)).toHaveLength(1);
    // And on the data after the rename the old text finds half of them: the risk this closes.
    expect(run(before)).toHaveLength(1);
    expect(run(sql)).toHaveLength(2);
  });

  it('the hook offers a specialty held only by an account stored under the new word', () => {
    const { result } = renderHook(() => useAvailableSpecialties());
    expect(mockQuery.mock.calls[0][0]).toBe(sql);
    expect([...result.current.availableSpecialties].sort()).toEqual(['Foot & Ankle', 'Spine']);
    expect(result.current.hasSpecialty('Foot & Ankle')).toBe(true);
    // Held by a word nobody knows, by NULL, by the lower-case word, by a clinician not approved.
    for (const name of ['Orthopedic Trauma', 'Pediatric Orthopedics', 'Total Joints & Arthroplasty', 'Hand & Upper Extremity']) {
      expect([name, result.current.hasSpecialty(name)]).toEqual([name, false]);
    }
  });
});

describe("the admin's counts (viewModels/admin/useStatisticsViewModel.ts)", () => {
  // The query writes the empty text as `""`, which the phone's SQLite reads as a text and
  // Node's does not: only that spelling is changed to run it here.
  const counts = sqlNow('viewModels/admin/useStatisticsViewModel.ts')
    .find((sql) => sql.includes("'doctorCount'"))!
    .replace(/""/g, "''");
  const byKey = (rows: Row[]) => Object.fromEntries(rows.map((r) => [String(r.k), Number(r.cnt)]));

  it('takes both conditions from the module', () => {
    expect(counts).toContain(`'doctorCount', COUNT(*) FROM users WHERE authorized = 1 AND ${accountIsClinicianSql()}`);
    expect(counts).toContain(`'triageCount', COUNT(*) FROM users WHERE authorized = 1 AND ${accountIsTriageSql()}`);
  });

  it('counts a clinician under either word, and an unknown word or NULL as neither', () => {
    expect(byKey(run(counts))).toEqual({
      totalUsers: APPROVED.length,
      newSignups: 2,
      deniedUsers: 1,
      doctorCount: 2,
      triageCount: 1,
      adminUsers: 1,
      // Every account here was made in October 2026.
      lastWeekSignups: 0,
      lastMonthSignups: 0,
    });
    // Approved accounts that are neither: counted in the total only.
    expect(APPROVED.length - 2 - 1).toBe(4);
  });

  it("on today's data: the numbers the query gave before this phase", () => {
    const before = counts
      .replace(accountIsClinicianSql(), `account_type = '${TODAY}'`)
      .replace(accountIsTriageSql(), `account_type = '${TRIAGE}'`);
    expect(before).not.toBe(counts);
    expect(byKey(run(counts, [], dbToday))).toEqual(byKey(run(before, [], dbToday)));
    expect(byKey(run(counts, [], dbToday)).doctorCount).toBe(1);
    expect(byKey(run(before)).doctorCount).toBe(1);
  });
});

// ── Every other local query that reads the word ────────────────────────────────────────────

describe('no other local SQL decides on the word', () => {
  const texts = sourceFiles(SRC).flatMap((full) => {
    const file = path.relative(SRC, full);
    const source = fs.readFileSync(full, 'utf8');
    if (!/account_type|FROM\s+(users|\$\{TABLES\.USERS\})/i.test(source)) return [];
    return sqlTextsIn(file, source, FUNCTIONS).map((sql) => ({ file, sql }));
  });
  const named = texts.filter((t) => /\baccount_type\b/.test(t.sql));
  // `account_type` followed by something that compares it.
  const COMPARES = /\b(?:\w+\.)?account_type\s*(=|!=|<>|<|>|\bIN\b|\bNOT\b|\bLIKE\b|\bIS\b|\bGLOB\b|\bBETWEEN\b)/i;

  it('reads the app: the queries that name the column are found', () => {
    expect(named.length).toBeGreaterThanOrEqual(8);
    expect([...new Set(named.map((t) => t.file))].sort()).toEqual([
      'components/calls/useStaffDirectory.ts',
      'components/patient-chart/RecipientPicker.tsx',
      'hooks/useAnesthesiaCase.ts',
      'hooks/useAvailableSpecialties.ts',
      'hooks/useCareTeamActions.ts',
      'screens/messages/threads/ThreadDetailScreenView.tsx',
      'screens/messages/threads/useThreadDetailViewModel.ts',
      'services/powersync/OfflineAccountSwitcherService.ts',
      // Care Team Conflicts (admin parity M6a): shows each clinician's word, compares nothing.
      'utils/admin/careTeamConflicts.ts',
      // Mission Join Requests: shows the requester's word, compares nothing.
      'utils/admin/missionRequests.ts',
      // Denied Users' account tabs (admin parity follow-up): compare only through the module's
      // two conditions.
      'viewModels/admin/useDeniedUsersViewModel.ts',
      'viewModels/admin/useMissionsManagementViewModel.ts',
      'viewModels/admin/useStatisticsViewModel.ts',
    ]);
  });

  it('a comparison of the column is one of the module\'s two conditions, or the one local write', () => {
    const allowed = [accountIsClinicianSql(), accountIsTriageSql(), 'account_type = ? WHERE id = ?'];
    const left = named
      .map(({ file, sql }) => {
        let rest = oneLine(sql);
        for (const text of allowed) rest = rest.split(text).join('');
        return { file, rest };
      })
      .filter(({ rest }) => COMPARES.test(rest))
      .map(({ file, rest }) => `${file}: ${rest.slice(0, 160)}`);
    expect(left).toEqual([]);
    // The one write stores the word it is handed (a switch of account type), as before.
    expect(sqlNow('services/powersync/OfflineAccountSwitcherService.ts')).toContain(
      'UPDATE users SET account_type = ? WHERE id = ?',
    );
  });

  it('the staff lists hand every approved account back with its word as stored', () => {
    const staffQueries: Array<[file: string, params: unknown[]]> = [
      ['components/calls/useStaffDirectory.ts', ['nobody']],
      ['components/patient-chart/RecipientPicker.tsx', ['nobody']],
      ['hooks/useAnesthesiaCase.ts', []],
    ];
    for (const [file, params] of staffQueries) {
      const sql = sqlNow(file).find((text) => /\baccount_type\b/.test(text) && /FROM users/.test(text))!;
      const rows = run(sql, params);
      expect([file, ids(rows).sort()]).toEqual([file, [...APPROVED].sort()]);
      const wordOf = Object.fromEntries(rows.map((r) => [String(r.id), r.account_type]));
      expect([file, wordOf]).toEqual([
        file,
        { today: TODAY, renamed: RENAMED, triage: TRIAGE, unknown: UNKNOWN_WORD, null: null, empty: '', lower: TODAY.toLowerCase() },
      ]);
    }
  });

  it("the admin's whole-row staff lists do the same", () => {
    const existing = sqlNow('viewModels/admin/useExistingUsersViewModel.ts').find((sql) => /FROM users/.test(sql))!;
    expect(existing).not.toMatch(/account_type/);
    expect(ids(run(existing)).sort()).toEqual([...APPROVED].sort());
  });
});

// ── What TypeScript decides from such a row ────────────────────────────────────────────────

describe("the admin's staff list (useExistingUsersViewModel)", () => {
  it('counts both words as clinicians and shows both under the Clinicians filter', () => {
    const { result } = renderHook(() => useExistingUsersViewModel());
    expect(result.current.users).toHaveLength(APPROVED.length);
    expect(result.current.doctorCount).toBe(2);
    expect(result.current.triageCount).toBe(1);

    act(() => result.current.setAccountTypeFilter(CLINICIAN));
    expect(result.current.filteredUsers.map((u) => u.id).sort()).toEqual(['renamed', 'today']);
    act(() => result.current.setAccountTypeFilter(TRIAGE));
    expect(result.current.filteredUsers.map((u) => u.id)).toEqual(['triage']);
    act(() => result.current.setAccountTypeFilter('All'));
    expect(result.current.filteredUsers).toHaveLength(APPROVED.length);
  });
});

describe('two stored account types compared with each other (utils/accountKind.ts)', () => {
  it('a clinician under one word is the same kind as a clinician under the other', () => {
    expect(sameAccountKind(TODAY, RENAMED)).toBe(true);
    expect(sameAccountKind(RENAMED, TODAY)).toBe(true);
    expect(sameAccountKind(TODAY, TODAY)).toBe(true);
    expect(sameAccountKind(TRIAGE, TRIAGE)).toBe(true);
  });

  it('a clinician and anything else are not, and neither are two unknowns that differ', () => {
    for (const other of [TRIAGE, UNKNOWN_WORD, '', null, undefined, TODAY.toLowerCase()]) {
      expect([other, sameAccountKind(TODAY, other)]).toEqual([other, false]);
      expect([other, sameAccountKind(other, RENAMED)]).toEqual([other, false]);
    }
    expect(sameAccountKind(TRIAGE, UNKNOWN_WORD)).toBe(false);
    expect(sameAccountKind(UNKNOWN_WORD, 'Sailor')).toBe(false);
    expect(sameAccountKind('', '')).toBe(false);
    expect(sameAccountKind(null, null)).toBe(false);
    expect(sameAccountKind(undefined, undefined)).toBe(false);
  });
});

describe('the rules a staff row is asked with', () => {
  it('who may write the anesthesia record: a clinician under either word, nobody else', () => {
    const answers = Object.fromEntries(STAFF.filter((s) => s[2] === 1).map(([id, word]) => [id, canWriteAnesthesia(word)]));
    expect(answers).toEqual({
      today: true,
      renamed: true,
      triage: false,
      unknown: false,
      null: false,
      empty: false,
      lower: false,
    });
  });
});
