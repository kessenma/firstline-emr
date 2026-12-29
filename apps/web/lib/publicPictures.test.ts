// Every picture the app's code names by a fixed path under the site root (src="/placeholder.svg",
// "/assets/demo/staff/omar.png" …) is a file in public/. Telegram Bot Settings asked for
// /placeholder.svg, which wasn't there: a 404 in the console and a broken image.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const webRoot = join(import.meta.dir, "..");
const PICTURE = /["'`](\/(?:assets\/[A-Za-z0-9_./-]+|[A-Za-z0-9_-]+)\.(?:svg|png|jpe?g|webp|gif))["'`]/g;
/** Served by app/ (Next's icon files), not public/. */
const FROM_APP = new Set(["/icon.png", "/apple-icon.png"]);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(tsx?|jsx?)$/.test(name) && !/\.test\.|__fixtures__/.test(path)) out.push(path);
  }
  return out;
}

describe("pictures named by path", () => {
  test("are in public/", () => {
    const named = new Map<string, string>();
    for (const dir of ["app", "components", "lib"]) {
      for (const file of sourceFiles(join(webRoot, dir))) {
        for (const m of readFileSync(file, "utf8").matchAll(PICTURE)) {
          if (!named.has(m[1])) named.set(m[1], relative(webRoot, file));
        }
      }
    }
    expect(named.has("/placeholder.svg")).toBe(true);
    expect(named.size).toBeGreaterThanOrEqual(8);
    const missing = [...named]
      .filter(([path]) => !FROM_APP.has(path) && !existsSync(join(webRoot, "public", path)))
      .map(([path, file]) => `${path} (${file})`);
    expect(missing).toEqual([]);
    for (const path of FROM_APP) expect(existsSync(join(webRoot, "app", path))).toBe(true);
  });
});
