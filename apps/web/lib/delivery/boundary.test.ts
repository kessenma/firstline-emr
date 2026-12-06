// apps/web/lib/delivery/boundary.test.ts
// Keeps lib/delivery the only way out of the app (docs/features/staff-bot-plan.md, D2).
// A route that imports the push client directly skips people's settings and
// quiet hours, and would be missed by every channel added later.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..", "..");

const allowed = new Set([
  "lib/pushNotifications.ts", // defines it
  "lib/delivery/index.ts", // the one caller
]);

test("only lib/delivery imports the push client", () => {
  const offenders: string[] = [];
  for (const pattern of ["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "utils/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"]) {
    for (const file of new Glob(pattern).scanSync({ cwd: webRoot })) {
      const path = relative(webRoot, join(webRoot, file));
      if (allowed.has(path)) continue;
      const source = readFileSync(join(webRoot, file), "utf8");
      if (/from\s+["'][^"']*\/pushNotifications["']/.test(source)) {
        offenders.push(path);
      }
    }
  }
  expect(offenders).toEqual([]);
});
