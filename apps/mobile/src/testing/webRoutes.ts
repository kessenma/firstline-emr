// Test-only helper: does the web server (apps/web/app/api) have a route for an /api/... path?
// Node fs, so import it from jest tests only, never from app code.
import * as fs from 'fs';
import * as path from 'path';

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
