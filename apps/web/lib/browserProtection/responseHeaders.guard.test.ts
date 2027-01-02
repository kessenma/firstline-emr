// apps/web/lib/browserProtection/responseHeaders.guard.test.ts
//
// A header the proxy sets replaces the one a route sets for itself. These checks read the
// source so that stays harmless:
//  - a route that chooses a cache rule of its own (anything but `no-store`) is on the
//    proxy's keep list, or its rule would silently become `no-store`;
//  - content policies are set only where the proxy sets none (API answers, stored files);
//  - nothing outside /api is answered by a route handler, so the proxy's content policy
//    for pages replaces nothing;
//  - the headers the proxy owns are named nowhere else: one place.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { keepsOwnCacheRule, protectionHeaders } from "./responseHeaders";

const WEB = join(import.meta.dir, "..", "..");

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name) && !name.includes(".test.")) out.push(full);
  }
  return out;
}

const files = [
  ...sources(join(WEB, "app")),
  ...sources(join(WEB, "lib")),
  ...sources(join(WEB, "components")),
  join(WEB, "proxy.ts"),
  join(WEB, "next.config.mjs"),
].map((full) => ({ file: relative(WEB, full).split(sep).join("/"), source: readFileSync(full, "utf8") }));

const OWN_FOLDER = "lib/browserProtection/";

/**
 * Source files that state a cache rule other than `no-store`, each with an address it
 * answers. A new file here: decide whether its rule should survive, then add the address to
 * keepsOwnCacheRule (responseHeaders.ts) and the file to this list.
 */
const OWN_CACHE_RULES: Record<string, [pathname: string, search: string]> = {
  "app/api/org/profile/route.ts": ["/api/org/profile", ""],
  "app/api/org/logo/[size]/route.ts": ["/api/org/logo/192", ""],
  "app/api/i18n/[file]/route.ts": ["/api/i18n/ar.0123abcd.js", ""],
  "app/api/patient/realtime/route.ts": ["/api/patient/realtime", ""],
  "app/api/telegram-thread/realtime/route.ts": ["/api/telegram-thread/realtime", "chatId=1"],
  "lib/fhir/api/auth/discovery.ts": ["/api/fhir/.well-known/smart-configuration", ""],
  "lib/storage/mediaRoute.ts": ["/api/media/get-signed-url", "filePath=a.pdf&proxy=true"],
  "lib/storage/fileLinkRoute.ts": ["/api/media/file/t/a.jpg", ""],
};

/** The value written next to a cache header name or a `cacheControl` field (either branch of a choice). */
// The value sits on the same line: a field passed on (`"Cache-Control": answer.cacheControl,`) is not a rule.
const CACHE_VALUE = /(?:["']Cache-Control["']|\bcacheControl)\s*[:,][ \t]*(?:[^"'\n;]*\?\s*)?["']([^"']+)["'](?:\s*:\s*["']([^"']+)["'])?/gi;

describe("cache rules the proxy must not replace", () => {
  test("every source that states its own cache rule is on the keep list", () => {
    const found = new Set<string>();
    for (const { file, source } of files) {
      if (file.startsWith(OWN_FOLDER)) continue;
      for (const match of source.matchAll(CACHE_VALUE)) {
        for (const value of [match[1], match[2]]) {
          if (value && value.trim().toLowerCase() !== "no-store") found.add(file);
        }
      }
    }
    expect([...found].sort()).toEqual(Object.keys(OWN_CACHE_RULES).sort());
  });

  test("the proxy sets no cache header on those addresses", () => {
    for (const [file, [pathname, search]] of Object.entries(OWN_CACHE_RULES)) {
      const searchParams = new URLSearchParams(search);
      expect(`${file}: ${keepsOwnCacheRule(pathname, searchParams)}`).toBe(`${file}: true`);
      const names = protectionHeaders({ pathname, searchParams, https: true }, {}).map(([name]) => name);
      expect(names).not.toContain("Cache-Control");
    }
  });
});

describe("content policies", () => {
  test("only API routes and the stored-file code set one of their own", () => {
    const setters = files
      .filter(({ file, source }) => !file.startsWith(OWN_FOLDER) && /content-security-policy/i.test(source))
      .map(({ file }) => file);
    // The proxy sets no content policy under /api, so these keep theirs.
    expect(setters.filter((file) => !file.startsWith("app/api/") && !file.startsWith("lib/storage/"))).toEqual([]);
  });

  test("the proxy sets none under /api and one everywhere else", () => {
    const names = (pathname: string) => protectionHeaders({ pathname, https: true }, {}).map(([name]) => name);
    expect(names("/api/media/get-signed-url")).not.toContain("Content-Security-Policy");
    expect(names("/api/org/logo/192")).not.toContain("Content-Security-Policy");
    expect(names("/patient/x1")).toContain("Content-Security-Policy");
  });

  test("no route handler answers outside /api", () => {
    const handlers = sources(join(WEB, "app"))
      .map((full) => relative(WEB, full).split(sep).join("/"))
      .filter((file) => /\/route\.(ts|js)$/.test(file) && !file.startsWith("app/api/"));
    // A route handler outside /api would have its own content policy replaced by the page one.
    expect(handlers).toEqual([]);
  });
});

describe("one place", () => {
  test("the headers the proxy owns are named only in lib/browserProtection", () => {
    const owned = /strict-transport-security|referrer-policy|permissions-policy|x-frame-options|content-security-policy-report-only/i;
    const elsewhere = files
      .filter(({ file, source }) => !file.startsWith(OWN_FOLDER) && owned.test(source))
      .map(({ file }) => file);
    expect(elsewhere).toEqual([]);
  });

  test("proxy.ts puts them on its one way out", () => {
    const proxy = files.find(({ file }) => file === "proxy.ts")!.source;
    expect(proxy).toMatch(/export async function proxy\(req: NextRequest\) \{\s*return withProtectionHeaders\(req, await answer\(req\)\);\s*\}/);
    // and asks the request-origin rule before anything else
    expect(proxy).toMatch(/async function answer\(req: NextRequest\): Promise<NextResponse> \{\s*const refused = crossSiteRefusal\(req\);\s*if \(refused\) return refused;/);
  });
});
