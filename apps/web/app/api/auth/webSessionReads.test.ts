// apps/web/app/api/auth/webSessionReads.test.ts
//
// Every read of a web session passes the app's own sign-in options (lib/auth.ts), so each read
// goes through the same callbacks. A source-level test on purpose: mocking the session module
// would last for the whole run (see lib/sessionRights.test.ts).
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..", "..");
const SKIP = new Set(["node_modules", ".next", "public", "coverage", "dist"]);

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

describe("web session reads", () => {
  test("every getServerSession call is given authOptions", () => {
    const calls: string[] = [];
    for (const file of [...sources(join(WEB, "app")), ...sources(join(WEB, "lib")), ...sources(join(WEB, "components"))]) {
      const text = readFileSync(file, "utf8");
      // A name inside quotes (a list that names the call, lib/routeCallers.allow.ts) is not a call.
      for (const match of text.matchAll(/getServerSession\(([^)"'`]*)\)/g)) {
        calls.push(`${relative(WEB, file)}: getServerSession(${match[1].trim()})`);
      }
    }
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((call) => !call.endsWith("getServerSession(authOptions)"))).toEqual([]);
  });
});
