// Codes, link codes and tokens made on the server come from the cryptographic
// random source through lib/randomCodes.ts. This test reads the server's source
// (routes, lib, utils) and fails when a file reaches for a generator that is not
// that source: Math.random, or a library's own random function.
//
// A file may use Math.random for something that is no secret. It is then named
// below with what it is used for, and anyone adding a use has to say the same.

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const webRoot = join(import.meta.dir, "..");

/** Not secrets: what Math.random is used for in each file. */
const NOT_A_SECRET: Record<string, string> = {
  "app/api/translate/route.ts": "an id that ties one request's log lines together",
  "app/api/translation/cache/clear/route.ts": "an id that ties one request's log lines together",
  "app/api/translation/cache/stats/route.ts": "an id that ties one request's log lines together",
  "app/api/translation/health/route.ts": "an id that ties one request's log lines together",
  "app/api/powersync/health/route.ts": "an id that ties one request's log lines together",
  "lib/telegram-send.ts": "where a demo's made-up message numbers start",
  "lib/auth-db-helpers.ts": "which of a person's own questions is asked",
};

const OTHER_GENERATORS = /Math\.random\s*\(|WordArray\.random\s*\(|\buuidv1\s*\(/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.[a-z]+$/.test(name)) out.push(path);
  }
  return out;
}

describe("where codes and tokens come from", () => {
  const files = ["app/api", "lib", "utils"].flatMap((d) => sourceFiles(join(webRoot, d)));
  const using = files
    .filter((f) => OTHER_GENERATORS.test(readFileSync(f, "utf8")))
    .map((f) => relative(webRoot, f));

  test("the server's source was read", () => {
    expect(files.length).toBeGreaterThan(500);
  });

  test("only the listed files use another generator, each for something that is no secret", () => {
    expect(using.filter((f) => !(f in NOT_A_SECRET))).toEqual([]);
  });

  test("the helper itself uses node:crypto and nothing else", () => {
    const source = readFileSync(join(webRoot, "lib", "randomCodes.ts"), "utf8");
    expect(source).toContain('from "node:crypto"');
    expect(source.match(/^import .*$/gm)).toHaveLength(1);
  });

  test("the makers of emailed and typed codes go through the helper", () => {
    for (const f of [
      "app/api/admin/POST/send-password-reset-email/route.ts",
      "app/api/admin/POST/create-user/route.ts",
      "app/api/admin-signup/send-follow-up/route.ts",
      "app/api/auth/forgot-password/send-verification-code/route.ts",
      "lib/rx-access-policy.ts",
      "lib/staff-bot/linking.ts",
      "lib/telegram-db-helpers.ts",
    ]) {
      expect(readFileSync(join(webRoot, f), "utf8")).toContain('from "@/lib/randomCodes"');
    }
  });
});
