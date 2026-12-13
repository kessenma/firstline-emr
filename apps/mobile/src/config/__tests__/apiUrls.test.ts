// Every URL the phone builds on getApiUrl() must not repeat /api (its base already ends in /api,
// so '/api/x' requests /api/api/x, 404) and must name a route the web server has.
import * as fs from 'fs';
import * as path from 'path';
import { webRouteExists } from '../../testing/webRoutes';

const SRC = path.resolve(__dirname, '../..');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      return e.name === '__tests__' || e.name === 'testing' ? [] : sourceFiles(p);
    }
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

interface ApiUrlUse {
  file: string;
  line: number;
  path: string; // as written, relative to getApiUrl()'s base
}

/**
 * Literal paths appended to getApiUrl(): `getApiUrl('/x')`, `${getApiUrl()}/x`, and
 * `${v}/x` where `const v = getApiUrl()` in the same file. Template parts become `[param]`.
 */
function findApiUrlUses(file: string, text: string): ApiUrlUse[] {
  const uses: ApiUrlUse[] = [];
  const lineOf = (i: number) => text.slice(0, i).split('\n').length;
  const clean = (p: string) => p.replace(/\$\{[^}]*\}/g, '[param]').split('?')[0];
  const add = (i: number, p: string) =>
    uses.push({ file: path.relative(SRC, file), line: lineOf(i), path: clean(p) });

  for (const m of text.matchAll(/getApiUrl\(\s*['"`]([^'"`]+)['"`]/g)) add(m.index!, m[1]);
  for (const m of text.matchAll(/\$\{getApiUrl\(\)\}(\/[^`'"\s]*)/g)) add(m.index!, m[1]);
  const vars = [...text.matchAll(/(?:const|let)\s+(\w+)\s*=\s*getApiUrl\(\)/g)].map((m) => m[1]);
  for (const v of new Set(vars)) {
    for (const m of text.matchAll(new RegExp(`\\$\\{${v}\\}(\\/[^\`'"\\s]*)`, 'g'))) {
      add(m.index!, m[1]);
    }
  }
  return uses;
}

const uses = sourceFiles(SRC).flatMap((f) => findApiUrlUses(f, fs.readFileSync(f, 'utf8')));

// Files whose calls name routes the server doesn't have, left as they are on purpose:
// - Patient Intake / Clear Test Data admin sections: the web has other routes
//   (/admin/GET|POST/patient-intake, /admin/patients/search|delete); a decision is pending.
// - screens/patient-detail: an old patient screen nothing navigates to (PatientDetailScreen).
const KNOWN_GAPS = [
  'viewModels/admin/usePatientIntakeViewModel.ts',
  'viewModels/admin/useClearTestDataViewModel.ts',
  'screens/patient-detail/usePatientDetailViewModel.ts',
];

describe('URLs built on getApiUrl()', () => {
  it('finds the phone API calls (sanity check of the scanner)', () => {
    expect(uses.length).toBeGreaterThan(20);
  });

  it('never repeat /api', () => {
    const doubled = uses.filter((u) => /^\/api(\/|$)/.test(u.path));
    expect(doubled.map((u) => `${u.file}:${u.line} ${u.path}`)).toEqual([]);
  });

  it('backup section URLs name routes the web server has', () => {
    const backup = uses.filter((u) => u.file.endsWith('useBackupViewModel.ts'));
    expect(backup.length).toBe(4);
    const missing = backup.filter((u) => !webRouteExists(`/api${u.path}`));
    expect(missing.map((u) => `${u.file}:${u.line} ${u.path}`)).toEqual([]);
  });

  it('every other URL names a route the web server has, apart from the known gaps', () => {
    const missing = uses.filter(
      (u) =>
        !u.path.startsWith('[param]') && // path built entirely at run time
        !KNOWN_GAPS.some((gap) => u.file.endsWith(gap)) &&
        !webRouteExists(`/api${u.path}`),
    );
    expect(missing.map((u) => `${u.file}:${u.line} ${u.path}`)).toEqual([]);
  });

  it('known gaps are still gaps (remove an entry once its calls are fixed)', () => {
    for (const gap of KNOWN_GAPS) {
      const inFile = uses.filter((u) => u.file.endsWith(gap));
      expect(inFile.some((u) => !webRouteExists(`/api${u.path}`))).toBe(true);
    }
  });

  it('scanner reads all three forms', () => {
    const text = [
      "fetch(getApiUrl('/api/a'))",
      'fetch(`${getApiUrl()}/b/${id}`)',
      'const apiUrl = getApiUrl();',
      'axios.get(`${apiUrl}/api/c?x=1`)',
    ].join('\n');
    expect(findApiUrlUses(path.join(SRC, 'x.ts'), text).map((u) => u.path)).toEqual([
      '/api/a',
      '/b/[param]',
      '/api/c',
    ]);
  });
});
