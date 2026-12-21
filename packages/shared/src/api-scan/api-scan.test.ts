import { describe, expect, test } from "bun:test";
import {
  apiPathSegments,
  guessMethod,
  matchRoutes,
  routeMethods,
  routeSegments,
  scanApiCalls,
  sourceLiterals,
  type RouteEntry,
} from "./index";

const routes: RouteEntry[] = [
  { segs: ["user", "[id]"], methods: ["GET", "PATCH"] },
  { segs: ["admin", "POST", "create-user"], methods: ["POST"] },
  { segs: ["admin", "GET", "existing-users"], methods: ["GET"] },
  { segs: ["patient", "drafts", "[id]"], methods: ["GET"] },
  { segs: ["user-profile-logs"], methods: ["GET"] },
];

describe("sourceLiterals", () => {
  test("reads strings and templates, skips comments", () => {
    const text = [
      "// fetch('/api/in-a-comment')",
      "/* '/api/block' */",
      "const a = '/api/one';",
      'const b = "/api/two";',
      "const c = `${base}/api/three/${id}`;",
    ].join("\n");
    expect(sourceLiterals(text).map((l) => l.content)).toEqual([
      "/api/one",
      "/api/two",
      "\u0000/api/three/\u0000",
    ]);
  });

  test("keeps going after a nested template", () => {
    const text = "x(`/api/a/${f(`inner`)}`); y('/api/b')";
    expect(sourceLiterals(text).map((l) => l.content)).toEqual(["/api/a/\u0000", "inner", "/api/b"]);
  });
});

describe("apiPathSegments", () => {
  test("turns run-time parts into :p and a glued query string into nothing", () => {
    expect(apiPathSegments("/api/user/\u0000")).toEqual(["user", ":p"]);
    expect(apiPathSegments("/api/admin/GET/existing-users\u0000")).toEqual(["admin", "GET", "existing-users"]);
    expect(apiPathSegments("/api/x?y=1")).toEqual(["x"]);
  });
});

describe("matchRoutes", () => {
  test("a run-time part matches only a [param] folder unless loose", () => {
    expect(matchRoutes(routes, ["user", ":p"]).length).toBe(1);
    expect(matchRoutes(routes, ["patient", ":p", "doctor-note"]).length).toBe(0);
    expect(matchRoutes(routes, ["admin", ":p", "create-user"]).length).toBe(0);
    expect(matchRoutes(routes, ["admin", ":p", "create-user"], true).length).toBe(1);
  });
});

describe("guessMethod", () => {
  test("reads a method argument or option given before the path", () => {
    const text = "request<T>('PATCH', `/staff-bot/link`, b); x = { method: 'POST', path: `/p/${id}/obs` };";
    const lits = sourceLiterals(text).filter((l) => l.content.startsWith("/"));
    expect(lits.map((l) => guessMethod(text, l))).toEqual([
      { method: "PATCH", source: "argument" },
      { method: "POST", source: "argument" },
    ]);
  });

  test("a method set by a wrapper is a default guess, never a mismatch", () => {
    const text = "const url = '/api/user-profile-logs'; await post(url);";
    const [call] = scanApiCalls(text, routes);
    expect(call.methodSource).toBe("default");
    expect(call.wrongMethod).toBe(false);
  });

  test("reads apiClient.x(, method: options, else GET", () => {
    const text = [
      "apiClient.post('/api/user-profile-logs', body);",
      "fetch(`${b}/api/user/${id}`, { method: 'PATCH', body });",
      "fetch('/api/user/1');",
      "fetch('/api/user/2', { method });",
      "axios\n  .patch(`/api/user/${id}`)",
    ].join("\n");
    const lits = sourceLiterals(text).filter((l) => l.content.includes("/api/"));
    expect(lits.map((l, i) => guessMethod(text, l, lits[i + 1]?.start).method)).toEqual(["POST", "PATCH", "GET", "?", "PATCH"]);
  });
});

describe("scanApiCalls", () => {
  test("skips module paths, prefixes and regular expressions; fills in a same-file base", () => {
    const text = [
      'import { x } from "./api/patient-api";',
      "const strip = (t) => t.replace(/[>*_`#]/g, ' ');",
      'const NEVER = ["/api/auth/"];',
      'const BASE = "/api/admin/GET";',
      "fetch(`${BASE}/existing-users`);",
    ].join("\n");
    expect(scanApiCalls(text, routes).map((c) => [c.path, c.routes.length > 0])).toEqual([
      ["/api/admin/GET/existing-users", true],
    ]);
  });
  test("finds calls in every form and flags missing routes and wrong methods", () => {
    const text = [
      "await fetch(`${getBaseUrl()}/api/admin-signup/create-user`, { method: 'POST' });",
      "await this.request('/admin/POST/create-user', { method: 'POST', body });",
      "await apiClient.post('/api/user-profile-logs', {});",
      "fetch(getApiUrl(`/user/${id}`), { method: 'PATCH' });",
      "fetch('https://api.example.com/api/v1/thing');",
      "Linking.openURL(`${server}/patient-dashboard`);",
    ].join("\n");
    const calls = scanApiCalls(text, routes, { relativeTopFolders: ["admin", "user", "patient"] });
    expect(calls.map((c) => [c.path, c.method, c.routes.length > 0, c.wrongMethod])).toEqual([
      ["/api/admin-signup/create-user", "POST", false, false],
      ["/api/admin/POST/create-user", "POST", true, false],
      ["/api/user-profile-logs", "POST", true, true],
      ["/api/user/${…}", "PATCH", true, false],
    ]);
    expect(calls[0].line).toBe(1);
  });
});

describe("route files", () => {
  test("exported handlers and folder segments", () => {
    expect(routeMethods("export async function GET() {}\nexport const POST = handler;")).toEqual(["GET", "POST"]);
    expect(routeMethods("const GET = a, DELETE = b;\nexport { GET, DELETE as DELETE };")).toEqual(["DELETE", "GET"]);
    expect(routeSegments("(staff)/user/[id]/route.ts")).toEqual(["user", "[id]"]);
  });
});
