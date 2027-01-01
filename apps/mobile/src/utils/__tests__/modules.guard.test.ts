// apps/mobile/src/utils/__tests__/modules.guard.test.ts
//
// Guard for the organization modules seam on the phone (docs/features/org-modules/README.md,
// Phase 0, D1, D10, D12), the twin of the web's apps/web/lib/modules.guard.test.ts. Every phone
// entry point of the surgery and anesthesia record modules asks the seam: hooks/useModule.ts
// (useModule, useModules, moduleOnNow, modulesOnNow), its wrapper hooks/useAnesthesiaFeature.ts,
// the shared rule (`isModuleOn`, `modulesOn` from @firstline/shared/modules) and
// components/modules/ModuleOffScreen.tsx (moduleScreen). This file parses the code with the
// TypeScript compiler (comments never count) and fails when a surface bypasses the seam:
//
//   beta-read   a read of the Beta switches outside the seam: `.betaFeatures`,
//               `ANESTHESIA_RECORD_FEATURE`, `isBetaFeatureOn`, `isAnesthesiaOn`
//   import      a file outside a module's screen folders imports from them without asking the
//               seam anywhere in the file
//   link        a way to open a module screen written as a value (a screen name such as
//               'MyCases' or 'AnesthesiaStart', a link path such as 'my-cases') that is not
//               inside a branch the seam decides. A stack screen counts as decided when its
//               `component` is a gated one (moduleScreen)
//   required    a place the plan names (Home tile, stack, start screen, chart entries,
//               dashboard, Settings rows, notice targets, the local reminder) whose function
//               no longer asks the seam
//
// The allow-list below names each exception with its file, kind, exact count and reason; an
// entry that no longer matches fails too, so the list can't go stale. Adding an entry is a
// decision: say why in the reason.
//
// What it cannot see: a screen name built at run time, a branch whose polarity is reversed
// (`off ? 'MyCases' : null` counts as decided), an early `return` before the link (write the
// link inside the `if`), and a file that asks the seam for one surface and imports a second
// one ungated (imports are judged per file). Module folders themselves (My cases and the
// anesthesia record, screens and their logic) are not scanned for imports or links: they are
// reached only through the gated entry points.
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

const SRC = path.join(__dirname, '..', '..');
const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', 'assets', 'testing']);

/** Screen folders that ARE a module: reached only through gated entry points. */
const MODULE_UI_DIRS = [
  'components/my-cases/',
  'screens/my-cases/',
  'components/patient-chart/anesthesia/',
  'components/patient-chart/cases/',
  'components/anesthesia-list/',
  'screens/anesthesia/',
];
/** A module's own logic: called only from the module's screens or a seam-decided branch. */
const MODULE_LOGIC = [/^utils\/myCases\//, /^utils\/anesthesia\//, /^services\/myCases/, /^services\/anesthesia/, /^hooks\/useMyCases/, /^hooks\/useAnesthesia(?!Feature)/];
/** The seam itself. */
const SEAM_FILES = ['hooks/useModule.ts', 'hooks/useAnesthesiaFeature.ts', 'components/modules/ModuleOffScreen.tsx'];
/** Imports that bind the seam (resolved under src, or the shared package's subpath). */
const SEAM_SOURCES = ['hooks/useModule', 'hooks/useAnesthesiaFeature', 'components/modules/ModuleOffScreen', '@firstline/shared/modules'];
const SEAM_CALLS = new Set(['useModule', 'useModules', 'moduleOnNow', 'modulesOnNow', 'useAnesthesiaFeature', 'moduleScreen', 'isModuleOn', 'modulesOn']);
const SEAM_ELEMENTS = new Set(['ModuleOffScreen', 'ModuleOffRoute']);
const BETA_NAMES = new Set(['ANESTHESIA_RECORD_FEATURE', 'isBetaFeatureOn', 'isAnesthesiaOn']);
/** The stack screens of the two modules (navigation/PatientStackNavigator.tsx). */
const MODULE_SCREENS = new Set(['MyCases', 'TheatreList', 'AnesthesiaStart', 'AnesthesiaCase', 'AnesthesiaCases', 'AnesthesiaLimits']);
/** Their link paths (navigation/MainNavigator.tsx `linking`); API paths start with a slash. */
const MODULE_PATH = /^(my-cases|theatre-list)(\/|\?|$)/;

type Kind = 'beta-read' | 'import' | 'link';
interface Finding {
  file: string;
  kind: Kind;
  what: string;
}

const inModuleUi = (file: string) => MODULE_UI_DIRS.some((d) => file.startsWith(d));
const inModuleLogic = (file: string) => MODULE_LOGIC.some((r) => r.test(file));

/** An import specifier as a path under src (no extension), or the package name. */
function resolveSpecifier(from: string, spec: string): string {
  if (spec.startsWith('.')) return path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  if (spec.startsWith('@/')) return spec.slice(2);
  return spec;
}

function kindOf(file: string): ts.ScriptKind {
  return file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

/** Identifiers bound to the seam in this file: imports from the seam's modules. */
function seamImports(file: string, sf: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue;
    if (!SEAM_SOURCES.includes(resolveSpecifier(file, st.moduleSpecifier.text))) continue;
    if (st.importClause?.name) names.add(st.importClause.name.text);
    const bindings = st.importClause?.namedBindings;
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

function bindingNames(name: ts.BindingName, out: Set<string>): void {
  if (ts.isIdentifier(name)) out.add(name.text);
  else for (const el of name.elements) if (!ts.isOmittedExpression(el)) bindingNames(el.name, out);
}

/**
 * Names whose value comes from a seam call: `const on = useModule(...)`,
 * `const { enabled } = useAnesthesiaFeature()`, `const Gated = moduleScreen(...)`.
 */
function seamValues(sf: ts.SourceFile, seam: Set<string>): Set<string> {
  const names = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && n.initializer && containsSeamCall(n.initializer, seam)) bindingNames(n.name, names);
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

/** Is this node inside a branch the seam decides (an if, a ?:, an &&, or a gated screen)? */
function decidedBySeam(node: ts.Node, values: Set<string>, seam: Set<string>): boolean {
  let child: ts.Node = node;
  for (let p = node.parent; p; child = p, p = p.parent) {
    if (ts.isIfStatement(p) && child !== p.expression && mentions(p.expression, values, seam)) return true;
    if (ts.isConditionalExpression(p) && child !== p.condition && mentions(p.condition, values, seam)) return true;
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && child === p.right && mentions(p.left, values, seam)) return true;
    // <Stack.Screen name="MyCases" component={MyCasesGated} />: decided by its component.
    if (ts.isJsxAttributes(p)) {
      const gated = p.properties.some(
        (a) => ts.isJsxAttribute(a) && a.name.getText() === 'component' && !!a.initializer && mentions(a.initializer, values, seam),
      );
      if (gated) return true;
    }
  }
  return false;
}

function isInImport(node: ts.Node): boolean {
  for (let p = node.parent; p; p = p.parent) if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
  return false;
}

/** A string that names a screen without opening it: a type, a `case` label, a comparison. */
function isNotAValue(node: ts.Node): boolean {
  const p = node.parent;
  if (ts.isLiteralTypeNode(p)) return true;
  if (ts.isCaseClause(p) && p.expression === node) return true;
  if (ts.isBinaryExpression(p)) {
    const op = p.operatorToken.kind;
    return op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken;
  }
  return false;
}

/** A declaration's own name (`function isAnesthesiaOn`), not a use of it. */
function isDeclarationName(node: ts.Identifier): boolean {
  const p = node.parent;
  return (ts.isFunctionDeclaration(p) || ts.isVariableDeclaration(p)) && p.name === node;
}

/** All findings for one file (a path under src). Pure: the tests below run it on probe strings. */
export function scanSource(file: string, code: string): Finding[] {
  if (SEAM_FILES.includes(file)) return [];
  // Module folders are reached only through gated entry points: their imports and links are
  // not judged. Beta reads are judged everywhere.
  const moduleCode = inModuleUi(file) || inModuleLogic(file);
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, kindOf(file));
  const seam = seamImports(file, sf);
  const values = seamValues(sf, seam);
  const asksSeam = containsSeamCall(sf, seam);
  const out: Finding[] = [];

  const visit = (n: ts.Node) => {
    // beta-read
    if (ts.isPropertyAccessExpression(n) && n.name.text === 'betaFeatures') {
      out.push({ file, kind: 'beta-read', what: n.getText(sf) });
    } else if (
      ts.isIdentifier(n) &&
      BETA_NAMES.has(n.text) &&
      !isInImport(n) &&
      !isDeclarationName(n) &&
      !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)
    ) {
      out.push({ file, kind: 'beta-read', what: n.text });
    }
    // import (static, re-export, dynamic and require)
    let spec: string | null = null;
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      const typeOnly = ts.isImportDeclaration(n) ? n.importClause?.isTypeOnly : n.isTypeOnly;
      if (!typeOnly) spec = n.moduleSpecifier.text;
    } else if (
      ts.isCallExpression(n) &&
      (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require')) &&
      n.arguments[0] &&
      ts.isStringLiteral(n.arguments[0])
    ) {
      spec = n.arguments[0].text;
    }
    if (spec && !asksSeam && !moduleCode) {
      const target = resolveSpecifier(file, spec);
      if (inModuleUi(`${target}/`) || inModuleUi(target)) out.push({ file, kind: 'import', what: spec });
    }
    // link
    if (!moduleCode && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && (MODULE_SCREENS.has(n.text) || MODULE_PATH.test(n.text))) {
      if (!isInImport(n) && !isNotAValue(n) && !decidedBySeam(n, values, seam)) out.push({ file, kind: 'link', what: n.text });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The function or method `name` in this file asks the seam. */
export function functionAsksSeam(file: string, code: string, name: string): boolean {
  const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, kindOf(file));
  const seam = seamImports(file, sf);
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

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const rel = (full: string) => path.relative(SRC, full).split(path.sep).join('/');

const ALLOWED: { file: string; kind: Kind; count: number; reason: string }[] = [
  {
    file: 'navigation/MainNavigator.tsx',
    kind: 'link',
    count: 2,
    reason: 'The deep link paths my-cases and theatre-list/:missionId stay: they open the gated stack screens, which show the switched-off screen while surgery is off (D10).',
  },
  {
    file: 'utils/orgProfile.ts',
    kind: 'beta-read',
    count: 2,
    reason: 'Profile parser: copies the Beta keys of /api/org/profile into the cached profile, which the seam then reads.',
  },
  {
    file: 'viewModels/admin/useBetaFeaturesViewModel.ts',
    kind: 'beta-read',
    count: 1,
    reason: "The Beta switch's own admin section: reads its switch row from the admin API (not the profile) to show the anesthesia settings card.",
  },
  {
    file: 'components/admin/sections/betaFeatures/BetaFeaturesView.tsx',
    kind: 'beta-read',
    count: 1,
    reason: 'Same section: draws the anesthesia settings card under the switch row it lists; Phase 1 adds "needs surgery" there.',
  },
  {
    file: 'components/admin/sections/betaFeatures/BetaFeaturesView.tsx',
    kind: 'import',
    count: 2,
    reason: "Same section: the record's limit table view and its parts (badge, buttons), shown under the Beta switch row they belong to.",
  },
  {
    file: 'components/admin/sections/betaFeatures/AnesthesiaSettings.tsx',
    kind: 'import',
    count: 1,
    reason: "The Beta section's anesthesia settings card: imports the record's button; mounted only under the switch row it belongs to (BetaFeaturesView).",
  },
  {
    file: 'components/start-here/StartHereView.tsx',
    kind: 'import',
    count: 2,
    reason: "Start here's anesthesia page (the manual row, the Beta badge): which page shows is decided by useStartHere(), which asks the seam.",
  },
  {
    file: 'utils/anesthesia/feature.ts',
    kind: 'beta-read',
    count: 1,
    reason: 'Looks up the Beta title for the record (FEATURE_TITLE), not a switch; isAnesthesiaOn there asks isModuleOn.',
  },
];

describe('the scanner, on probe strings', () => {
  it('finds a Beta read, ignores comments, imports and declarations', () => {
    const code = `import { ANESTHESIA_RECORD_FEATURE } from '@firstline/shared/beta-features';\n// profile.betaFeatures\nconst on = (profile?.betaFeatures ?? []).includes(ANESTHESIA_RECORD_FEATURE);\nexport function isAnesthesiaOn() { return false; }`;
    expect(scanSource('components/x/A.tsx', code).map((f) => f.kind)).toEqual(['beta-read', 'beta-read']);
  });

  it('an import from a module screen folder needs a seam call in the file', () => {
    const bare = `import { ClearingPlanSheet } from '../../components/my-cases/ClearingPlanSheet';\nexport const F = () => <ClearingPlanSheet />;`;
    expect(scanSource('screens/x/A.tsx', bare)).toEqual([
      { file: 'screens/x/A.tsx', kind: 'import', what: '../../components/my-cases/ClearingPlanSheet' },
    ]);
    const asked = `import { ClearingPlanSheet } from '../../components/my-cases/ClearingPlanSheet';\nimport { SURGERY_MODULE, useModule } from '../../hooks/useModule';\nexport function F() { const on = useModule(SURGERY_MODULE); return on ? <ClearingPlanSheet /> : null; }`;
    expect(scanSource('screens/x/A.tsx', asked)).toEqual([]);
  });

  it('relative imports into a module folder count, type-only imports do not', () => {
    expect(scanSource('components/patient-chart/V.tsx', `import { E } from './anesthesia/EmergencyManualEntry';`).map((f) => f.kind)).toEqual(['import']);
    expect(scanSource('components/patient-chart/V.tsx', `import type { T } from './cases/types';`)).toEqual([]);
  });

  it('a same-named function that is not the seam\'s does not count', () => {
    const code = `import { ClearingPlanSheet } from '../my-cases/ClearingPlanSheet';\nconst useModule = (_: string) => true;\nexport function F() { return useModule('surgery') ? <ClearingPlanSheet /> : null; }`;
    expect(scanSource('components/x/A.tsx', code).map((f) => f.kind)).toEqual(['import']);
  });

  it('a module screen name or link counts only inside a branch the seam decides', () => {
    const head = `import { SURGERY_MODULE, useModule } from '../hooks/useModule';\n`;
    expect(scanSource('screens/A.tsx', head + `export function F(n: any) { const on = useModule(SURGERY_MODULE); if (on) n.navigate('Dashboard', { screen: 'MyCases' }); }`)).toEqual([]);
    expect(scanSource('screens/A.tsx', head + `export function F(n: any) { const on = useModule(SURGERY_MODULE); return on ? () => n.navigate('AnesthesiaStart') : undefined; }`)).toEqual([]);
    expect(scanSource('screens/A.tsx', head + `export function F(n: any) { useModule(SURGERY_MODULE); n.navigate('TheatreList'); }`).map((f) => f.kind)).toEqual(['link']);
    expect(scanSource('screens/A.tsx', `export const linking = { MyCases: 'my-cases' };`).map((f) => f.kind)).toEqual(['link']);
    expect(scanSource('screens/A.tsx', `export const x = 'MyCasesX';`)).toEqual([]);
  });

  it('destructured seam values decide too (useAnesthesiaFeature)', () => {
    const code = `import { useAnesthesiaFeature } from '../hooks/useAnesthesiaFeature';\nexport function F(n: any) { const { enabled } = useAnesthesiaFeature(); return enabled && (() => n.navigate('AnesthesiaCases')); }`;
    expect(scanSource('screens/A.tsx', code)).toEqual([]);
  });

  it('types, case labels and comparisons are not links', () => {
    const code = `type T = { screen: 'MyCases' };\nexport function f(t: T) { switch (t.screen) { case 'MyCases': return t.screen === 'MyCases'; } return false; }`;
    expect(scanSource('utils/x.ts', code)).toEqual([]);
  });

  it('a stack screen is decided by a gated component', () => {
    const head = `import { moduleScreen } from '../components/modules/ModuleOffScreen';\nimport M from '../screens/my-cases/MyCasesScreen';\nconst Gated = moduleScreen('surgery', M);\n`;
    expect(scanSource('navigation/S.tsx', head + `export const S = () => <Stack.Screen name="MyCases" component={Gated} />;`)).toEqual([]);
    const bare = `import M from '../screens/my-cases/MyCasesScreen';\nexport const S = () => <Stack.Screen name="MyCases" component={M} />;`;
    expect(scanSource('navigation/S.tsx', bare).map((f) => f.kind).sort()).toEqual(['import', 'link']);
  });

  it('functionAsksSeam finds the call inside the named function or method only', () => {
    const code = `import { moduleOnNow } from '../hooks/useModule';\nclass R { a() { return moduleOnNow('surgery'); }\n b() { return true; } }`;
    expect(functionAsksSeam('services/x.ts', code, 'a')).toBe(true);
    expect(functionAsksSeam('services/x.ts', code, 'b')).toBe(false);
  });
});

describe('the phone app asks the modules seam', () => {
  const files = sourceFiles(SRC).map(rel);
  const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');
  const findings = files.flatMap((file) => scanSource(file, read(file)));
  const counted = new Map<string, number>();
  for (const f of findings) counted.set(`${f.file} ${f.kind}`, (counted.get(`${f.file} ${f.kind}`) ?? 0) + 1);

  it('every bypass is on the allow-list, with its exact count', () => {
    const unlisted = findings.filter((f) => !ALLOWED.some((a) => a.file === f.file && a.kind === f.kind));
    expect(unlisted).toEqual([]);
    for (const a of ALLOWED) {
      expect({ file: a.file, kind: a.kind, count: counted.get(`${a.file} ${a.kind}`) ?? 0 }).toEqual({
        file: a.file,
        kind: a.kind,
        count: a.count,
      });
    }
  });

  it('each allow-list line says why', () => {
    for (const a of ALLOWED) expect({ file: a.file, said: a.reason.length > 30 }).toEqual({ file: a.file, said: true });
  });

  it('every module screen of the Patients stack is registered gated (6 today)', () => {
    const code = read('navigation/PatientStackNavigator.tsx');
    const names = [...code.matchAll(/name="([A-Za-z]+)"/g)].map((m) => m[1]).filter((n) => MODULE_SCREENS.has(n));
    expect(names.sort()).toEqual([...MODULE_SCREENS].sort());
    // Each is decided by its gated component (the link rule above); none is in the findings.
    expect(findings.filter((f) => f.file === 'navigation/PatientStackNavigator.tsx')).toEqual([]);
  });

  // Places the plan names (Phase 0, appendix: Phone): each function must ask the seam.
  const REQUIRED: { file: string; fn: string; what: string }[] = [
    { file: 'hooks/useAnesthesiaFeature.ts', fn: 'useAnesthesiaFeature', what: 'the anesthesia gate (a wrapper of the seam)' },
    { file: 'screens/HomeScreen.tsx', fn: 'HomeScreen', what: 'the My cases tile on Home' },
    { file: 'navigation/PatientStackNavigator.tsx', fn: 'MyCasesGated', what: 'the My cases screen' },
    { file: 'navigation/PatientStackNavigator.tsx', fn: 'TheatreListGated', what: 'the Theatre list screen' },
    { file: 'navigation/PatientStackNavigator.tsx', fn: 'AnesthesiaStartGated', what: 'the anesthesia start screen' },
    { file: 'navigation/PatientStackNavigator.tsx', fn: 'AnesthesiaCaseGated', what: 'the anesthesia case screen' },
    { file: 'navigation/PatientStackNavigator.tsx', fn: 'AnesthesiaCasesGated', what: 'the anesthesia cases screen' },
    { file: 'navigation/PatientStackNavigator.tsx', fn: 'AnesthesiaLimitsGated', what: 'the anesthesia limits screen' },
    { file: 'navigation/MainNavigator.tsx', fn: 'MainNavigator', what: 'the start-screen opener' },
    { file: 'screens/anesthesia/anesthesiaScreen.tsx', fn: 'AnesthesiaScreen', what: "the record's own Beta frame" },
    { file: 'components/patient-chart/patient-info/PatientInfoView.tsx', fn: 'PatientInfoView', what: 'the chart Cases block and Emergency Manual row' },
    { file: 'components/patient-chart/PatientChartView.tsx', fn: 'PatientChartView', what: "the chart's anesthesia bar" },
    { file: 'screens/PatientChartScreen.tsx', fn: 'PatientChartScreen', what: "the chart's anesthesia screens" },
    { file: 'components/patient-chart/anesthesia/AnesthesiaChartEntry.tsx', fn: 'AnesthesiaChartEntry', what: 'the anesthesia bar itself' },
    { file: 'components/patient-chart/anesthesia/EmergencyManualEntry.tsx', fn: 'EmergencyManualEntry', what: 'the Emergency Manual row itself' },
    { file: 'components/patient-chart/medications/GivenInTheatre.tsx', fn: 'GivenInTheatre', what: 'Given in theatre' },
    { file: 'components/patient-chart/notes/forms/FillFromCase.tsx', fn: 'FillFromCase', what: 'Fill from case' },
    { file: 'screens/patient-dashboard/PatientDashboardScreenView.tsx', fn: 'PatientDashboardScreenView', what: 'the clearing sheet' },
    { file: 'screens/patient-dashboard/usePatientDashboardViewModel.ts', fn: 'usePatientDashboardViewModel', what: 'the start of a case from the dashboard' },
    { file: 'screens/settings/SettingsSheet.tsx', fn: 'SettingsSheet', what: 'Start screen, time display and Case list notice rows' },
    { file: 'utils/notifications/target.ts', fn: 'caseTarget', what: 'case-list notice targets' },
    { file: 'utils/notifications/target.ts', fn: 'linkTarget', what: 'My cases notice links' },
    { file: 'screens/NotificationsScreen.tsx', fn: 'NotificationsScreen', what: 'the notification list taps' },
    { file: 'services/PushNotificationService.ts', fn: 'openNotice', what: 'push taps and go-links' },
    { file: 'services/myCasesReminder.ts', fn: 'wentToBackground', what: 'the local draft reminder' },
    { file: 'components/admin/sections/missions/MissionsView.tsx', fn: 'MissionsView', what: "the mission's Cases and Anesthesia settings rows" },
    { file: 'screens/user-profile/components/MissionInfoSheet.tsx', fn: 'MissionInfoSheet', what: "the mission sheet's lead labels" },
    { file: 'components/start-here/useStartHere.ts', fn: 'useStartHere', what: "Start here's anesthesia row" },
    { file: 'hooks/useAnesthesiaListFacts.ts', fn: 'useAnesthesiaListFacts', what: "the case lists' anesthesia facts" },
  ];

  it('every place the plan names asks the seam', () => {
    for (const r of REQUIRED) {
      expect({ ...r, asks: functionAsksSeam(r.file, read(r.file), r.fn) }).toEqual({ ...r, asks: true });
    }
  });
});
