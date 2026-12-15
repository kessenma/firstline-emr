// apps/web/app/api/telegram-thread/callerChecks.test.ts
// proxy.ts passes every /api/telegram-thread/* request on to its handler, so
// each handler checks who is calling: a signed-in staff member, or the bot
// service presenting FIRSTLINE_SERVICE_KEY. This fails when a route file here
// names neither check.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const dir = import.meta.dir;

const STAFF_SESSION = /\b(verifySessionFromRequest|getServerSession)\(/;
const SERVICE_KEY = /\bvalidateApiKey\(|FIRSTLINE_SERVICE_KEY/;

// Routes still to be brought in line; the list empties in the next commits.
const pending = new Set(["route.ts", "[telegramChatId]/upload-photo/route.ts"]);

test("every telegram-thread route checks its caller", () => {
  const files = [...new Glob("**/route.ts").scanSync({ cwd: dir })].sort();
  expect(files.length).toBeGreaterThan(10);
  const unchecked = files.filter((file) => {
    if (pending.has(file)) return false;
    const source = readFileSync(join(dir, file), "utf8");
    return !STAFF_SESSION.test(source) && !SERVICE_KEY.test(source);
  });
  expect(unchecked).toEqual([]);
});
