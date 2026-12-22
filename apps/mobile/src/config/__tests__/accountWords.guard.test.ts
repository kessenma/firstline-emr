// The stored account words are written in one file (plan docs/features/specialties-and-demo-entry,
// "The one risk" and phase G7): packages/shared/src/user/accountTypes.ts. Phone code asks
// isClinician() or isTriage(), writes CLINICIAN or TRIAGE, types with StoredAccountType, and
// takes SQL conditions from src/db/accountTypeSql.ts. This test reads every TypeScript file of
// the phone app, tests included, and fails when one spells a stored word itself and is not on
// the list in src/testing/accountWords.allow.ts, which gives each exception a reason and an
// exact count. It stands beside the guard for the word people read
// (clinicianWord.guard.test.ts) and is the phone's half of apps/web/lib/accountWords.guard.test.ts.
//
// Why: the cutover renames the stored word for a clinician. A comparison left on the old word
// would find no clinician: no prescribing, no anesthesia record, an empty staff picker. With
// one file to change, none can be left.
//
// What the scan finds, and what it cannot see, is in src/testing/accountWordScan.ts.
import fs from 'fs';
import path from 'path';
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from '@firstline/shared/user';
import { ALLOWED_ACCOUNT_WORDS } from '../../testing/accountWords.allow';
import {
  DOCTOR_WORD,
  SCANNED_WORDS,
  accountWordsIn,
  type AccountWordFinding,
} from '../../testing/accountWordScan';

const MOBILE = path.join(__dirname, '..', '..', '..');
const ROOT = path.join(MOBILE, '..', '..');
const SKIP_DIRS = new Set(['node_modules', '__mocks__', 'assets', 'ios', 'android', 'vendor', 'build', 'dist', 'coverage']);

function sourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const FILES = [
  ...sourceFiles(path.join(MOBILE, 'src')),
  ...sourceFiles(path.join(MOBILE, '__tests__')),
  path.join(MOBILE, 'App.tsx'),
].map((full) => ({ rel: path.relative(ROOT, full), full }));

function allFindings(): AccountWordFinding[] {
  const out: AccountWordFinding[] = [];
  for (const { rel, full } of FILES) {
    const source = fs.readFileSync(full, 'utf8');
    if (!/doctor|clinician|triage|fromCharCode|atob/i.test(source)) continue;
    out.push(...accountWordsIn(rel, source));
  }
  return out;
}

const keyOf = (f: { file: string; word: string; kind: string }) => `${f.file} | ${f.word} | ${f.kind}`;

describe('how the scan reads code', () => {
  const of = (code: string, file = 'x.tsx') => accountWordsIn(file, code).map((f) => `${f.word} ${f.kind}`);
  const D = DOCTOR_WORD;
  const T = TRIAGE;

  it('the word as a whole value or type, in any quotes', () => {
    expect(of(`if (u.accountType === "${D}") {}`)).toEqual([`${D} literal`]);
    expect(of(`const a = ['${D}', '${T}'] as const;`)).toEqual([`${D} literal`, `${T} literal`]);
    expect(of(`export const W = '${D}' as const; const v = ("${D}");`)).toEqual([`${D} literal`, `${D} literal`]);
    expect(of('const a = `' + D + '`;')).toEqual([`${D} literal`]);
    expect(of(`type A = "${D}" | "${T}";`)).toEqual([`${D} literal`, `${T} literal`]);
    expect(of(`const x = <RoleIcon accountType="${D}" />;`)).toEqual([`${D} literal`]);
    expect(of(`switch (t) { case "${D}": break; }`)).toEqual([`${D} literal`]);
    expect(of(`const ok = ['${D}', 'Evac'].includes(body.accountType);`)).toEqual([`${D} literal`]);
  });

  it('the word put together from written parts', () => {
    const [a, b] = [D.slice(0, 3), D.slice(3)];
    expect(of(`const w = "${a}" + "${b}";`)).toEqual([`${D} built`]);
    expect(of('const w = `' + a + '${"' + b + '"}`;')).toEqual([`${D} built`]);
    expect(of(`const w = ["${a}", "${b}"].join("");`)).toEqual([`${D} built`]);
    expect(of(`const w = ("${a}" as string) + \`${b}\`;`)).toEqual([`${D} built`]);
    expect(of(`const w = "${a}".concat("${b}");`)).toEqual([`${D} built`]);
    expect(of(`const w = "${D[0]}" + "${D.slice(1).toUpperCase()}".toLowerCase();`)).toEqual([`${D} built`]);
    expect(of(`const w = " ${D} ".trim();`)).toEqual([`${D} built`]);
    expect(of(`const w = String.fromCharCode(${[...D].map((c) => c.charCodeAt(0)).join(', ')});`)).toEqual([`${D} built`]);
    expect(of(`const w = atob("${Buffer.from(D).toString('base64')}");`)).toEqual([`${D} built`]);
    expect(of(`const w = "x${D}".slice(1);`)).toEqual([`${D} built`]);
    expect(of(`if (t === "${a}" + "${b}") {}`)).toEqual([`${D} built`]);
  });

  it('the word as a name', () => {
    expect(of(`const m = { ${D}: 1, ${T}: 2 };`)).toEqual([`${D} name`, `${T} name`]);
    expect(of(`const m = { "${D}": 1 };`)).toEqual([`${D} literal`]);
    expect(of(`const n = words.${D};`)).toEqual([`${D} name`]);
    expect(of(`const n = words["${D}"];`)).toEqual([`${D} literal`]);
    expect(of(`enum E { ${D}, Other }`)).toEqual([`${D} name`]);
    expect(of(`interface I { ${D}: string }`)).toEqual([`${D} name`]);
    expect(of(`const { ${D}: d } = words;`)).toEqual([`${D} name`]);
  });

  it('the word in quotes inside a longer text (local SQL), and in a pattern', () => {
    expect(of('db.getAll(`SELECT id FROM users WHERE account_type = \'' + D + '\' AND authorized = 1`);')).toEqual([`${D} quoted`]);
    expect(of(`const q = "SELECT 1 FROM users WHERE account_type IN ('${D}', 'Other')";`)).toEqual([`${D} quoted`]);
    expect(of('const q = `SELECT 1 FROM ${TABLES.USERS} WHERE account_type = \'' + D + '\' AND id = ${id}`;')).toEqual([`${D} quoted`]);
    expect(of(`const j = '{"accountType":"${D}"}';`)).toEqual([`${D} quoted`]);
    expect(of(`const r = /^(${D}|Other)$/;`)).toEqual([`${D} pattern`]);
  });

  it('another capitalisation compared with an account type', () => {
    expect(of(`if (data.user.accountType === "doctor") {}`)).toEqual([`${D} lowered`]);
    expect(of(`if ("CLINICIAN" !== row.account_type) {}`)).toEqual([`${D} lowered`]);
    expect(of(`if (userType == "${D}".toLowerCase()) {}`)).toEqual([`${D} lowered`]);
    expect(of(`if (row.account_type.toLowerCase() === "clinician") {}`)).toEqual([`${D} lowered`]);
    // The same word compared with something else is another matter (a speaker, a demo role).
    expect(of(`if (segment.speaker === "doctor") {}`)).toEqual([]);
    expect(of(`if (role === "doctor") {}`)).toEqual([]);
  });

  it('what is not the stored word', () => {
    expect(of(`// "${D}" in a comment\nconst isDoctor = true; type X = DoctorSpecialtyList;`)).toEqual([]);
    expect(of(`const t = "${D} Information"; const u = "${D}s"; const v = "All ${D}s";`)).toEqual([]);
    expect(of(`const t = <Text>${D}</Text>;`)).toEqual([]);
    expect(of(`import x from "./${D}"; export * from "${D}";`)).toEqual([]);
    expect(of(`const role = "doctor"; const key = "triage"; const c = "Clinician";`)).toEqual([]);
    expect(of(`const a = isClinician(x) ? CLINICIAN : TRIAGE;`)).toEqual([]);
    expect(of(`const w = "${D.slice(0, 3)}" + suffix;`)).toEqual([]);
    // The module's way of building SQL holds no word.
    expect(of('const q = `SELECT 1 FROM users WHERE ${accountIsClinicianSql()} AND authorized = 1`;')).toEqual([]);
    expect(of("const q = `account_type = '${CLINICIAN}'`;")).toEqual([]);
  });

  it('in a test file the other word may be written as data; this one may not', () => {
    expect(of(`const u = { accountType: "${T}" };`, 'x.test.ts')).toEqual([]);
    expect(of(`const u = { accountType: "${T}" };`, 'src/a/__tests__/x.ts')).toEqual([]);
    expect(of(`const u = { accountType: "${D}" };`, 'x.test.ts')).toEqual([`${D} literal`]);
    expect(of(`const u = { accountType: "${T}" };`, 'x.ts')).toEqual([`${T} literal`]);
  });
});

describe('no phone file spells a stored account word', () => {
  const findings = allFindings();
  const found = new Map<string, AccountWordFinding[]>();
  for (const f of findings) found.set(keyOf(f), [...(found.get(keyOf(f)) ?? []), f]);

  it('reads the app, tests included (a scan of nothing would pass)', () => {
    expect(FILES.length).toBeGreaterThan(800);
    expect(FILES.some((f) => f.rel.includes('/__tests__/'))).toBe(true);
    expect(FILES.some((f) => f.rel === 'apps/mobile/App.tsx')).toBe(true);
    // The words come from the helper: the scan looks for what the helper holds.
    expect(CLINICIAN_WORDS).toContain(CLINICIAN);
    expect(SCANNED_WORDS).toEqual([CLINICIAN_WORDS[0], TRIAGE]);
  });

  it('no file spells a stored word, outside the list of exceptions', () => {
    const listed = new Set(ALLOWED_ACCOUNT_WORDS.map(keyOf));
    const unexpected = findings
      .filter((f) => !listed.has(keyOf(f)))
      .map((f) => `${f.file}:${f.line}  [${f.word} ${f.kind}]  ${f.text}`);
    expect(unexpected).toEqual([]);
  });

  it('the one SQL module and the session code hold no word of their own', () => {
    for (const file of [
      'apps/mobile/src/db/accountTypeSql.ts',
      'apps/mobile/src/utils/sessionUser.ts',
      'apps/mobile/src/utils/accountKind.ts',
    ]) {
      expect([file, findings.filter((f) => f.file === file)]).toEqual([file, []]);
      expect(fs.existsSync(path.join(ROOT, file))).toBe(true);
    }
  });

  it('every exception is there exactly as often as the list says (remove what is gone)', () => {
    const wrong = ALLOWED_ACCOUNT_WORDS.filter((a) => (found.get(keyOf(a))?.length ?? 0) !== a.count).map(
      (a) => `${keyOf(a)}: the list says ${a.count}, found ${found.get(keyOf(a))?.length ?? 0}`,
    );
    expect(wrong).toEqual([]);
  });

  it('every exception says why, and is listed once', () => {
    const seen = new Set<string>();
    for (const a of ALLOWED_ACCOUNT_WORDS) {
      expect(a.why.length).toBeGreaterThan(20);
      expect(a.count).toBeGreaterThan(0);
      expect(SCANNED_WORDS).toContain(a.word);
      expect(seen.has(keyOf(a))).toBe(false);
      seen.add(keyOf(a));
    }
  });

  it('no source file holds the clinician word as an exception: only texts, a scanner and tests do', () => {
    const inSource = ALLOWED_ACCOUNT_WORDS.filter(
      (a) => a.word === DOCTOR_WORD && !a.file.includes('/__tests__/') && !a.file.includes('/testing/'),
    );
    expect(inSource).toEqual([]);
  });

  it('it bites: one comparison added to a real file is found', () => {
    const file = 'apps/mobile/src/hooks/useChartAccess.ts';
    const real = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(accountWordsIn(file, real)).toEqual([]);
    const literal = `${real}\nexport const leftBehind = (t: string) => t !== '${DOCTOR_WORD}';\n`;
    expect(accountWordsIn(file, literal).map((f) => `${f.word} ${f.kind}`)).toEqual([`${DOCTOR_WORD} literal`]);
    const hidden = `${real}\nexport const leftBehind = (t: string) => t !== '${DOCTOR_WORD.slice(0, 2)}' + '${DOCTOR_WORD.slice(2)}';\n`;
    expect(accountWordsIn(file, hidden).map((f) => `${f.word} ${f.kind}`)).toEqual([`${DOCTOR_WORD} built`]);
    const sql = `${real}\nexport const leftBehindSql = "SELECT id FROM users WHERE account_type = '${DOCTOR_WORD}'";\n`;
    expect(accountWordsIn(file, sql).map((f) => `${f.word} ${f.kind}`)).toEqual([`${DOCTOR_WORD} quoted`]);
  });
});
