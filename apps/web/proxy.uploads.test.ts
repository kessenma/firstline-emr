// apps/web/proxy.uploads.test.ts
// File uploads skip the proxy. When the proxy runs on a request, Next keeps the whole body in
// memory for it and cuts it at `proxyClientMaxBodySize` (10 MB by default), so a larger upload
// reached its route incomplete. Each upload route checks its own caller and its own size limit.
// Every other route still goes through the proxy.
import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { config } from "./proxy";

const APP_DIR = join(import.meta.dir, "app");

/**
 * `config.matcher` compiled by Next's own code, so the test sees what the server sees. In a child
 * process: loading Next's build code into the test run breaks later proxy tests (AsyncLocalStorage).
 */
function compileMatcher(matcher: unknown): RegExp[] {
  const code =
    'const { getMiddlewareMatchers } = require("next/dist/build/analysis/get-page-static-info");' +
    "console.log(JSON.stringify(getMiddlewareMatchers(JSON.parse(process.env.MATCHER), {}).map((m) => m.regexp)));";
  const run = spawnSync(process.execPath, ["-e", code], {
    cwd: import.meta.dir,
    env: { ...process.env, MATCHER: JSON.stringify(matcher) },
    encoding: "utf8",
  });
  if (run.status !== 0) throw new Error(run.stderr);
  return (JSON.parse(run.stdout) as string[]).map((r) => new RegExp(r));
}

const matchers = compileMatcher(config.matcher);
const proxyRuns = (pathname: string) => matchers.some((m) => m.test(pathname));

/** Every route handler file under app/api with an example request path for it. */
function apiRoutes(dir = join(APP_DIR, "api")): { file: string; path: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return apiRoutes(full);
    if (!/^route\.(ts|js)$/.test(name)) return [];
    const segments = relative(APP_DIR, dir)
      .split(sep)
      .filter((s) => !/^\(.*\)$/.test(s)) // route groups add nothing to the address
      .map((s) => (s.startsWith("[...") || s.startsWith("[[...") ? "a/b" : s.startsWith("[") ? "x1" : s));
    return [{ file: relative(import.meta.dir, full), path: "/" + segments.join("/") }];
  });
}

const routes = apiRoutes();
const takesUpload = (file: string) => /\.formData\(\)/.test(readFileSync(join(import.meta.dir, file), "utf8"));
const uploadRoutes = routes.filter((r) => takesUpload(r.file));

describe("proxy matcher and uploads", () => {
  test("finds the upload routes", () => {
    expect(routes.length).toBeGreaterThan(100);
    const paths = uploadRoutes.map((r) => r.path);
    for (const p of [
      "/api/feedback",
      "/api/admin/POST/backups/upload",
      "/api/admin/POST/backups/upload-encrypted",
      "/api/setup/upload-and-preview",
      "/api/patient/x1/upload-photo",
      "/api/portal/messages/upload-photo",
      "/api/portal/messages/upload-audio",
    ]) {
      expect(paths).toContain(p);
    }
  });

  test("every route that takes a file upload skips the proxy", () => {
    // A new upload route: add its address to the matcher in proxy.ts.
    expect(uploadRoutes.filter((r) => proxyRuns(r.path)).map((r) => r.file)).toEqual([]);
  });

  test("every other API route still goes through the proxy", () => {
    expect(routes.filter((r) => !takesUpload(r.file) && !proxyRuns(r.path)).map((r) => r.file)).toEqual([]);
  });

  test.each([
    "/",
    "/admin",
    "/auth/login",
    "/patient/x1",
    "/oidc/login",
    "/verify-auth",
    "/api/feedbackx",
    "/api/feedback/x1",
    "/api/patient/x1/upload-photo/x1",
    "/api/patient/x1/upload-photos",
    "/api/admin/POST/backups/restore",
    "/api/admin/POST/backups/upload/x1",
    "/api/portal/messages",
    "/api/portal/messages/upload-photos",
    "/api/portal/messages/upload-photo/x1",
    "/xapi/feedback",
  ])("%s goes through the proxy", (path) => {
    expect(proxyRuns(path)).toBe(true);
  });

  test.each(["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico"])("%s skips the proxy", (path) => {
    expect(proxyRuns(path)).toBe(false);
  });
});
