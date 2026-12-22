// People read "Clinician" in the phone app where they used to read "Doctor" (plan
// docs/features/specialties-and-demo-entry, D9 and phase W2; the web's half is
// apps/web/lib/clinicianWord.guard.test.ts). This test reads every source file of the app and
// fails for:
//   1. a text people read that says "doctor" and is not on the list in
//      src/testing/clinicianWord.allow.ts, which names each exception with its reason;
//   2. a place that prints an account type as it is stored (`{user.accountType}`) instead of
//      through accountTypeWord() or a role's label.
// What counts as a text, and what is left alone, is in src/testing/clinicianWordScan.ts.
//
// A new string that says "doctor": use "clinician" if it names the kind of account or of
// staff, also when a patient reads it. If it means a physician as such (a licence, a
// qualification) or is a stored or sent value the scanner can't tell, add it to the list with
// the reason. "Dr" before a name is not looked at.
import fs from 'fs';
import path from 'path';
import {
  ALLOWED_DOCTOR_TEXTS,
  ALLOWED_RAW_ACCOUNT_TYPES,
  type AllowedDoctorText,
} from '../../testing/clinicianWord.allow';
import { WORD, findingsIn, rawAccountTypesIn, type Finding } from '../../testing/clinicianWordScan';

const MOBILE = path.join(__dirname, '..', '..', '..');
const ROOT = path.join(MOBILE, '..', '..');
const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', 'assets']);
// The scanner and its list quote the word to do their work.
const SKIP_FILES = new Set(['apps/mobile/src/testing/clinicianWordScan.ts', 'apps/mobile/src/testing/clinicianWord.allow.ts']);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const FILES = [...sourceFiles(path.join(MOBILE, 'src')), path.join(MOBILE, 'App.tsx')]
  .map((full) => ({ rel: path.relative(ROOT, full), source: fs.readFileSync(full, 'utf8') }))
  .filter((f) => !SKIP_FILES.has(f.rel));

/** One word on the list must be the whole text; a longer entry may be a part of it. */
const matches = (a: AllowedDoctorText, f: Finding) =>
  a.file === f.file && (/\s/.test(a.text) ? f.text.includes(a.text) : f.text === a.text);
const show = (f: Finding) => `${f.file}:${f.line}  ${f.text.slice(0, 120)}`;

describe('the phone says Clinician, not Doctor', () => {
  const words = FILES.filter((f) => /doctor/i.test(f.source)).flatMap((f) => findingsIn(f.rel, f.source));
  const raw = FILES.flatMap((f) => rawAccountTypesIn(f.rel, f.source));

  it('reads the app (a scan of nothing would pass)', () => {
    expect(FILES.length).toBeGreaterThan(400);
  });

  it('no text people read says doctor, outside the list of exceptions', () => {
    expect(words.filter((f) => !ALLOWED_DOCTOR_TEXTS.some((a) => matches(a, f))).map(show)).toEqual([]);
  });

  it('no screen prints an account type as it is stored', () => {
    expect(raw.filter((f) => !ALLOWED_RAW_ACCOUNT_TYPES.some((a) => matches(a, f))).map(show)).toEqual([]);
  });

  it('every exception on the lists still exists (remove the ones that are gone)', () => {
    const gone = [
      ...ALLOWED_DOCTOR_TEXTS.filter((a) => !words.some((f) => matches(a, f))),
      ...ALLOWED_RAW_ACCOUNT_TYPES.filter((a) => !raw.some((f) => matches(a, f))),
    ].map((a) => `${a.file}  ${a.text}`);
    expect(gone).toEqual([]);
  });

  it('every exception says why, and is listed once', () => {
    const seen = new Set<string>();
    for (const a of [...ALLOWED_DOCTOR_TEXTS, ...ALLOWED_RAW_ACCOUNT_TYPES]) {
      expect(a.why.length).toBeGreaterThan(10);
      const key = `${a.file}|${a.text}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    for (const a of ALLOWED_DOCTOR_TEXTS) expect(WORD.test(a.text)).toBe(true);
  });

  it('the scanner sees texts and leaves code values alone', () => {
    const of = (code: string) => findingsIn('x.tsx', code).map((f) => f.text);
    // Texts people read.
    expect(of('const m = "Only doctors can do this.";')).toEqual(['Only doctors can do this.']);
    expect(of('const m = `Sent to ${n} doctors for ${s}`;')).toEqual(['Sent to ${} doctors for ${}']);
    expect(of('const x = <Text>Ask a doctor</Text>;')).toEqual(['Ask a doctor']);
    expect(of('const x = <Row label="Doctor" />;')).toEqual(['Doctor']);
    expect(of("const t = { label: 'Doctors' };")).toEqual(['Doctors']);
    expect(of("Alert.alert('No Doctors Available', 'Try later');")).toEqual(['No Doctors Available']);
    // Stored values, role words, routes, addresses, logs, types, local queries.
    expect(of('if (u.accountType === "Doctor") {}')).toEqual([]);
    expect(of('const types = ["Doctor", "Triage"] as const;')).toEqual([]);
    expect(of('const x = <RoleIcon accountType="Doctor" />;')).toEqual([]);
    expect(of("const o = { accountType: 'Doctor', description: 'x' };")).toEqual([]);
    expect(of("enter('doctor'); const s: 'doctor' | 'patient' = 'doctor';")).toEqual([]);
    expect(of('fetch(`/api/patient/${id}/notes/doctor-notes`);')).toEqual([]);
    expect(of('const p = "doctor@example.com";')).toEqual([]);
    expect(of('console.error("Failed to add doctor note:", e);')).toEqual([]);
    expect(of("db.getAll(`SELECT doctor_specialty FROM users WHERE account_type = 'Doctor' AND authorized = 1`);")).toEqual([]);
    // An example address is left alone, except as the hint shown in a field.
    expect(of('const x = <Input placeholder="doctor@example.com" />;')).toEqual(['doctor@example.com']);
    expect(of('const x = <Input placeholder="name@example.com" value="doctor@example.com" />;')).toEqual([]);
    // Not a query: the word in quotes inside a sentence is still a text.
    expect(of('const m = "Tap \'Doctor\' to go on";')).toEqual(["Tap 'Doctor' to go on"]);
  });

  it('the scanner sees an account type printed as stored, and not one given through its word', () => {
    const of = (code: string) => rawAccountTypesIn('x.tsx', code).map((f) => f.text);
    expect(of('const x = <Text>{user.accountType}</Text>;')).toEqual(['user.accountType']);
    expect(of('const x = <Text>{row.account_type} · {when}</Text>;')).toEqual(['row.account_type']);
    expect(of("const x = <Text>{user?.accountType || 'Medical'} Portal</Text>;")).toEqual(["user?.accountType || 'Medical'"]);
    expect(of('const x = <Row label={user.accountType} />;')).toEqual(['user.accountType']);
    expect(of('const m = `Changed to ${newType}.`;')).toEqual(['`Changed to ${newType}.`']);
    expect(of("const x = <Text>({[c.editorAccountType, c.role].filter(Boolean).join(' / ')})</Text>;")).toEqual([
      "[c.editorAccountType, c.role].filter(Boolean).join(' / ')",
    ]);
    expect(of("const x = (['Doctor', 'Triage'] as const).map(type => <Text key={type}>{type}</Text>);")).toEqual(['type']);
    expect(of('const x = STORED_ACCOUNT_TYPES.map(type => <Pill accessibilityLabel={type} />);')).toEqual(['type']);
    // Through the word, as a prop that is not text, as a condition, in a log, in a query.
    expect(of('const x = <Text>{accountTypeWord(user.accountType)}</Text>;')).toEqual([]);
    expect(of('const x = <RoleIcon accountType={user.accountType} />;')).toEqual([]);
    expect(of('const x = <View>{user.accountType && <Badge />}</View>;')).toEqual([]);
    expect(of('console.log(`type ${user.accountType}`);')).toEqual([]);
    expect(of('db.execute(`UPDATE users SET account_type = ${accountType} WHERE id = ?`);')).toEqual([]);
    expect(of("const x = (['Doctor', 'Triage'] as const).map(type => <Text key={type}>{accountTypeWord(type)}</Text>);")).toEqual([]);
  });
});
