// Command-line tokens (OpenEMR plan, Phase 8 → CD5): the proxy lets a `flc_` token reach only the
// data-exchange and command-line routes (each checks its scope); everywhere else it is refused
// with 401 before any route runs. Other bearers pass through as before.
import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";
import { CLI_DOWNLOAD_PATH } from "@firstline/shared/cli";
import { CLI_NOT_ON_THIS_ROUTE, cliTokenAllowedPath } from "@/lib/cli/words";

const through = (res: Response) => res.headers.get("x-middleware-next") === "1";
const withBearer = (path: string, token: string) =>
  new NextRequest(`http://localhost${path}`, { headers: { authorization: `Bearer ${token}` } });

describe("proxy and command-line tokens", () => {
  for (const path of [
    "/api/admin/GET/existing-users",
    "/api/patient/4f1c2a9e-7d1b-4c55-9e0f-0a1b2c3d4e5f",
    "/api/fhir/Patient",
    "/api/org/profile",
    "/api/admin/data-exchangeX/jobs",
  ]) {
    test(`${path}: refused with 401`, async () => {
      const res = await proxy(withBearer(path, "flc_madeup"));
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe(CLI_NOT_ON_THIS_ROUTE);
    });
  }
  for (const path of ["/api/admin/data-exchange/jobs", "/api/admin/data-exchange/connection/pull", "/api/cli/keys/self", "/api/cli/token"]) {
    test(`${path}: passes through to the route's own check`, async () => {
      expect(through(await proxy(withBearer(path, "flc_madeup")))).toBe(true);
    });
  }
  test("a session bearer on an admin route still passes through", async () => {
    expect(through(await proxy(withBearer("/api/admin/GET/existing-users", "eyJ.mobile.token")))).toBe(true);
  });
});

// The CLI file (P8-E, CF12): downloaded before anyone has a key, so no session; nothing else
// under /cli opens.
describe("proxy and the CLI download", () => {
  test(`${CLI_DOWNLOAD_PATH} passes through without a session`, async () => {
    expect(CLI_DOWNLOAD_PATH).toBe("/cli/firstline.mjs");
    expect(through(await proxy(new NextRequest(`http://localhost${CLI_DOWNLOAD_PATH}`)))).toBe(true);
  });
  for (const path of ["/cli", "/cli/", "/cli/firstline"]) {
    test(`${path} still needs a session`, async () => {
      expect((await proxy(new NextRequest(`http://localhost${path}`))).status).toBe(307);
    });
  }
});

// Upload routes skip the proxy (see its matcher), so step 0 never sees their requests. A
// command-line key must still work only where step 0 would have let it through: such a route
// takes no key at all unless it is a data-exchange or command-line route.
describe("routes the proxy skips and command-line tokens", () => {
  const appDir = join(import.meta.dir, "app");
  // Next's own compile of the matcher, in a child process (as in proxy.uploads.test.ts).
  const code =
    'const { getMiddlewareMatchers } = require("next/dist/build/analysis/get-page-static-info");' +
    "console.log(JSON.stringify(getMiddlewareMatchers(JSON.parse(process.env.MATCHER), {}).map((m) => m.regexp)));";
  const run = spawnSync(process.execPath, ["-e", code], {
    cwd: import.meta.dir,
    env: { ...process.env, MATCHER: JSON.stringify(config.matcher) },
    encoding: "utf8",
  });
  const matchers = (JSON.parse(run.stdout) as string[]).map((r) => new RegExp(r));
  const proxyRuns = (path: string) => matchers.some((m) => m.test(path));
  const routes = (dir: string): { file: string; path: string }[] =>
    readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return routes(full);
      if (!/^route\.(ts|js)$/.test(name)) return [];
      const segs = relative(appDir, dir).split(sep).map((s) => (s.startsWith("[") ? "x1" : s));
      return [{ file: full, path: "/" + segs.join("/") }];
    });
  const skipped = routes(join(appDir, "api")).filter((r) => !proxyRuns(r.path));

  test("only routes that refuse command-line keys themselves, or step 0 would pass", () => {
    expect(skipped.length).toBeGreaterThan(10);
    const takesKey = (file: string) => /cliScope|isCliBearer|@\/lib\/cli\//.test(readFileSync(file, "utf8"));
    expect(skipped.filter((r) => takesKey(r.file) && !cliTokenAllowedPath(r.path)).map((r) => r.path)).toEqual([]);
    expect(skipped.some((r) => r.path === "/api/admin/data-exchange/jobs" && takesKey(r.file))).toBe(true);
  });
});
