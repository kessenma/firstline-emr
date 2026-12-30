// Every API path the phone names must exist on the web server, with the method the phone
// uses, and paths built on getApiUrl() must not repeat /api (its base already ends in /api,
// so '/api/x' requests /api/api/x, 404).
//
// The wide scan (@firstline/shared/api-scan) reads every string and template literal: paths
// holding /api/ (`${getBaseUrl()}/api/x`, apiClient.post('/api/x')) and paths starting with
// one of the server's top-level API folders (getApiUrl('/x'), adminApi.request('/admin/...'),
// request('POST', '/staff-bot/x')). It fails for a call to a route that doesn't exist and
// for a method the code names that the route doesn't export (edge audit API-23).
import * as fs from 'fs';
import * as path from 'path';
import { scanApiCalls, type ApiCall } from '@firstline/shared/api-scan';
import { webApiTopFolders, webRouteExists, webRouteTable } from '../../testing/webRoutes';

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

const files = sourceFiles(SRC).map((f) => ({ file: path.relative(SRC, f), text: fs.readFileSync(f, 'utf8') }));
const uses = files.flatMap(({ file, text }) => findApiUrlUses(path.join(SRC, file), text));

const routes = webRouteTable();
const topFolders = webApiTopFolders(routes);
const calls: (ApiCall & { file: string })[] = files.flatMap(({ file, text }) =>
  scanApiCalls(text, routes, { relativeTopFolders: topFolders }).map((c) => ({ ...c, file })),
);

// Literals the scan reads as API paths that aren't calls. Each needs its reason; an entry
// that no longer matches anything fails the last test, so the list can't go stale.
const NOT_CALLS: { file: string; path: string; why: string }[] = [
  { file: 'utils/notifications/target.ts', path: '/api/admin?section=${…}', why: "a notice's web page link (/admin?section=...), opened in the browser" },
  { file: 'components/notification-sheets/NotificationSheetHost.tsx', path: '/api/messages/${…}', why: "a web path (/messages/<thread>) handed to the notice router, which opens that thread on the phone" },
  { file: 'utils/setupChecklist.ts', path: '/api/admin', why: "the server's web admin page, opened in the browser" },
  { file: 'utils/admin/webOnlyParts.ts', path: '/api/admin', why: "the server's web admin page, opened in the browser (D5 rows)" },
  { file: 'services/powersync/uploadRoutes.ts', path: '/api/anesthesia; the phone reads the synced rows', why: 'a sentence explaining a read-only table' },
  { file: 'services/powersync/uploadRoutes.ts', path: '/api/user', why: 'the users upload base path; the row id is appended' },
];

const isNotCall = (c: { file: string; path: string }) =>
  NOT_CALLS.some((n) => n.file === c.file && n.path === c.path);
const describeCall = (c: ApiCall & { file: string }) =>
  `${c.file}:${c.line} ${c.method} ${c.path}${c.routes.length ? ` (route has ${c.routes.flatMap((r) => r.methods).join('/')})` : ''}`;

describe('phone API calls', () => {
  it('finds the phone API calls (sanity check of the scanners)', () => {
    expect(uses.length).toBeGreaterThan(20);
    expect(calls.length).toBeGreaterThan(200);
    expect(topFolders).toEqual(expect.arrayContaining(['admin', 'patient', 'user', 'telegram-thread']));
  });

  it('never repeat /api on getApiUrl()', () => {
    const doubled = uses.filter((u) => /^\/api(\/|$)/.test(u.path));
    expect(doubled.map((u) => `${u.file}:${u.line} ${u.path}`)).toEqual([]);
  });

  it('backup section URLs name routes the web server has', () => {
    const backup = uses.filter((u) => u.file.endsWith('useBackupViewModel.ts'));
    expect(backup.length).toBe(4);
    const missing = backup.filter((u) => !webRouteExists(`/api${u.path}`));
    expect(missing.map((u) => `${u.file}:${u.line} ${u.path}`)).toEqual([]);
  });

  it('every call names a route the web server has', () => {
    const missing = calls.filter((c) => c.routes.length === 0 && !isNotCall(c));
    expect(missing.map(describeCall)).toEqual([]);
  });

  it('every call that names its method uses one the route exports', () => {
    expect(calls.filter((c) => c.wrongMethod).map(describeCall)).toEqual([]);
  });

  it('every NOT_CALLS entry still matches a literal (remove the ones that do not)', () => {
    const stale = NOT_CALLS.filter((n) => !calls.some((c) => c.file === n.file && c.path === n.path));
    expect(stale).toEqual([]);
  });

  it('getApiUrl scanner reads all three forms', () => {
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

  it('the wide scan catches the forms the getApiUrl scanner missed', () => {
    const text = [
      "await fetch(`${getBaseUrl()}/api/admin-signup/create-user`, { method: 'POST' });",
      "return this.request('/admin/POST/image-storage/delete', { method: 'POST' });",
      "await apiClient.post('/api/user-profile-logs', entry);",
    ].join('\n');
    const found = scanApiCalls(text, routes, { relativeTopFolders: topFolders });
    expect(found.map((c) => [c.path, c.routes.length === 0, c.wrongMethod])).toEqual([
      ['/api/admin-signup/create-user', true, false],
      ['/api/admin/POST/image-storage/delete', true, false],
      ['/api/user-profile-logs', false, true],
    ]);
  });
});
