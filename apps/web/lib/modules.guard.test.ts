// apps/web/lib/modules.guard.test.ts
//
// Guard for the organization modules seam (docs/features/org-modules/README.md, Phase 0, D1,
// D10, D12). Every web and server entry point of the surgery and anesthesia record modules asks
// the seam: lib/modules.ts on the server, components/modules (useModule, ModuleGate,
// ModuleOffPage) on the client. This file parses the code with the TypeScript compiler (comments
// never count) and fails when a surface bypasses the seam:
//
//   beta-read     a read of the Beta switches outside the seam: `.betaFeatures`,
//                 `ANESTHESIA_RECORD_FEATURE`, `isBetaFeatureEnabled`, `enabledBetaFeatures`
//   import        a file outside a module's folders imports from them without asking the seam
//   link          a written-out link to a module page (/my-cases, /theatre-list,
//                 /anesthesia-settings) that is not inside a branch the seam decides
//   route         a route of the two modules that imports neither gate (lib/my-cases/http.ts,
//                 lib/anesthesia/http.ts)
//   required      a place the plan names (gates, pages, sweep, sender, profile builders) whose
//                 function no longer asks the seam
//
// The allow-list below names each exception with its file, kind, exact count and reason; an
// entry that no longer matches fails too, so the list can't go stale. Adding an entry is a
// decision: say why in the reason.
//
// What it cannot see: a link built at run time (anesthesiaSettingsPath(), noticeLink()), a
// branch whose polarity is reversed (`off ? <Page/> : null` counts as decided by the seam), and
// a file that asks the seam for one surface and imports a second one ungated (imports are
// judged per file). Module folders themselves (inside My cases and the anesthesia record) are
// not scanned for imports or links: they are reached only through the gated entry points.

import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";
import ts from "typescript";

const WEB = join(import.meta.dir, "..");
const ROOTS = ["app", "components", "lib", "hooks", "utils", "stores"];

/** Folders whose files ARE a module (reached only through gated entry points). */
const MODULE_DIRS = [
  "components/my-cases/",
  "components/anesthesia-list/",
  "components/anesthesia-settings/",
  "components/patient-chart/anesthesia/",
  "components/patient-chart/cases/",
  "components/adminDashboard/sections/missions/cases/",
  "components/adminDashboard/sections/beta-features/anesthesia/",
];
/** Server folders of the modules: behind the two gates, not scanned for links. */
const SERVER_MODULE_DIRS = [
  "lib/my-cases/",
  "lib/anesthesia/",
  "lib/anesthesia-settings/",
  "app/api/my-cases/",
  "app/api/cli/cases/",
  "app/api/anesthesia/",
  "app/api/anesthesia-settings/",
];
/** The seam itself, and the Beta switch's own code (lib/betaFeatures.ts is what the seam reads). */
const SEAM_FILES = ["lib/modules.ts", "lib/betaFeatures.ts", "components/modules/useModule.ts", "components/modules/ModuleGate.tsx", "components/modules/ModuleOffPage.tsx"];
const SEAM_SOURCES = ["@/lib/modules", "@/components/modules/useModule", "@/components/modules/ModuleGate", "@/components/modules/ModuleOffPage"];
const SEAM_CALLS = new Set(["useModule", "useModules", "isModuleEnabled", "moduleOffRefusal", "enabledModules", "profileSwitches"]);
const SEAM_ELEMENTS = new Set(["ModuleGate", "ModuleOffPage"]);
const BETA_NAMES = new Set(["ANESTHESIA_RECORD_FEATURE", "isBetaFeatureEnabled", "enabledBetaFeatures"]);
const PAGE_LINK = /^\/(my-cases|theatre-list|anesthesia-settings)(\/|\?|$)/;
const GATE_SOURCES = ["@/lib/my-cases/http", "@/lib/anesthesia/http"];
const ROUTE_DIRS = ["app/api/my-cases/", "app/api/cli/cases/", "app/api/anesthesia/", "app/api/anesthesia-settings/"];

type Kind = "beta-read" | "import" | "link" | "route" | "required";
interface Finding {
  file: string;
  kind: Kind;
  what: string;
}

const inModule = (file: string) => MODULE_DIRS.some((d) => file.startsWith(d));
const inServerModule = (file: string) => SERVER_MODULE_DIRS.some((d) => file.startsWith(d));

/** Resolves an import specifier to a path under apps/web (no extension), or null. */
function resolveSpecifier(from: string, spec: string): string | null {
  if (spec.startsWith("@/")) return spec.slice(2);
  if (spec.startsWith(".")) return relative(WEB, join(WEB, from, "..", spec));
  return null;
}

/** Identifiers bound to the seam in this file: imports from the seam's modules. */
function seamImports(sf: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue;
    const spec = st.moduleSpecifier.text;
    const isSeam = SEAM_SOURCES.includes(spec) || /^\.\.?\/(useModule|ModuleGate|ModuleOffPage)$/.test(spec);
    const bindings = st.importClause?.namedBindings;
    if (!isSeam) continue;
    if (st.importClause?.name) names.add(st.importClause.name.text);
    if (bindings && ts.isNamedImports(bindings)) for (const el of bindings.elements) names.add(el.name.text);
  }
  return names;
}

function isSeamCall(node: ts.Node, seam: Set<string>): boolean {
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
    return SEAM_CALLS.has(node.expression.text) && seam.has(node.expression.text);
  }
  if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName)) {
    return SEAM_ELEMENTS.has(node.tagName.text) && seam.has(node.tagName.text);
  }
  return false;
}

function containsSeamCall(node: ts.Node, seam: Set<string>): boolean {
  let found = false;
  const visit = (n: ts.Node) => {
    if (found) return;
    if (isSeamCall(n, seam)) found = true;
    else ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

/** Names of variables whose value comes straight from a seam call (`const on = useModule(...)`). */
function seamValues(sf: ts.SourceFile, seam: Set<string>): Set<string> {
  const names = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && containsSeamCall(n.initializer, seam)) {
      names.add(n.name.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return names;
}

function mentions(node: ts.Node, names: Set<string>, seam: Set<string>): boolean {
  let found = false;
  const visit = (n: ts.Node) => {
    if (found) return;
    if ((ts.isIdentifier(n) && names.has(n.text)) || isSeamCall(n, seam)) found = true;
    else ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

/** Is this node inside a branch the seam decides (an if, a ?:, an && or a <ModuleGate>)? */
function decidedBySeam(node: ts.Node, values: Set<string>, seam: Set<string>): boolean {
  let child: ts.Node = node;
  for (let p = node.parent; p; child = p, p = p.parent) {
    if (ts.isIfStatement(p) && child !== p.expression && mentions(p.expression, values, seam)) return true;
    if (ts.isConditionalExpression(p) && child !== p.condition && mentions(p.condition, values, seam)) return true;
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && child === p.right && mentions(p.left, values, seam)) return true;
    if (ts.isJsxElement(p) && isSeamCall(p.openingElement, seam)) return true;
  }
  return false;
}

function isInImport(node: ts.Node): boolean {
  for (let p = node.parent; p; p = p.parent) if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
  return false;
}

/** All findings for one file. Pure: tests below run it on probe strings. */
export function scanSource(file: string, code: string): Finding[] {
  if (SEAM_FILES.includes(file)) return [];
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const seam = seamImports(sf);
  const values = seamValues(sf, seam);
  const asksSeam = containsSeamCall(sf, seam);
  const out: Finding[] = [];

  const visit = (n: ts.Node) => {
    // beta-read
    if (ts.isPropertyAccessExpression(n) && n.name.text === "betaFeatures") {
      out.push({ file, kind: "beta-read", what: n.getText(sf) });
    } else if (ts.isIdentifier(n) && BETA_NAMES.has(n.text) && !isInImport(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) {
      out.push({ file, kind: "beta-read", what: n.text });
    }
    // import (static, re-export and dynamic)
    let spec: string | null = null;
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      const typeOnly = ts.isImportDeclaration(n) ? n.importClause?.isTypeOnly : n.isTypeOnly;
      if (!typeOnly) spec = n.moduleSpecifier.text;
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
      spec = n.arguments[0].text;
    }
    if (spec && !inModule(file)) {
      const target = resolveSpecifier(file, spec);
      if (target && MODULE_DIRS.some((d) => (target + "/").startsWith(d) || target.startsWith(d)) && !asksSeam) {
        out.push({ file, kind: "import", what: spec });
      }
    }
    // link
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n)) && PAGE_LINK.test(n.text)) {
      if (!inModule(file) && !inServerModule(file) && !isInImport(n) && !decidedBySeam(n, values, seam)) {
        out.push({ file, kind: "link", what: n.text });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);

  // route
  if (ROUTE_DIRS.some((d) => file.startsWith(d)) && file.endsWith("/route.ts")) {
    const gated = sf.statements.some(
      (st) => ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && GATE_SOURCES.includes(st.moduleSpecifier.text),
    );
    if (!gated) out.push({ file, kind: "route", what: "imports neither gate" });
  }
  return out;
}

/** The function `name` in this file asks the seam (a declaration or a const arrow/function). */
export function functionAsksSeam(file: string, code: string, name: string): boolean {
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const seam = seamImports(sf);
  let found: ts.Node | null = null;
  const visit = (n: ts.Node) => {
    if (found) return;
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name && n.name.getText(sf) === name) found = n;
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name) found = n;
    else ts.forEachChild(n, visit);
  };
  visit(sf);
  return found !== null && containsSeamCall(found, seam);
}

// ── The real tree ───────────────────────────────────────────────────────────────────────────

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === "__fixtures__") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const ALLOWED: { file: string; kind: Kind; count: number; reason: string }[] = [
  {
    file: "app/layout.tsx",
    kind: "beta-read",
    count: 2,
    reason: "Profile builder: passes the Beta keys from profileSwitches() into useOrg() (they stay in the profile).",
  },
  {
    file: "lib/org/index.ts",
    kind: "beta-read",
    count: 1,
    reason: "Profile builder: passes the Beta keys from profileSwitches() into GET /api/org/profile.",
  },
  {
    file: "components/adminDashboard/sections/beta-features/BetaFeaturesView.tsx",
    kind: "beta-read",
    count: 1,
    reason: "The Beta switch's own admin section shows the anesthesia settings card from its switch row; Phase 1 adds \"needs surgery\" there.",
  },
  {
    file: "components/adminDashboard/sections/beta-features/BetaFeaturesView.tsx",
    kind: "import",
    count: 1,
    reason: "Same section: mounts its anesthesia settings card while the switch it lists is on (admin API, not the profile).",
  },
  {
    file: "app/api/anesthesia/mission-settings/route.ts",
    kind: "beta-read",
    count: 2,
    reason: "GET reads the Beta switch by name, and lib/anesthesia/leadRights.guard.test.ts (anesthesia thread) pins that call; move it with that guard.",
  },
  {
    file: "lib/demo/policy.ts",
    kind: "beta-read",
    count: 2,
    reason: "Not a read: WHY.betaFeatures is the key of a sentence in the demo policy table (the Beta admin routes).",
  },
  {
    file: "components/start-here/StartHereView.tsx",
    kind: "import",
    count: 1,
    reason: "Imports only the Beta badge; the anesthesia row itself is decided by useStartHere(), which asks the seam.",
  },
  {
    file: "components/adminDashboard/sections/beta-features/BetaFeatureRow.tsx",
    kind: "import",
    count: 1,
    reason: "Imports only the Beta badge for the Beta switch list.",
  },
  {
    file: "components/user-profile/settings/view/TimeDisplaySetting.tsx",
    kind: "import",
    count: 3,
    reason: "Mounted only inside <ModuleGate module=\"surgery\"> in UserSettingsView.tsx; imports My cases' time helpers.",
  },
];

describe("the scanner, on probe strings", () => {
  test("finds a Beta read, ignores comments and imports", () => {
    const code = `import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";\n// betaFeatures.includes(x)\nconst on = (useOrg().betaFeatures ?? []).includes(ANESTHESIA_RECORD_FEATURE);`;
    expect(scanSource("components/x/A.tsx", code).map((f) => f.kind)).toEqual(["beta-read", "beta-read"]);
  });

  test("an import from a module folder needs a seam call in the file", () => {
    const bare = `import { getSettings } from "@/components/my-cases/casesApi";\nexport const f = () => getSettings("m");`;
    expect(scanSource("components/x/A.tsx", bare)).toEqual([{ file: "components/x/A.tsx", kind: "import", what: "@/components/my-cases/casesApi" }]);
    const asked = `import { getSettings } from "@/components/my-cases/casesApi";\nimport { useModule } from "@/components/modules/useModule";\nexport function F() { const on = useModule("surgery"); return on ? getSettings("m") : null; }`;
    expect(scanSource("components/x/A.tsx", asked)).toEqual([]);
  });

  test("relative imports into a module folder count, type-only imports don't", () => {
    expect(scanSource("components/patient-chart/V.tsx", `import S from "./cases/PatientCasesSection";`).map((f) => f.kind)).toEqual(["import"]);
    expect(scanSource("components/patient-chart/V.tsx", `import type { T } from "./cases/types";`)).toEqual([]);
  });

  test("a same-named function that is not the seam's does not count", () => {
    const code = `import { getSettings } from "@/components/my-cases/casesApi";\nconst useModule = (_: string) => true;\nexport function F() { return useModule("surgery") ? getSettings("m") : null; }`;
    expect(scanSource("components/x/A.tsx", code).map((f) => f.kind)).toEqual(["import"]);
  });

  test("a page link counts only inside a branch the seam decides", () => {
    const head = `import { useModule } from "@/components/modules/useModule";\n`;
    expect(scanSource("components/x/A.tsx", head + `export function F() { const on = useModule("surgery"); return [on ? "/my-cases" : null]; }`)).toEqual([]);
    expect(scanSource("components/x/A.tsx", head + `export function F() { const on = useModule("surgery"); const l: string[] = []; if (on) { l.push("/theatre-list"); } return l; }`)).toEqual([]);
    expect(scanSource("components/x/A.tsx", head + `export function F() { useModule("surgery"); return ["/my-cases"]; }`).map((f) => f.kind)).toEqual(["link"]);
    expect(scanSource("components/x/A.tsx", `export const L = { href: "/anesthesia-settings/org" };`).map((f) => f.kind)).toEqual(["link"]);
    expect(scanSource("components/x/A.tsx", `export const L = "/my-casesx";`)).toEqual([]);
  });

  test("inside <ModuleGate> is decided by the seam", () => {
    const code = `import { ModuleGate } from "@/components/modules/ModuleGate";\nexport const F = () => <ModuleGate module="surgery"><a href="/my-cases">x</a></ModuleGate>;`;
    expect(scanSource("components/x/A.tsx", code)).toEqual([]);
  });

  test("a module route must import a gate", () => {
    expect(scanSource("app/api/my-cases/x/route.ts", `export async function GET() { return new Response("x"); }`).map((f) => f.kind)).toEqual(["route"]);
    expect(scanSource("app/api/my-cases/x/route.ts", `import { withMyCasesSession } from "@/lib/my-cases/http";`)).toEqual([]);
  });

  test("functionAsksSeam finds the call inside the named function only", () => {
    const code = `import { isModuleEnabled } from "@/lib/modules";\nexport async function a() { return isModuleEnabled("surgery"); }\nexport async function b() { return true; }`;
    expect(functionAsksSeam("lib/x.ts", code, "a")).toBe(true);
    expect(functionAsksSeam("lib/x.ts", code, "b")).toBe(false);
  });
});

describe("the web app asks the modules seam", () => {
  const files = ROOTS.flatMap((root) => sourceFiles(join(WEB, root)));
  const findings = files.flatMap((path) => scanSource(relative(WEB, path), readFileSync(path, "utf8")));
  const counted = new Map<string, number>();
  for (const f of findings) counted.set(`${f.file} ${f.kind}`, (counted.get(`${f.file} ${f.kind}`) ?? 0) + 1);

  test("every bypass is on the allow-list, with its exact count", () => {
    const unlisted = findings.filter((f) => !ALLOWED.some((a) => a.file === f.file && a.kind === f.kind));
    expect(unlisted).toEqual([]);
    for (const a of ALLOWED) {
      expect({ file: a.file, kind: a.kind, count: counted.get(`${a.file} ${a.kind}`) ?? 0 }).toEqual({ file: a.file, kind: a.kind, count: a.count });
    }
  });

  test("each allow-list line says why", () => {
    for (const a of ALLOWED) expect({ file: a.file, said: a.reason.length > 30 }).toEqual({ file: a.file, said: true });
  });

  test("every route of the two modules is behind one of the two gates (47 today)", () => {
    const routes = files.map((p) => relative(WEB, p)).filter((f) => ROUTE_DIRS.some((d) => f.startsWith(d)) && f.endsWith("/route.ts"));
    expect(routes.length).toBe(47);
  });

  // Places the plan names (Phase 0): each function must ask the seam.
  const REQUIRED: { file: string; fn: string; what: string }[] = [
    { file: "lib/my-cases/http.ts", fn: "gate", what: "the My cases gate (29 routes)" },
    { file: "lib/anesthesia/http.ts", fn: "featureGate", what: "the anesthesia gate (writeGate, listWriteGate)" },
    { file: "lib/my-cases/sweep.ts", fn: "runMyCasesSweep", what: "the reminder sweep" },
    { file: "lib/NotificationService.ts", fn: "send", what: "the notice sender (D12)" },
    { file: "lib/org/index.ts", fn: "getPublicOrgProfile", what: "the API's profile builder" },
    { file: "app/layout.tsx", fn: "RootLayout", what: "the layout's profile builder" },
    { file: "app/my-cases/page.tsx", fn: "MyCasesPage", what: "the My cases page" },
    { file: "app/theatre-list/page.tsx", fn: "TheatreListPage", what: "the Theatre list page" },
    { file: "app/anesthesia-settings/[missionId]/page.tsx", fn: "AnesthesiaSettingsRoute", what: "the Anesthesia settings page" },
    { file: "lib/anesthesia-settings/open.ts", fn: "openSettingsPage", what: "the Anesthesia settings page's opener" },
    { file: "components/home/Home.tsx", fn: "HomeContent", what: "the Home tile" },
    { file: "components/home/Home.tsx", fn: "Home", what: "the start-screen redirect" },
    { file: "components/ui/bottom-menu.tsx", fn: "BottomMenu", what: "the bottom menu" },
    { file: "components/ui/userDrawer.tsx", fn: "UserDrawer", what: "the user drawer" },
    { file: "components/patient-chart/PatientViewModel.tsx", fn: "PatientDashboardContent", what: "the chart's Cases and Anesthesia sections" },
    { file: "components/patient-dashboard/DashboardView.tsx", fn: "DashboardView", what: "the clearing dialog" },
    { file: "components/patient-dashboard/viewModel/usePatientMutations.ts", fn: "usePatientMutations", what: "the start of a case from the dashboard" },
    { file: "components/user-profile/settings/UserSettingsView.tsx", fn: "UserSettingsView", what: "Start screen and time display settings" },
    { file: "components/user-profile/NotificationSettings.tsx", fn: "NotificationSettings", what: "the Case list notice switch" },
    { file: "components/user-profile/MissionInfoSheet.tsx", fn: "MissionInfoSheet", what: "the mission sheet's case markers" },
    { file: "components/adminDashboard/sections/missions/MissionsManagementView.tsx", fn: "MissionsManagementView", what: "the mission row's Cases settings" },
    { file: "components/patient-chart/Medications/GivenInTheatre.tsx", fn: "GivenInTheatre", what: "Given in theatre" },
    { file: "components/patient-chart/PatientNotes/forms/FillFromCase.tsx", fn: "FillFromCase", what: "Fill from case" },
    { file: "components/start-here/useStartHere.ts", fn: "useStartHere", what: "Start here's anesthesia row" },
    { file: "components/anesthesia-list/RequestsQueue.tsx", fn: "useRequestsQueue", what: "the requests queue" },
    { file: "components/anesthesia-settings/AnesthesiaSettingsLink.tsx", fn: "AnesthesiaSettingsLink", what: "the Anesthesia settings link" },
  ];

  test("every place the plan names asks the seam", () => {
    for (const r of REQUIRED) {
      const code = readFileSync(join(WEB, r.file), "utf8");
      expect({ ...r, asks: functionAsksSeam(r.file, code, r.fn) }).toEqual({ ...r, asks: true });
    }
  });
});
