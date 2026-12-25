// apps/web/lib/delivery/boundary.test.ts
// Keeps lib/delivery the only way out of the app (docs/features/staff-bot-plan.md, D2).
// A route that sends alerts itself skips people's settings and quiet hours, and would be
// missed by every channel added later. The push door itself is lib/push/gateway.ts
// (docs/features/push-gateway/contract.md); lib/push/guard.test.ts keeps the services'
// addresses inside lib/push.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..", "..");

/** Files that may import lib/push/gateway, and why. */
const importers = new Map([
  ["lib/delivery/index.ts", "the one sender of alerts (sendAlerts)"],
  ["app/api/calls/route.ts", "call rings (sendRing)"],
  ["app/api/calls/[id]/accept/route.ts", "stops the other rings (sendRing)"],
  ["app/api/calls/[id]/end/route.ts", "stops the rings (sendRing)"],
  ["app/api/admin/push-devices/[id]/test/route.ts", "the admin's test push to one device"],
]);

function sources(): { path: string; source: string }[] {
  const out: { path: string; source: string }[] = [];
  for (const pattern of ["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}", "utils/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"]) {
    for (const file of new Glob(pattern).scanSync({ cwd: webRoot })) {
      const path = relative(webRoot, join(webRoot, file));
      if (path.startsWith("lib/push/") || /\.test\.tsx?$/.test(path)) continue;
      out.push({ path, source: readFileSync(join(webRoot, file), "utf8") });
    }
  }
  return out;
}

test("only lib/delivery sends alerts, and only the listed files import the push door", () => {
  const offenders: string[] = [];
  for (const { path, source } of sources()) {
    const imports = /from\s+["'][^"']*\/push\/gateway["']/.test(source);
    if (imports && !importers.has(path)) offenders.push(`${path}: imports lib/push/gateway`);
    if (path !== "lib/delivery/index.ts" && /\bsendAlerts\b/.test(source)) {
      offenders.push(`${path}: names sendAlerts`);
    }
  }
  expect(offenders).toEqual([]);
});

test("every listed importer still imports the push door (remove the ones that do not)", () => {
  const stale = [...importers.keys()].filter(
    (path) => !/from\s+["'][^"']*\/push\/gateway["']/.test(readFileSync(join(webRoot, path), "utf8")),
  );
  expect(stale).toEqual([]);
});
