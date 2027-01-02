// apps/web/lib/demo/policy.test.ts
//
// Keeps lib/demo/policy.ts in step with the routes that exist
// (docs/features/demo-mode-plan.md, D5). It walks app/api and fails when:
//   - a route under /api/admin has no rule, or its rule is silent about a kind
//     of request the route answers (a new admin route forces a decision);
//   - a route that stores a file is not blocked;
//   - a rule names a route that is gone, or catches a route it wasn't written for.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { countsAsDemoWrite } from "./resetPlan";
import {
  DEMO_BLOCKED_WRAPPERS,
  DEMO_RULES,
  FILES_REFUSED_IN_ROUTE,
  INDIRECT_UPLOADERS,
  NARROWED_IN_ROUTE,
  demoDecision,
  demoRuleFor,
} from "./policy";

const webRoot = join(import.meta.dir, "..", "..");
const UPLOAD_CALL = "storageService.upload(";
/** Calls that store a file: the upload above, exact-key writes, and backups sent in parts. */
const STORE_CALLS = [
  UPLOAD_CALL,
  "storageService.putObjectAt(",
  "getPartUploads().start(",
  "getPartUploads().putPart(",
  "getPartUploads().finish(",
];
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;

interface RouteFile {
  /** "/api/admin/GET/backups/[id]" */
  route: string;
  file: string;
  methods: string[];
  uploads: boolean;
}

function exportedMethods(source: string): string[] {
  const found = new Set<string>();
  const declared =
    /export\s+(?:async\s+)?(?:function|const|let|var)\s+(GET|HEAD|POST|PUT|PATCH|DELETE)\b/g;
  for (const m of source.matchAll(declared)) found.add(m[1]);
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop() ?? "";
      if ((METHODS as readonly string[]).includes(name)) found.add(name);
    }
  }
  return [...found];
}

function routeFiles(): RouteFile[] {
  const out: RouteFile[] = [];
  for (const file of new Glob("app/api/**/route.{ts,tsx,js,mjs}").scanSync({ cwd: webRoot })) {
    const source = readFileSync(join(webRoot, file), "utf8");
    out.push({
      file,
      route: "/" + file.replace(/^app\//, "").replace(/\/route\.[a-z]+$/, ""),
      methods: exportedMethods(source),
      uploads: STORE_CALLS.some((call) => source.includes(call)),
    });
  }
  return out.sort((a, b) => a.route.localeCompare(b.route));
}

const kindOf = (method: string) => (method === "GET" || method === "HEAD" ? "read" : "write");
const routes = routeFiles();
const adminRoutes = routes.filter((r) => r.route.startsWith("/api/admin/"));
const ruleByRoute = new Map(DEMO_RULES.map((rule) => [rule.route, rule]));

describe("demo policy covers the routes that exist", () => {
  test("the walk found the API", () => {
    expect(routes.length).toBeGreaterThan(250);
    expect(adminRoutes.length).toBeGreaterThan(70);
    for (const r of routes) expect(`${r.route}: ${r.methods.length > 0}`).toBe(`${r.route}: true`);
  });

  test("every route under /api/admin has a rule for each kind of request it answers", () => {
    const unclassified: string[] = [];
    for (const r of adminRoutes) {
      const rule = ruleByRoute.get(r.route);
      for (const kind of new Set(r.methods.map(kindOf))) {
        if (!rule?.[kind]) unclassified.push(`${r.route} (${kind})`);
      }
    }
    // Not listed? Add a rule to lib/demo/policy.ts: allow, block or simulate.
    expect(unclassified).toEqual([]);
  });

  test("every route that stores a file is blocked, or refuses the file itself", () => {
    const open: string[] = [];
    for (const r of routes.filter((x) => x.uploads)) {
      if (FILES_REFUSED_IN_ROUTE.includes(r.route)) continue;
      for (const method of r.methods.filter((m) => kindOf(m) === "write")) {
        if (demoDecision(method, r.route) !== "block") open.push(`${method} ${r.route}`);
      }
    }
    expect(routes.filter((x) => x.uploads).length).toBeGreaterThanOrEqual(18);
    expect(open).toEqual([]);

    // The exceptions: allowed, and the route refuses a file on a demo before
    // it stores anything.
    for (const name of FILES_REFUSED_IN_ROUTE) {
      const route = routes.find((r) => r.route === name);
      expect(`${name}: ${route?.uploads ? "stores a file" : "missing"}`).toBe(
        `${name}: stores a file`,
      );
      const source = readFileSync(join(webRoot, route!.file), "utf8");
      const refusal = source.indexOf("return demoBlocked();");
      expect(`${name}: refuses ${refusal >= 0}`).toBe(`${name}: refuses true`);
      expect(source.slice(0, refusal)).toContain("await isDemo()");
      expect(refusal).toBeLessThan(source.indexOf(UPLOAD_CALL));
    }
  });

  test("a route that stores a file answers the demo's 403 when the storage guard refuses", () => {
    // The second line behind the policy: lib/demo/http.ts, demoBlockedResponse().
    const missing = routes
      .filter((r) => r.uploads)
      .filter((r) => !readFileSync(join(webRoot, r.file), "utf8").includes("demoBlockedResponse("))
      .map((r) => r.route);
    expect(missing).toEqual([]);
    // Or through a helper whose catch does it (DEMO_BLOCKED_WRAPPERS).
    for (const [file, call] of Object.entries(DEMO_BLOCKED_WRAPPERS)) {
      expect(`${file}: ${readFileSync(join(webRoot, file), "utf8").includes("demoBlockedResponse(")}`).toBe(
        `${file}: true`,
      );
      expect(call.endsWith("(")).toBe(true);
    }
    const answersDemo = (source: string) =>
      source.includes("demoBlockedResponse(") ||
      Object.values(DEMO_BLOCKED_WRAPPERS).some((call) => source.includes(call));
    for (const through of [...new Set(Object.values(INDIRECT_UPLOADERS).flat())]) {
      const route = routes.find((r) => r.route === through)!;
      const source = readFileSync(join(webRoot, route.file), "utf8");
      expect(`${through}: ${answersDemo(source)}`).toBe(`${through}: true`);
    }
  });

  test("allowed routes that narrow themselves on a demo still do", () => {
    for (const name of NARROWED_IN_ROUTE) {
      const route = routes.find((r) => r.route === name);
      expect(`${name}: ${route ? "exists" : "missing"}`).toBe(`${name}: exists`);
      for (const method of route!.methods.filter((m) => kindOf(m) === "write")) {
        expect(`${method} ${name}: ${demoDecision(method, name)}`).toBe(`${method} ${name}: allow`);
      }
      const source = readFileSync(join(webRoot, route!.file), "utf8");
      expect(source).toContain("await isDemo()");
      expect(source).toContain("return demoBlocked();");
    }
  });

  test("files outside app/api that store a file are known, and their routes are blocked", () => {
    const callers: string[] = [];
    for (const pattern of ["lib/**/*.{ts,tsx}", "utils/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"]) {
      for (const file of new Glob(pattern).scanSync({ cwd: webRoot })) {
        if (file.endsWith(".test.ts") || file.startsWith("lib/storage/")) continue;
        if (readFileSync(join(webRoot, file), "utf8").includes(UPLOAD_CALL)) callers.push(file);
      }
    }
    expect(callers.sort()).toEqual(Object.keys(INDIRECT_UPLOADERS).sort());
    for (const through of Object.values(INDIRECT_UPLOADERS).flat()) {
      const route = routes.find((r) => r.route === through);
      expect(`${through}: ${route ? "exists" : "missing"}`).toBe(`${through}: exists`);
      for (const method of route!.methods.filter((m) => kindOf(m) === "write")) {
        expect(`${method} ${through}: ${demoDecision(method, through)}`).toBe(
          `${method} ${through}: block`,
        );
      }
    }
  });

  test("every rule names a route that exists, once", () => {
    const known = new Set(routes.map((r) => r.route));
    expect(DEMO_RULES.filter((rule) => !known.has(rule.route)).map((r) => r.route)).toEqual([]);
    expect(ruleByRoute.size).toBe(DEMO_RULES.length);
    for (const rule of DEMO_RULES) {
      expect(`${rule.route}: ${Boolean(rule.read || rule.write)}`).toBe(`${rule.route}: true`);
      expect(rule.why.length).toBeGreaterThan(0);
    }
  });

  test("a rule is silent about nothing its route answers, and speaks of nothing it doesn't", () => {
    const odd: string[] = [];
    for (const rule of DEMO_RULES) {
      const route = routes.find((r) => r.route === rule.route);
      if (!route) continue;
      const kinds = new Set(route.methods.map(kindOf));
      for (const kind of ["read", "write"] as const) {
        if (rule[kind] && !kinds.has(kind)) odd.push(`${rule.route}: rule has ${kind}, route doesn't`);
      }
    }
    expect(odd).toEqual([]);
  });

  test("no rule catches a route it wasn't written for", () => {
    const caught: string[] = [];
    for (const r of routes) {
      const rule = demoRuleFor(r.route);
      if (rule && rule.route !== r.route) caught.push(`${r.route} is caught by ${rule.route}`);
    }
    expect(caught).toEqual([]);
  });
});

describe("demoDecision", () => {
  test("admin writes are blocked unless listed", () => {
    expect(demoDecision("POST", "/api/admin/POST/something-new")).toBe("block");
    expect(demoDecision("DELETE", "/api/admin/brand-new/abc")).toBe("block");
    expect(demoDecision("PATCH", "/api/admin")).toBe("block");
    expect(demoDecision("POST", "/api/admin/POST/create-mission")).toBe("allow");
    expect(demoDecision("DELETE", "/api/admin/patients/delete")).toBe("allow");
    expect(demoDecision("POST", "/api/admin/POST/create-user")).toBe("block");
    expect(demoDecision("POST", "/api/admin/POST/backups/restore")).toBe("block");
  });

  test("admin reads are allowed unless listed", () => {
    expect(demoDecision("GET", "/api/admin/GET/something-new")).toBe("allow");
    expect(demoDecision("GET", "/api/admin/GET/new-users")).toBe("allow");
    expect(demoDecision("HEAD", "/api/admin/GET/new-users")).toBe("allow");
    for (const path of [
      "/api/admin/GET/server-setup",
      "/api/admin/GET/server-report",
      "/api/admin/GET/server-links",
      "/api/admin/GET/backups",
      "/api/admin/GET/backups/123/preview",
      "/api/admin/push-devices",
      "/api/admin/staff-bot",
      "/api/admin/notifications/validate-apns",
    ]) {
      expect(`${path}: ${demoDecision("GET", path)}`).toBe(`${path}: block`);
    }
  });

  test("one route can differ by kind of request", () => {
    expect(demoDecision("GET", "/api/admin/management")).toBe("allow");
    expect(demoDecision("POST", "/api/admin/management")).toBe("block");
    expect(demoDecision("DELETE", "/api/admin/management")).toBe("block");
    // Feedback as text is sent; the route refuses a file (plan Q13).
    expect(demoDecision("GET", "/api/feedback")).toBe("allow");
    expect(demoDecision("POST", "/api/feedback")).toBe("allow");
    // Denying is allowed for people waiting for approval (plan Q14); denying
    // an existing account stays blocked.
    expect(demoDecision("POST", "/api/admin/POST/deny-users")).toBe("allow");
    expect(demoDecision("POST", "/api/admin/POST/deny-existing-users")).toBe("block");
  });

  test("the folders named GET and POST are part of the address", () => {
    expect(demoDecision("GET", "/api/admin/GET/backups/abc")).toBe("block");
    // Not a route: the default applies, and for a read that is allow.
    expect(demoDecision("GET", "/api/admin/backups/abc")).toBe("allow");
    expect(demoDecision("POST", "/api/admin/backups/restore")).toBe("block");
  });

  test("outside /api/admin only listed routes change", () => {
    expect(demoDecision("POST", "/api/patient")).toBe("allow");
    expect(demoDecision("PATCH", "/api/patient/abc")).toBe("allow");
    expect(demoDecision("POST", "/api/telegram-thread/900000100/send-text")).toBe("allow");
    expect(demoDecision("POST", "/api/patient/abc/upload-photo")).toBe("block");
    // A photo or voice note for a patient: neither the upload nor the message
    // that would point at it (plan D10, Phase 3B). Text still goes through.
    expect(demoDecision("POST", "/api/telegram-thread/900000100/upload-photo")).toBe("block");
    expect(demoDecision("POST", "/api/telegram-thread/900000100/upload-audio")).toBe("block");
    expect(demoDecision("POST", "/api/telegram-thread/900000100/send-photo")).toBe("block");
    expect(demoDecision("POST", "/api/telegram-thread/900000100/send-audio")).toBe("block");
    expect(demoDecision("GET", "/api/telegram-thread/900000100/get")).toBe("allow");
    expect(demoDecision("POST", "/api/internal-messages/abc/upload-audio")).toBe("block");
    expect(demoDecision("POST", "/api/auth/signup")).toBe("block");
    expect(demoDecision("POST", "/api/auth/forgot-password/reset-password")).toBe("block");
    expect(demoDecision("POST", "/api/auth/totp/setup")).toBe("block");
    expect(demoDecision("DELETE", "/api/auth/totp")).toBe("block");
    expect(demoDecision("POST", "/api/auth/webauthn/register/verify")).toBe("block");
    expect(demoDecision("DELETE", "/api/auth/webauthn/passkeys/abc")).toBe("block");
    expect(demoDecision("GET", "/api/auth/webauthn/passkeys")).toBe("allow");
    // Signing in still works.
    expect(demoDecision("POST", "/api/auth/mobile-login")).toBe("allow");
    expect(demoDecision("POST", "/api/auth/callback/credentials")).toBe("allow");
  });

  test("registering a push device is simulated; reading it is not", () => {
    expect(demoDecision("POST", "/api/user/device-token")).toBe("simulate");
    expect(demoDecision("DELETE", "/api/user/device-token")).toBe("simulate");
    expect(demoDecision("GET", "/api/user/device-token")).toBe("allow");
  });

  test("the address is read the way the router reads it", () => {
    expect(demoDecision("post", "/api/admin/POST/create-user/")).toBe("block");
    expect(demoDecision("POST", "/api/admin/POST/create-user?x=1")).toBe("block");
    expect(demoDecision("POST", "/api//admin/POST/anything")).toBe("block");
    expect(demoDecision("POST", "/api/%61dmin/POST/anything")).toBe("block");
    expect(demoDecision("OPTIONS", "/api/admin/POST/create-user")).toBe("allow");
    // Pages are not this function's business.
    expect(demoDecision("GET", "/admin")).toBe("allow");
    expect(demoDecision("POST", "/auth/login")).toBe("allow");
  });

  test("a literal route beats a [param] one", () => {
    expect(demoRuleFor("/api/admin/GET/backups/storage-files")?.route).toBe(
      "/api/admin/GET/backups/storage-files",
    );
    expect(demoRuleFor("/api/admin/GET/backups/abc")?.route).toBe("/api/admin/GET/backups/[id]");
    expect(demoRuleFor("/api/patient/abc")).toBeUndefined();
  });
});

describe("the anesthesia record on a demo", () => {
  const A = "/api/anesthesia";
  const anesthesiaRoutes = routes.filter((r) => r.route.startsWith(`${A}/`));
  /** Any id in the shape of a UUID, built here so the file holds no long literal. */
  const id = [8, 4, 4, 4, 12].map((n) => "a".repeat(n)).join("-");

  test("every anesthesia route has its own rule, for each kind of request it answers or by its silence on reads", () => {
    expect(anesthesiaRoutes.map((r) => r.route)).toEqual([
      `${A}/[table]`,
      `${A}/[table]/[id]`,
      `${A}/cases`,
      `${A}/cases/[caseId]`,
      `${A}/clearance`,
      `${A}/clearance-setting`,
      `${A}/drug-list`,
      `${A}/drug-names`,
      `${A}/drug-reports`,
      `${A}/drug-sheet`,
      `${A}/given`,
      `${A}/limit-table`,
      `${A}/list-changes`,
      `${A}/list-facts`,
      `${A}/mission-drugs`,
      `${A}/mission-settings`,
      `${A}/requests`,
      `${A}/requests/[id]`,
      `${A}/templates`,
    ]);
    // A route added to the folder without a rule fails here: decide what a visitor may do with it.
    expect(anesthesiaRoutes.filter((r) => !ruleByRoute.has(r.route)).map((r) => r.route)).toEqual([]);
    for (const r of anesthesiaRoutes) {
      const rule = ruleByRoute.get(r.route)!;
      // Every write has an answer written down; no rule leaves a write to the default.
      if (r.methods.some((m) => kindOf(m) === "write")) {
        expect(`${r.route}: write ${rule.write ?? "unset"}`).not.toBe(`${r.route}: write unset`);
      }
      for (const method of r.methods) {
        expect(`${method} ${r.route}: ${demoDecision(method, r.route)}`).not.toContain("simulate");
      }
    }
  });

  test("visitors chart for real: cases, entries, assessments, corrections and signing", () => {
    for (const [method, path] of [
      ["GET", `${A}/cases?patientId=${id}`],
      ["POST", `${A}/cases`],
      ["GET", `${A}/cases/${id}`],
      ["PATCH", `${A}/cases/${id}`], // skipped steps, who is charting, recovery, signed
      ["GET", `${A}/events?caseId=${id}`],
      ["POST", `${A}/events`],
      ["POST", `${A}/doses`],
      ["POST", `${A}/fluids`],
      ["POST", `${A}/readings`],
      ["POST", `${A}/checklist`],
      ["POST", `${A}/controlled-drugs`],
      ["POST", `${A}/staff`],
      ["GET", `${A}/assessments?patientId=${id}`],
      ["POST", `${A}/assessments`],
      ["PATCH", `${A}/doses/${id}`], // strike an entry
      ["GET", `${A}/clearance?patientId=${id}`],
      ["POST", `${A}/clearance`],
    ] as const) {
      expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: allow`);
    }
  });

  test("round 2: drips and handoffs chart like doses; a mission's settings and requests are real in the visitor's own space", () => {
    for (const [method, path] of [
      ["GET", `${A}/infusion-steps?caseId=${id}`],
      ["POST", `${A}/infusion-steps`],
      ["PATCH", `${A}/infusion-steps/${id}`],
      ["POST", `${A}/handoffs`],
      ["PATCH", `${A}/handoffs/${id}`],
      ["GET", `${A}/mission-settings?missionId=${id}`],
      ["PUT", `${A}/mission-settings`],
      ["GET", `${A}/requests?missionId=${id}`],
      ["POST", `${A}/requests`],
      ["GET", `${A}/requests/${id}`],
      ["PATCH", `${A}/requests/${id}`], // take, give back, give to, withdraw, close
    ] as const) {
      expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: allow`);
    }
    // The two new static routes are not read as entry tables.
    expect(demoRuleFor(`${A}/requests`)?.route).toBe(`${A}/requests`);
    expect(demoRuleFor(`${A}/mission-settings`)?.route).toBe(`${A}/mission-settings`);
    expect(demoRuleFor(`${A}/requests/${id}`)?.route).toBe(`${A}/requests/[id]`);
  });

  test("a mission's drugs sheet is real in the visitor's own space, and is not read as an entry table", () => {
    for (const [method, path] of [
      ["GET", `${A}/drug-sheet?missionId=${id}`],
      ["GET", `${A}/drug-sheet?missionId=${id}&rowId=${id}`],
      ["PUT", `${A}/drug-sheet`],
      ["POST", `${A}/drug-sheet`],
    ] as const) {
      expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: allow`);
    }
    expect(demoRuleFor(`${A}/drug-sheet`)?.route).toBe(`${A}/drug-sheet`);
    expect(ruleByRoute.get(`${A}/drug-sheet`)).toMatchObject({ read: "allow", write: "allow" });
    expect(anesthesiaRoutes.find((r) => r.route === `${A}/drug-sheet`)?.methods.sort()).toEqual(["GET", "POST", "PUT"]);
  });

  test("the page for local staff: the links and their reports are real in the visitor's own space, by their own rules", () => {
    // The signed-in side: the people who keep a mission's drugs sheet.
    expect(demoDecision("GET", `${A}/drug-reports?missionId=${id}`)).toBe("allow");
    expect(demoDecision("POST", `${A}/drug-reports`)).toBe("allow");
    expect(demoRuleFor(`${A}/drug-reports`)?.route).toBe(`${A}/drug-reports`);
    expect(ruleByRoute.get(`${A}/drug-reports`)).toMatchObject({ read: "allow", write: "allow" });
    expect(anesthesiaRoutes.find((r) => r.route === `${A}/drug-reports`)?.methods.sort()).toEqual(["GET", "POST"]);
    // Outside sign-in: the check of a link, then the list and a send. Each has a rule written for
    // it, so the default for this page is a line someone chose and can change, not a silence.
    const P = "/api/mission-drug-report";
    const pageRoutes = routes.filter((r) => r.route.startsWith(`${P}/`));
    expect(pageRoutes.map((r) => `${r.route} ${[...r.methods].sort().join(",")}`)).toEqual([`${P}/[id] GET,POST`, `${P}/[id]/unlock POST`]);
    for (const [method, path, route] of [
      ["GET", `${P}/madeup-link`, `${P}/[id]`],
      ["POST", `${P}/madeup-link`, `${P}/[id]`],
      ["POST", `${P}/madeup-link/unlock`, `${P}/[id]/unlock`],
    ] as const) {
      expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: allow`);
      expect(demoRuleFor(path)?.route).toBe(route);
    }
    expect(ruleByRoute.get(`${P}/[id]`)).toMatchObject({ read: "allow", write: "allow" });
    expect(ruleByRoute.get(`${P}/[id]/unlock`)).toMatchObject({ write: "allow" });
  });

  test("the names to tick for a drugs sheet are read for real, and the route answers nothing but a read", () => {
    expect(demoDecision("GET", `${A}/drug-names?missionId=${id}`)).toBe("allow");
    expect(demoRuleFor(`${A}/drug-names`)?.route).toBe(`${A}/drug-names`);
    expect(ruleByRoute.get(`${A}/drug-names`)?.read).toBe("allow");
    // No write has a rule, because the route has no write: a name goes onto the sheet through the sheet's own save.
    expect(ruleByRoute.get(`${A}/drug-names`)?.write).toBeUndefined();
    expect(anesthesiaRoutes.find((r) => r.route === `${A}/drug-names`)?.methods).toEqual(["GET"]);
  });

  test("what was given in theatre is read for real, and the route answers nothing but a read", () => {
    expect(demoDecision("GET", `${A}/given?patientId=${id}`)).toBe("allow");
    expect(ruleByRoute.get(`${A}/given`)?.read).toBe("allow");
    expect(anesthesiaRoutes.find((r) => r.route === `${A}/given`)?.methods).toEqual(["GET"]);
  });

  test("the theatre list's facts are read for real, and the route answers nothing but a read", () => {
    expect(demoDecision("GET", `${A}/list-facts?missionId=${id}&from=2026-03-03&to=2026-03-03`)).toBe("allow");
    expect(ruleByRoute.get(`${A}/list-facts`)?.read).toBe("allow");
    expect(anesthesiaRoutes.find((r) => r.route === `${A}/list-facts`)?.methods).toEqual(["GET"]);
  });

  test("a mission's drugs are read for real, in the visitor's own space, and the route answers nothing but a read", () => {
    expect(demoDecision("GET", `${A}/mission-drugs?missionId=${id}`)).toBe("allow");
    expect(ruleByRoute.get(`${A}/mission-drugs`)?.read).toBe("allow");
    expect(ruleByRoute.get(`${A}/mission-drugs`)?.write).toBeUndefined();
    expect(anesthesiaRoutes.find((r) => r.route === `${A}/mission-drugs`)?.methods).toEqual(["GET"]);
    // The visitor's own space: both reads behind the route filter on the session's space.
    for (const file of ["missionUse.ts", "missionAskedFor.ts"]) {
      const source = readFileSync(join(import.meta.dir, "..", "anesthesia", file), "utf8");
      expect(`${file}: ${source.includes("demoSpaceFilter(")}`).toBe(`${file}: true`);
    }
  });

  test("the lists' history is read for real, and the route answers nothing but a read; neither list can be saved", () => {
    expect(demoDecision("GET", `${A}/list-changes`)).toBe("allow");
    expect(demoDecision("GET", `${A}/list-changes?list=drug_list`)).toBe("allow");
    expect(ruleByRoute.get(`${A}/list-changes`)?.read).toBe("allow");
    expect(anesthesiaRoutes.find((r) => r.route === `${A}/list-changes`)?.methods).toEqual(["GET"]);
    // So the history holds the seed's lines only, the same for every visitor.
    expect(demoDecision("POST", `${A}/drug-list`)).toBe("block");
    expect(demoDecision("POST", `${A}/templates`)).toBe("block");
    // The switch that lets leads change them is a field of the organization's profile: view only.
    expect(demoDecision("POST", "/api/admin/POST/org-profile")).toBe("block");
  });

  test("the limit table can be picked; the reset puts it back to none", () => {
    expect(demoDecision("GET", `${A}/limit-table`)).toBe("allow");
    expect(demoDecision("POST", `${A}/limit-table`)).toBe("allow");
  });

  test("what would change the record for every visitor is view only", () => {
    for (const route of [`${A}/clearance-setting`, `${A}/drug-list`, `${A}/templates`]) {
      expect(`GET ${route}: ${demoDecision("GET", route)}`).toBe(`GET ${route}: allow`);
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        expect(`${method} ${route}: ${demoDecision(method, route)}`).toBe(`${method} ${route}: block`);
      }
    }
  });

  test("the beta switches are shown and none can be moved", () => {
    expect(demoDecision("GET", "/api/admin/GET/beta-features")).toBe("allow");
    expect(demoDecision("POST", "/api/admin/POST/beta-features")).toBe("block");
  });

  test("no anesthesia route stores a file or sends anything outside the server", () => {
    const sources: string[] = anesthesiaRoutes.map((r) => r.file);
    for (const file of new Glob("lib/anesthesia/**/*.ts").scanSync({ cwd: webRoot })) {
      if (!file.endsWith(".test.ts")) sources.push(file);
    }
    sources.push("lib/betaFeatures.ts", "lib/org/surgeryClearance.ts");
    expect(sources.length).toBeGreaterThanOrEqual(12);
    const OUTSIDE = [
      ...STORE_CALLS,
      "storageService",
      "callTelegramBotApi(",
      "nodemailer",
      "sendEmail",
      "sendPush",
      "fetch(",
      "axios",
      "http://",
      "https://",
    ];
    const found: string[] = [];
    for (const file of sources) {
      const code = readFileSync(join(webRoot, file), "utf8")
        .split("\n")
        .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/*"))
        .join("\n");
      for (const call of OUTSIDE) if (code.includes(call)) found.push(`${file}: ${call}`);
    }
    expect(found).toEqual([]);
    expect(anesthesiaRoutes.filter((r) => r.uploads).map((r) => r.route)).toEqual([]);
  });
});

describe("whoever the visitor entered as", () => {
  // A visitor enters as the demo admin or as the demo doctor (DEMO_ROLES in ./info). The
  // policy must give both the same answers: it is asked before any session is read.
  test("the policy cannot know: it takes a method and an address, and imports nothing", () => {
    expect(demoDecision.length).toBe(2);
    expect(demoRuleFor.length).toBe(1);
    const source = readFileSync(join(webRoot, "lib/demo/policy.ts"), "utf8");
    const code = source.split("\n").filter((line) => !line.trim().startsWith("//"));
    expect(code.filter((line) => /^\s*import\b|\brequire\(/.test(line))).toEqual([]);
  });

  test("both ways in are one address each, whatever role is asked for", () => {
    expect(demoDecision("POST", "/api/demo/session")).toBe("allow");
    expect(demoDecision("POST", "/api/auth/callback/demo")).toBe("allow");
  });

  test("the visitor check answers, and is not a write the reset has to undo", () => {
    expect(demoDecision("POST", "/api/demo/visitor")).toBe("allow");
    expect(demoRuleFor("/api/demo/visitor")?.write).toBe("allow");
    expect(countsAsDemoWrite("POST", "/api/demo/visitor")).toBe(false);
  });

  test("a visitor's own admin rights: the request reaches its route, which decides whose they are", () => {
    expect(demoDecision("POST", "/api/demo/me")).toBe("allow");
    expect(demoRuleFor("/api/demo/me")?.write).toBe("allow");
    // The visitor's own account outlives the reset, so this is not a write the reset undoes.
    expect(countsAsDemoWrite("POST", "/api/demo/me")).toBe(false);
  });

  test("admin rights don't open what the demo blocks: the routes that give them to others stay blocked", () => {
    for (const path of [
      "/api/admin/POST/admin-mgmt-add",
      "/api/admin/POST/admin-mgmt-remove",
      "/api/admin/management",
      "/api/admin/POST/create-user",
      "/api/admin/POST/deny-existing-users",
      "/api/admin/POST/sign-out-phones",
    ]) {
      expect(`${path}: ${demoDecision("POST", path)}`).toBe(`${path}: block`);
    }
  });

  test("what only a Doctor account may do is open to every visitor already, or blocked", () => {
    // Writing the anesthesia record: real, the reset undoes it.
    expect(demoDecision("POST", "/api/anesthesia/assessments")).toBe("allow");
    expect(demoDecision("POST", "/api/anesthesia/cases")).toBe("allow");
    // A doctor's license is a stored file.
    expect(demoDecision("POST", "/api/upload-license")).toBe("block");
  });
});

describe("OpenEMR compatibility on a demo", () => {
  test("data exchange: views answer, changes and outside servers don't", () => {
    for (const path of [
      "/api/admin/data-exchange/jobs",
      "/api/admin/data-exchange/jobs/abc",
      "/api/admin/data-exchange/connection",
      "/api/admin/data-exchange/auto-send",
      "/api/admin/data-exchange/auto-send/patients",
      "/api/admin/data-exchange/api-clients",
      "/api/admin/data-exchange/practitioners",
      "/api/admin/GET/code-list-notices",
    ]) {
      expect(`${path}: ${demoDecision("GET", path)}`).toBe(`${path}: allow`);
    }
    for (const [method, path] of [
      ["POST", "/api/admin/data-exchange/jobs"],
      ["POST", "/api/admin/data-exchange/jobs/abc/step"],
      // Finds any patient on the server, for a new job (which a demo never starts).
      ["GET", "/api/admin/data-exchange/lookup"],
      ["GET", "/api/admin/data-exchange/jobs/abc/files/Patient"],
      ["POST", "/api/admin/data-exchange/connection"],
      ["DELETE", "/api/admin/data-exchange/connection"],
      ["GET", "/api/admin/data-exchange/connection/sign-in"],
      ["GET", "/api/admin/data-exchange/connection/callback"],
      ["POST", "/api/admin/data-exchange/connection/certificate"],
      ["POST", "/api/admin/data-exchange/connection/send"],
      ["POST", "/api/admin/data-exchange/connection/pull"],
      ["PUT", "/api/admin/data-exchange/auto-send"],
      ["POST", "/api/admin/data-exchange/auto-send/tick"],
      ["POST", "/api/admin/data-exchange/api-clients"],
      ["POST", "/api/admin/data-exchange/api-clients/abc/revoke"],
      ["POST", "/api/data-exchange/internal/auto-send/tick"],
    ] as const) {
      expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: block`);
    }
  });

  test("command-line keys: blocked whole, only the handshake answers", () => {
    for (const [method, path] of [
      ["GET", "/api/admin/data-exchange/cli-keys"],
      ["POST", "/api/admin/data-exchange/cli-keys"],
      ["DELETE", "/api/admin/data-exchange/cli-keys/abc"],
      ["POST", "/api/cli/pair"],
      ["POST", "/api/cli/token"],
      ["GET", "/api/cli/keys/self"],
      ["DELETE", "/api/cli/keys/self"],
    ] as const) {
      expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: block`);
    }
    expect(demoDecision("GET", "/api/cli/info")).toBe("allow");
  });

  test("the FHIR API is blocked at every depth ([[...path]] takes none or more)", () => {
    for (const path of ["/api/fhir", "/api/fhir/metadata", "/api/fhir/Patient/abc", "/api/fhir/auth/token"]) {
      for (const method of ["GET", "POST", "DELETE"]) {
        expect(`${method} ${path}: ${demoDecision(method, path)}`).toBe(`${method} ${path}: block`);
      }
    }
    expect(demoDecision("GET", "/api/fhirx")).toBe("allow");
  });

  test("charts' own rows stay real: lists, visits, readings and the chart's FHIR file", () => {
    expect(demoDecision("POST", "/api/patient/abc/list-items")).toBe("allow");
    expect(demoDecision("POST", "/api/patient/abc/encounters")).toBe("allow");
    expect(demoDecision("PATCH", "/api/patient/abc/observations/def")).toBe("allow");
    expect(demoDecision("GET", "/api/patient/abc/export/fhir")).toBe("allow");
    expect(demoDecision("GET", "/api/codes/search")).toBe("allow");
  });
});
