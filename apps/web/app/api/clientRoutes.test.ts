// apps/web/app/api/clientRoutes.test.ts
//
// Every /api path the web app's own code names must exist under app/api, with the method
// the code uses (edge audit API-23; the phone has the same check in
// apps/mobile/src/config/__tests__/apiUrls.test.ts). The scan (@firstline/shared/api-scan)
// reads every string and template literal holding /api/ in the client and library folders;
// route handlers themselves (app/api) are left out.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { routeMethods, routeSegments, scanApiCalls, type ApiCall } from "@firstline/shared/api-scan";

const API_DIR = import.meta.dir;
const WEB = join(API_DIR, "../..");
const SCANNED = ["app", "components", "hooks", "lib", "stores", "utils", "contexts"];

function walk(dir: string, keep: (path: string) => boolean): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (p === API_DIR || ["node_modules", ".next", "__tests__", "testing"].includes(e.name)) return [];
      return walk(p, keep);
    }
    return keep(p) ? [p] : [];
  });
}

const routes = walk(API_DIR, (p) => p.endsWith("/route.ts")).map((p) => ({
  segs: routeSegments(relative(API_DIR, p)),
  methods: routeMethods(readFileSync(p, "utf8")),
}));

const calls: (ApiCall & { file: string })[] = SCANNED.filter((d) => existsSync(join(WEB, d))).flatMap((d) =>
  walk(join(WEB, d), (p) => /\.(ts|tsx|js|jsx)$/.test(p) && !/\.test\.[jt]sx?$/.test(p)).flatMap((p) =>
    scanApiCalls(readFileSync(p, "utf8"), routes).map((c) => ({ ...c, file: relative(WEB, p) })),
  ),
);

// Literals the scan reads as calls to this server that aren't. Each needs its reason; an
// entry that no longer matches anything fails the last test, so the list can't go stale.
const NOT_CALLS: { file: string; path: string; why: string }[] = [
  {
    file: "components/adminDashboard/sections/data-exchange/dataExchangeApi.ts",
    path: "/api/admin/data-exchange${…}",
    why: "the data exchange client's request(): each caller's path is appended",
  },
  { file: "lib/oidc-provider.ts", path: "/api/oidc", why: "the OIDC issuer's mount path (a catch-all handler)" },
  { file: "lib/pushNotifications.ts", path: "/api/push/send", why: "the notifications server's API" },
  { file: "lib/pushNotifications.ts", path: "/api/push/send-batch", why: "the notifications server's API" },
  { file: "lib/voipPush.ts", path: "/api/push/voip", why: "the notifications server's API" },
  {
    file: "lib/testAccounts/paths.ts",
    path: "/api/cli/no-such-route",
    why: "an address that must never have a route: what test accounts answer as while they are off",
  },
];

const isNotCall = (c: { file: string; path: string }) =>
  NOT_CALLS.some((n) => n.file === c.file && n.path === c.path);
const describeCall = (c: ApiCall & { file: string }) =>
  `${c.file}:${c.line} ${c.method} ${c.path}${c.routes.length ? ` (route has ${c.routes.flatMap((r) => r.methods).join("/")})` : ""}`;

describe("web API calls", () => {
  test("finds the calls (sanity check of the scan)", () => {
    expect(routes.length).toBeGreaterThan(300);
    expect(calls.length).toBeGreaterThan(500);
  });

  test("every call names a route this server has", () => {
    const missing = calls.filter((c) => c.routes.length === 0 && !isNotCall(c));
    expect(missing.map(describeCall)).toEqual([]);
  });

  test("every call that names its method uses one the route exports", () => {
    expect(calls.filter((c) => c.wrongMethod).map(describeCall)).toEqual([]);
  });

  test("every NOT_CALLS entry still matches a literal (remove the ones that do not)", () => {
    const stale = NOT_CALLS.filter((n) => !calls.some((c) => c.file === n.file && c.path === n.path));
    expect(stale).toEqual([]);
  });
});
