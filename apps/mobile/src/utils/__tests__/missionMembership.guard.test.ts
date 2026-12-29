// No phone code reads the old `users.missions` copy (docs/features/programs/README.md PRG9):
// mission membership comes from the synced `team_members` rows (hooks/useMissionMembers.ts,
// utils/missionMembership.ts). The server keeps writing the copy while installed builds still
// read it, and drops it later; new code must not start reading it again.
//
// The test reads every source file of the app and fails for a local query that takes
// `missions` (or every column, `*`) from the `users` table, and for code that parses a
// `missions` field of a row as JSON (how the copy was read).
import fs from 'fs';
import path from 'path';

const MOBILE = path.join(__dirname, '..', '..', '..');
const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', 'assets', 'testing']);
// The phone's local schema still declares the column (installed builds' data has it).
const ALLOWED = new Set([path.join(MOBILE, 'src', 'db', 'powerSyncSchema.ts')]);
// Queries that take every column of users but use no missions field, each with the reason.
const STAR_ALLOWED: Record<string, string> = {
  'src/screens/admin/PowerSyncTestScreen.tsx':
    'the sync test screen lists five pending sign-ups by name, e-mail and account type (db/specialtySql allow list)',
};

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

/** Each place in `source` that reads the old copy, as "line: what". */
export function oldCopyReadsIn(source: string): string[] {
  const hits: string[] = [];
  const lineOf = (index: number) => source.slice(0, index).split('\n').length;
  // A SELECT whose FROM names the users table (by name or through TABLES.USERS).
  // The column list may not run on into another SELECT or FROM (one statement only).
  const select = /SELECT\s+((?:(?!\bSELECT\b|\bFROM\b)[\s\S]){1,600}?)\s+FROM\s+(?:users\b|\$\{\s*TABLES\.USERS\s*\})/gi;
  for (let m = select.exec(source); m; m = select.exec(source)) {
    const columns = m[1];
    if (/(^|[\s,.])missions\b/i.test(columns)) hits.push(`${lineOf(m.index)}: selects users.missions`);
    else if (/(^|[\s,])\*(\s|,|$)/.test(columns)) hits.push(`${lineOf(m.index)}: selects every column of users`);
  }
  const parse = /JSON\.parse\(\s*[\w$.?]*\.missions\b/g;
  for (let m = parse.exec(source); m; m = parse.exec(source)) hits.push(`${lineOf(m.index)}: parses a missions field`);
  return hits;
}

describe('the scanner', () => {
  it('finds the shapes the copy was read with', () => {
    expect(oldCopyReadsIn('q(`SELECT missions FROM ${TABLES.USERS} WHERE id = ?`)')).toEqual(['1: selects users.missions']);
    expect(oldCopyReadsIn("q('SELECT id, first_name, missions, image\\n FROM users WHERE authorized = 1')")).toEqual([
      '1: selects users.missions',
    ]);
    expect(oldCopyReadsIn("q('SELECT * FROM users')")).toEqual(['1: selects every column of users']);
    expect(oldCopyReadsIn('const ids = JSON.parse(user.missions);')).toEqual(['1: parses a missions field']);
  });

  it('leaves the other tables and the new rows alone', () => {
    expect(oldCopyReadsIn("q('SELECT id, name FROM missions')")).toEqual([]);
    expect(oldCopyReadsIn("q('SELECT mission_id, user_id FROM team_members WHERE left_at IS NULL')")).toEqual([]);
    expect(oldCopyReadsIn("q('SELECT id, first_name, authorized FROM users')")).toEqual([]);
    expect(oldCopyReadsIn('const n = data.missions.length; // users.missions')).toEqual([]);
  });
});

describe('no phone code reads users.missions', () => {
  it('every source file', () => {
    const files = [...sourceFiles(path.join(MOBILE, 'src')), path.join(MOBILE, 'App.tsx')].filter((f) => !ALLOWED.has(f));
    expect(files.length).toBeGreaterThan(100);
    const found: string[] = [];
    for (const file of files) {
      const rel = path.relative(MOBILE, file);
      for (const hit of oldCopyReadsIn(fs.readFileSync(file, 'utf8'))) {
        if (STAR_ALLOWED[rel] && hit.endsWith('selects every column of users')) continue;
        found.push(`${rel}:${hit}`);
      }
    }
    expect(found).toEqual([]);
  });
});
