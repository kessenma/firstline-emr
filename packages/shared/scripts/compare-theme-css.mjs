// Compares the compiled CSS of web, site and docs between a git ref and the working tree.
//
// Each app's stylesheet is compiled with @tailwindcss/postcss (as the apps' postcss configs
// do) for both trees, then every declaration is compared per selector: custom properties,
// @theme variables, role classes, every utility. Use it for any change that should show
// nothing (design-system Phase 0) and to list exactly what a visible change moves (the colour
// phase).
//
// Run from the repo root (needs node_modules in apps/web, apps/site, apps/docs):
//   node packages/shared/scripts/compare-theme-css.mjs [baseRef=origin/main] [outDir]
// Writes <app>-base.css, <app>-branch.css and report.json into outDir (default: a temp dir).
// Exit code 1 when a declaration was removed or changed (added ones only print).
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const baseRef = process.argv[2] || 'origin/main';
const outDir = resolve(process.argv[3] || mkdtempSync(join(tmpdir(), 'theme-css-compare-')));
mkdirSync(outDir, { recursive: true });

const apps = [
  { name: 'web', css: 'apps/web/styles/globals.css', base: 'apps/web' },
  { name: 'site', css: 'apps/site/styles/globals.css', base: 'apps/site' },
  { name: 'docs', css: 'apps/docs/app/global.css', base: 'apps/docs' },
];

// The base tree: the three apps at baseRef, with the working tree's node_modules linked in.
const baseRoot = mkdtempSync(join(tmpdir(), 'theme-css-base-'));
const archive = execFileSync('git', ['archive', baseRef, ...apps.map((a) => a.base)], {
  cwd: repo,
  maxBuffer: 1 << 30,
});
execFileSync('tar', ['-x', '-C', baseRoot], { input: archive });
symlinkSync(join(repo, 'node_modules'), join(baseRoot, 'node_modules'));
for (const app of apps) symlinkSync(join(repo, app.base, 'node_modules'), join(baseRoot, app.base, 'node_modules'));

async function compile(root, app) {
  const req = createRequire(join(repo, app.base, 'package.json'));
  const postcss = req('postcss');
  const tailwind = req('@tailwindcss/postcss');
  const from = join(root, app.css);
  const result = await postcss([tailwind({ base: join(root, app.base), optimize: false })]).process(
    readFileSync(from, 'utf8'),
    { from },
  );
  return { css: result.css, postcss };
}

function collect(postcss, css) {
  const map = new Map();
  const rules = [];
  postcss.parse(css).walk((node) => {
    if (node.type !== 'rule' && node.type !== 'atrule') return;
    const decls = (node.nodes || []).filter((n) => n.type === 'decl');
    if (!decls.length) return;
    const parts = [];
    for (let p = node.parent; p && p.type !== 'root'; p = p.parent) {
      parts.unshift(p.type === 'atrule' ? `@${p.name} ${p.params}`.trim() : p.selector);
    }
    const head = node.type === 'rule' ? node.selector : `@${node.name} ${node.params}`;
    const key = parts.length ? `${parts.join(' > ')} >> ${head}` : head;
    const props = map.get(key) || new Map();
    for (const d of decls) props.set(d.prop, d.value + (d.important ? ' !important' : ''));
    map.set(key, props);
    rules.push({ key, props: decls.map((d) => d.prop) });
  });
  return { map, rules };
}

// Rules whose relative order flipped while setting a common property (a cascade change).
function orderConflicts(a, b) {
  const pos = (rules) => new Map(rules.map((r, i) => [r.key, i]));
  const pa = pos(a);
  const pb = pos(b);
  const byProp = new Map();
  for (const r of a) {
    if (!pb.has(r.key)) continue;
    for (const prop of r.props) byProp.set(prop, (byProp.get(prop) || new Set()).add(r.key));
  }
  const out = [];
  for (const [prop, keys] of byProp) {
    const list = [...keys];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [x, y] = [list[i], list[j]];
        if (Math.sign(pa.get(x) - pa.get(y)) !== Math.sign(pb.get(x) - pb.get(y))) out.push({ prop, a: x, b: y });
      }
    }
  }
  return out;
}

const report = {};
let failed = false;
for (const app of apps) {
  const base = await compile(baseRoot, app);
  const branch = await compile(repo, app);
  writeFileSync(join(outDir, `${app.name}-base.css`), base.css);
  writeFileSync(join(outDir, `${app.name}-branch.css`), branch.css);
  const A = collect(base.postcss, base.css);
  const B = collect(branch.postcss, branch.css);
  const r = { removedRules: [], addedRules: [], removedProps: [], changed: [], addedProps: [], declsCompared: 0 };
  for (const [key, propsA] of A.map) {
    const propsB = B.map.get(key);
    if (!propsB) {
      r.removedRules.push(key);
      continue;
    }
    for (const [prop, value] of propsA) {
      r.declsCompared++;
      if (!propsB.has(prop)) r.removedProps.push({ key, prop, value });
      else if (propsB.get(prop) !== value) r.changed.push({ key, prop, from: value, to: propsB.get(prop) });
    }
    for (const [prop, value] of propsB) if (!propsA.has(prop)) r.addedProps.push({ key, prop, value });
  }
  for (const key of B.map.keys()) if (!A.map.has(key)) r.addedRules.push(key);
  r.orderConflicts = orderConflicts(A.rules, B.rules);
  report[app.name] = r;
  if (r.removedRules.length || r.removedProps.length || r.changed.length || r.orderConflicts.length) failed = true;
  console.log(
    `${app.name}: ${r.declsCompared} declarations compared; removed rules ${r.removedRules.length}, ` +
      `removed ${r.removedProps.length}, changed ${r.changed.length}, order conflicts ${r.orderConflicts.length}, ` +
      `added rules ${r.addedRules.length}, added declarations ${r.addedProps.length}`,
  );
  for (const x of [...r.removedProps, ...r.changed].slice(0, 20)) console.log('  ', JSON.stringify(x));
}
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(`report: ${join(outDir, 'report.json')}`);
process.exit(failed ? 1 : 0);
