// Test-only helper: does the web server (apps/web/app/api) have a route for an /api/... path?
// Node fs, so import it from jest tests only, never from app code.
import * as fs from 'fs';
import * as path from 'path';
import { routeMethods, routeSegments, type RouteEntry } from '@firstline/shared/api-scan';

export const WEB_API_DIR = path.resolve(__dirname, '../../../web/app/api');

/** True when apps/web has a route.ts for this path; `[param]` folders match any segment. */
export function webRouteExists(urlPath: string): boolean {
  const segments = urlPath
    .split('?')[0]
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean);
  let dirs = [WEB_API_DIR];
  for (const seg of segments) {
    const next: string[] = [];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue;
      if (fs.existsSync(path.join(dir, seg))) next.push(path.join(dir, seg));
      for (const entry of fs.readdirSync(dir)) {
        if (/^\[[^.\]]+\]$/.test(entry)) next.push(path.join(dir, entry));
      }
    }
    dirs = next;
  }
  return dirs.some((d) => fs.existsSync(path.join(d, 'route.ts')));
}

function routeFiles(dir: string, rel = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(rel, e.name);
    if (e.isDirectory()) return routeFiles(path.join(dir, e.name), p);
    return e.name === 'route.ts' ? [p] : [];
  });
}

/** Every route under apps/web/app/api with its exported handlers. */
export function webRouteTable(): RouteEntry[] {
  return routeFiles(WEB_API_DIR).map((file) => ({
    segs: routeSegments(file),
    methods: routeMethods(fs.readFileSync(path.join(WEB_API_DIR, file), 'utf8')),
  }));
}

/** The top-level folders of apps/web/app/api (the phone's getApiUrl()-relative paths start with one). */
export function webApiTopFolders(table: RouteEntry[] = webRouteTable()): string[] {
  return [...new Set(table.map((r) => r.segs[0]).filter(Boolean))].sort();
}
