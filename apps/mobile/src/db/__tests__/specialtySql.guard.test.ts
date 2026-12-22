// Only src/db/specialtySql.ts names the three specialty columns in the phone's local SQL
// (`users.doctor_specialty`, `patients.specialties`, `patient_list.specialties`): the cutover
// replaces them with four tables and must change that one file (plan
// docs/features/specialties-and-demo-entry, phase G6). This test reads every source file of the
// app, the way the "Clinician" guard does, and fails for:
//   1. SQL text that names one of the columns;
//   2. a `SELECT *` over `users`, `patients` or `patient_list` (it takes the column without
//      naming it);
//   3. a direct import of the shared list builders, whose SQL names the column;
//   4. the column's name as a value (a list of columns, the local schema);
// unless the place is on the list in src/testing/specialtySql.allow.ts, which names each
// exception with its reason. What counts, and what the scanner cannot see, is in
// src/testing/specialtySqlScan.ts.
//
// A new query that needs a row's specialties: take the column, the select list or the filter
// from src/db/specialtySql.ts.
import fs from 'fs';
import path from 'path';
import { ALLOWED_SPECIALTY_SQL, type AllowedSpecialtySql } from '../../testing/specialtySql.allow';
import {
  specialtySqlIn,
  sqlTextsIn,
  takesWholeSpecialtyRow,
  type SpecialtySqlFinding,
} from '../../testing/specialtySqlScan';

const MOBILE = path.join(__dirname, '..', '..', '..');
const ROOT = path.join(MOBILE, '..', '..');
const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', 'assets']);
const MODULE = 'apps/mobile/src/db/specialtySql.ts';
// The module, and the scanner and its list, which quote the names to do their work.
const SKIP_FILES = new Set([
  MODULE,
  'apps/mobile/src/testing/specialtySqlScan.ts',
  'apps/mobile/src/testing/specialtySql.allow.ts',
]);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const ALL = [...sourceFiles(path.join(MOBILE, 'src')), path.join(MOBILE, 'App.tsx')].map((full) => ({
  rel: path.relative(ROOT, full),
  source: fs.readFileSync(full, 'utf8'),
}));
const FILES = ALL.filter((f) => !SKIP_FILES.has(f.rel));

const matches = (a: AllowedSpecialtySql, f: SpecialtySqlFinding) =>
  a.file === f.file && a.kind === f.kind && f.text.includes(a.text);
const show = (f: SpecialtySqlFinding) => `${f.kind}  ${f.file}:${f.line}  ${f.text.slice(0, 120)}`;

describe('only db/specialtySql.ts names the specialty columns in local SQL', () => {
  const findings = FILES.flatMap((f) => specialtySqlIn(f.rel, f.source));

  it('reads the app (a scan of nothing would pass)', () => {
    expect(FILES.length).toBeGreaterThan(400);
    // And it sees the module itself naming them, so the scanner is not blind.
    const own = ALL.find((f) => f.rel === MODULE)!;
    const kinds = new Set(specialtySqlIn(own.rel, own.source).map((f) => f.kind));
    expect([...kinds].sort()).toEqual(['column', 'list-builder', 'name']);
  });

  it('no other file names a specialty column, takes whole rows or builds the list itself', () => {
    expect(findings.filter((f) => !ALLOWED_SPECIALTY_SQL.some((a) => matches(a, f))).map(show)).toEqual([]);
  });

  it('every exception on the list still exists (remove the ones that are gone)', () => {
    const gone = ALLOWED_SPECIALTY_SQL.filter((a) => !findings.some((f) => matches(a, f))).map(
      (a) => `${a.kind}  ${a.file}  ${a.text}`,
    );
    expect(gone).toEqual([]);
  });

  it('every exception says why, is listed once and matches one place', () => {
    const seen = new Set<string>();
    for (const a of ALLOWED_SPECIALTY_SQL) {
      expect(a.why.length).toBeGreaterThan(20);
      const key = `${a.file}|${a.kind}|${a.text}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(`${key}: ${findings.filter((f) => matches(a, f)).length}`).toBe(`${key}: 1`);
    }
  });

  it('the builders nothing calls are still called by nothing', () => {
    // Three entries on the list say "nothing calls it". If something starts to, the entry is
    // wrong and the query needs the module's select list.
    const names = ['buildGetPatientByIdQuery', 'buildGetPatientsByStatusQuery', 'buildSearchPatientsQuery'];
    for (const name of names) {
      const users = ALL.filter(
        (f) => !/src\/db\/(helpers|index)\.ts$/.test(f.rel) && new RegExp(`\\b${name}\\b`).test(f.source),
      ).map((f) => f.rel);
      expect(`${name}: ${users.join(', ')}`).toBe(`${name}: `);
    }
  });

  describe('the scanner', () => {
    const of = (code: string) => specialtySqlIn('x.tsx', code).map((f) => `${f.kind}: ${f.text}`);

    it('sees a column named in SQL, in a whole query or a piece of one', () => {
      expect(of("const q = 'SELECT doctor_specialty FROM users WHERE authorized = 1';")).toEqual([
        'column: SELECT doctor_specialty FROM users WHERE authorized = 1',
      ]);
      expect(of("conditions.push('p.specialties LIKE ?');")).toEqual(['column: p.specialties LIKE ?']);
      expect(of('const q = `SELECT id, specialties FROM ${TABLES.PATIENT_LIST} WHERE id = ?`;')).toEqual([
        'column: SELECT id, specialties FROM patient_list WHERE id = ?',
      ]);
      expect(of('const q = `UPDATE patients SET specialties = ? WHERE id = ?`;')).toEqual([
        'column: UPDATE patients SET specialties = ? WHERE id = ?',
      ]);
      expect(of('const s = `${alias}.doctor_specialty`;')).toEqual(['column: ${}.doctor_specialty']);
      // A template inside a template is read too.
      expect(of('const q = `SELECT 1 WHERE ${on ? `specialties LIKE ?` : "1"}`;')).toEqual([
        'column: specialties LIKE ?',
      ]);
    });

    it('sees whole rows taken from the three tables', () => {
      expect(of("const q = 'SELECT * FROM users WHERE id = ?';")).toEqual(['star: SELECT * FROM users WHERE id = ?']);
      expect(of('const q = `SELECT * FROM ${TABLES.PATIENTS} WHERE id = ?`;')).toEqual([
        'star: SELECT * FROM patients WHERE id = ?',
      ]);
      expect(of('const q = `SELECT n.id, u.* FROM notes n LEFT JOIN ${TABLES.USERS} u ON u.id = n.author_id`;')).toEqual([
        'star: SELECT n.id, u.* FROM notes n LEFT JOIN users u ON u.id = n.author_id',
      ]);
      expect(takesWholeSpecialtyRow('SELECT p.* FROM patient_list AS p')).toBe(true);
      expect(takesWholeSpecialtyRow('SELECT id, * FROM patients')).toBe(true);
      // Another table's whole rows, a count, named columns.
      expect(of('const q = `SELECT n.* FROM notes n LEFT JOIN ${TABLES.USERS} u ON u.id = n.author_id`;')).toEqual([]);
      expect(of("const q = 'SELECT COUNT(*) as count FROM users';")).toEqual([]);
      expect(of('const q = `SELECT * FROM ${TABLES.NOTES} WHERE patient_id = ?`;')).toEqual([]);
      expect(of("const q = 'SELECT id, first_name FROM patients WHERE id = ?';")).toEqual([]);
    });

    it("sees the shared list builders imported, and the column's name as a value", () => {
      expect(of("import { patientListRowsSql, PATIENT_LIST_COLUMNS } from '@firstline/shared/patient-dashboard';")).toEqual([
        'list-builder: patientListRowsSql',
      ]);
      expect(of("import { patientListSelectSql as select } from '@firstline/shared/patient-dashboard';")).toEqual([
        'list-builder: patientListSelectSql',
      ]);
      expect(of("const JSON_COLUMNS = { patients: ['phone', 'specialties'] };")).toEqual(['name: patients: specialties']);
      expect(of('const users = new Table({ doctor_specialty: column.text, email: column.text });')).toEqual([
        'name: users.doctor_specialty',
      ]);
    });

    it('leaves screen texts, the model field, types, logs and other columns alone', () => {
      expect(of('const x = <Input placeholder="Select specialties" />;')).toEqual([]);
      expect(of("const t = 'Top 5 Clinician Specialties';")).toEqual([]);
      expect(of('const item = { specialties: full.specialties, careTeam: [] };')).toEqual([]);
      expect(of("type K = 'specialties' | 'careTeam'; const k: Pick<P, 'specialties'> = p;")).toEqual([]);
      expect(of('console.log("specialties LIKE ? took", ms);')).toEqual([]);
      expect(of("const q = 'SELECT has_specialty_without_doctors FROM patient_list WHERE id = ?';")).toEqual([]);
      expect(of('const row = { doctorSpecialty: parse(row.doctor_specialty) };')).toEqual([]);
    });

    it('gives the SQL as it runs, with the calls to the module filled in', () => {
      const functions = {
        column: (alias?: string) => (alias ? `${alias}.c` : 'c'),
        whole: (leading: string[] = []) => `SELECT ${[...leading, 'c'].join(', ')} FROM t`,
      };
      const code = [
        'const a = `SELECT id,',
        '   ${column()} FROM ${TABLES.USERS} WHERE id = ?`;',
        "const b = `SELECT ${column('u')} FROM ${TABLES.NOTES} n WHERE ${where}`;",
        "const c = whole(['x', 'y']);",
        'const d = whole(names);',
        "const e = 'not a query';",
      ].join('\n');
      expect(sqlTextsIn('x.ts', code, functions)).toEqual([
        'SELECT id, c FROM users WHERE id = ?',
        'SELECT u.c FROM ${TABLES.NOTES} n WHERE ${}',
        'SELECT x, y, c FROM t',
      ]);
    });
  });
});
