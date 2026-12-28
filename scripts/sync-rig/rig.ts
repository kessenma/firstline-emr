// scripts/sync-rig/rig.ts
// The sync rig's command line. See README.md.
//
//   bun rig.ts run --seeds 1-20            random scenarios, one per seed
//   bun rig.ts replay 17                   the scenario of one seed again (twice: --times 2)
//   bun rig.ts show 17                     print a seed's scenario (no stack needed)
//   bun rig.ts cases [name…]               the named regression scenarios in cases/
//   bun rig.ts smoke                       the fixed small set (cases + a few seeds)
//   bun rig.ts breaks                      break the rig's phones or rules on purpose; each must be caught
//
// Options: --stack <n> (default 1)  --out <dir>  --steps <n>  --phones <n>  --keep always|onFail|never
//          --anesthesia (run, replay, show: scenarios with the anesthesia record; seeds name anes-<n>)
import { existsSync, mkdirSync, readdirSync, readFileSync, statfsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Violation } from './src/invariants';
import { preflight } from './src/preflight';
import { runScenario, type RunResult } from './src/runner';
import { generateScenario, scenarioText, type Scenario } from './src/scenario';
import { closePg, keepRoutesWarm, RIG_DIR, setSyncRules, stackFor, waitForStack, warmRoutes } from './src/stack';

interface CaseFile extends Scenario {
  /** Invariants this case is known to break today (a finding). Empty or absent: it must pass. */
  expect?: string[];
  /** Environment for the phones (the on-purpose breaks). */
  phoneEnv?: Record<string, string>;
}

const args = process.argv.slice(2);
const command = args[0] ?? 'help';
const BOOLEAN_FLAGS = new Set(['--anesthesia']);
const flag = (name: string, fallback?: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const positional = args
  .slice(1)
  .filter((a, i, all) => !a.startsWith('--') && !((all[i - 1] ?? '').startsWith('--') && !BOOLEAN_FLAGS.has(all[i - 1])));

const stateRoot = process.env.RIG_STATE_DIR ?? join(process.env.TMPDIR ?? '/tmp', 'fl-sync-rig');
const outDir = flag('out') ?? join(stateRoot, 'runs');
const stack = stackFor(Number(flag('stack', process.env.RIG_STACK ?? '1')), stateRoot);
const keep = (flag('keep') as 'always' | 'onFail' | 'never' | undefined) ?? 'onFail';
const genOptions = {
  steps: flag('steps') ? Number(flag('steps')) : undefined,
  phones: flag('phones') ? Number(flag('phones')) : undefined,
  without: flag('without')?.split(','),
  anesthesia: args.includes('--anesthesia'),
};

function parseSeeds(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(',')) {
    const m = /^(\d+)-(\d+)$/.exec(part.trim());
    if (m) for (let s = Number(m[1]); s <= Number(m[2]); s++) out.push(s);
    else if (part.trim()) out.push(Number(part.trim()));
  }
  return out;
}

/** Findings already written down (findings.json): a failure with one of these causes is not news. */
interface Finding {
  id: string;
  title: string;
  /** Regular expressions over a violation's cause. */
  causes: string[];
}
const findingsFile = join(RIG_DIR, 'findings.json');
const findings: Finding[] = existsSync(findingsFile) ? JSON.parse(readFileSync(findingsFile, 'utf8')) : [];
const causeOf = (x: Violation): string => x.cause ?? x.invariant;
const findingOf = (x: Violation): string | null =>
  findings.find((f) => f.causes.some((c) => new RegExp(c).test(causeOf(x))))?.id ?? null;

function line(result: RunResult, matches: boolean): string {
  const s = result.stats;
  const head = `${result.name.padEnd(28)} ${String(s.steps).padStart(3)} steps ${String(s.applied).padStart(3)}/${String(s.writes).padEnd(3)} writes ${String(s.requests).padStart(4)} requests ${(s.ms / 1000).toFixed(1).padStart(6)} s`;
  if (result.ok) return `${matches ? 'ok   ' : 'FAIL '} ${head}`;
  const broken = [...new Set(result.violations.map((x) => findingOf(x) ?? x.invariant))].sort();
  return `${matches ? 'known' : 'FAIL '} ${head}  ${broken.join('; ')}`;
}

/**
 * Is the outcome what was expected? A case says which invariants it breaks today (none: it
 * must pass). A seeded scenario must pass, or fail only in ways findings.json already lists.
 */
function asExpected(result: RunResult, expected: string[] | undefined, isCase: boolean): boolean {
  if (!isCase) return result.violations.every((x) => findingOf(x) !== null);
  const broken = [...new Set(result.violations.map((x) => x.invariant))].sort();
  const want = [...(expected ?? [])].sort();
  return broken.length === want.length && broken.every((b, i) => b === want[i]);
}

async function runAll(list: { scenario: Scenario; expect?: string[]; phoneEnv?: Record<string, string>; isCase?: boolean }[], label: string): Promise<number> {
  mkdirSync(outDir, { recursive: true });
  await waitForStack(stack);
  await preflight(stack, outDir);
  await warmRoutes(stack);
  const stopWarming = keepRoutesWarm(stack);
  const results: { result: RunResult; expect?: string[]; matches: boolean }[] = [];
  const t0 = Date.now();
  const minFreeGb = Number(process.env.RIG_MIN_FREE_GB ?? 6);
  for (const item of list) {
    // A shared machine: stop before the disk is full rather than in the middle of a scenario.
    const fs = statfsSync(outDir);
    const freeGb = (Number(fs.bavail) * Number(fs.bsize)) / 1e9;
    if (freeGb < minFreeGb) {
      console.log(`Stopped: ${freeGb.toFixed(1)} GB free on disk, under RIG_MIN_FREE_GB=${minFreeGb}. ${list.length - results.length} scenario(s) not run.`);
      break;
    }
    const result = await runScenario(item.scenario, { stack, outDir, keep, phoneEnv: item.phoneEnv, settleMs: Number(process.env.RIG_SETTLE_MS ?? 45000) });
    const matches = asExpected(result, item.expect, item.isCase === true);
    results.push({ result, expect: item.expect, matches });
    console.log(line(result, matches));
    if (!matches) {
      for (const x of result.violations) console.log(`        ${findingOf(x) ?? 'NEW'} ${x.invariant}: ${x.what}`);
      if (result.ok && item.expect?.length) console.log(`        expected to break ${item.expect.join('; ')} and did not (fixed?)`);
      if (!result.ok) console.log(`        kept: ${result.dir}`);
    }
  }
  const bad = results.filter((r) => !r.matches).length;
  // Failures by cause, not by seed.
  const causes = new Map<string, { finding: string | null; scenarios: Set<string>; n: number }>();
  for (const r of results) {
    for (const x of r.result.violations) {
      const c = causes.get(causeOf(x)) ?? { finding: findingOf(x) ?? (r.matches && r.expect?.length ? 'case' : null), scenarios: new Set<string>(), n: 0 };
      c.n += 1;
      c.scenarios.add(r.result.name);
      causes.set(causeOf(x), c);
    }
  }
  const byCause = [...causes].sort((a, b) => b[1].scenarios.size - a[1].scenarios.size).map(([cause, c]) => ({
    cause, finding: c.finding, scenarios: c.scenarios.size, violations: c.n, names: [...c.scenarios].slice(0, 40),
  }));
  if (byCause.length) {
    console.log('\nBy cause:');
    for (const c of byCause) console.log(`  ${String(c.scenarios).padStart(3)} scenario(s)  ${(c.finding ?? 'NEW').padEnd(4)} ${c.cause}`);
  }
  const did: Record<string, [number, number]> = {};
  for (const r of results) {
    for (const [key, [asked, done]] of Object.entries(r.result.did)) {
      did[key] ??= [0, 0];
      did[key][0] += asked;
      did[key][1] += done;
    }
  }
  const summary = {
    label,
    at: new Date().toISOString(),
    scenarios: results.length,
    asExpected: results.length - bad,
    notAsExpected: bad,
    seconds: Math.round((Date.now() - t0) / 1000),
    passed: results.filter((r) => r.result.ok).length,
    steps: results.reduce((n, r) => n + r.result.stats.steps, 0),
    writes: results.reduce((n, r) => n + r.result.stats.applied, 0),
    requests: results.reduce((n, r) => n + r.result.stats.requests, 0),
    byCause,
    left: results.flatMap((r) => r.result.left.map((l) => ({ scenario: r.result.name, ...l }))),
    did: Object.fromEntries(Object.entries(did).sort()),
    results: results.map((r) => ({ name: r.result.name, seed: r.result.seed, ok: r.result.ok, matches: r.matches, expect: r.expect ?? [], stats: r.result.stats, violations: r.result.violations })),
  };
  const file = join(outDir, `summary-${label}-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify(summary, null, 1));
  console.log(`\n${results.length} scenario(s): ${summary.passed} passed, ${results.length - bad - summary.passed} failed only in ways already written down, ${bad} not as expected; ${summary.seconds} s. Summary: ${file}`);
  stopWarming();
  await closePg();
  return bad === 0 ? 0 : 1;
}

function loadCases(names: string[]): { scenario: Scenario; expect?: string[]; phoneEnv?: Record<string, string>; isCase?: boolean }[] {
  const dir = join(RIG_DIR, 'cases');
  const files = names.length
    ? names.map((n) => (existsSync(n) ? n : join(dir, n.endsWith('.json') ? n : `${n}.json`)))
    : readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => join(dir, f)); // not cases/racy/ or cases/slow/: named only
  return files.map((file) => {
    const c = JSON.parse(readFileSync(file, 'utf8')) as CaseFile;
    const { expect, phoneEnv, ...scenario } = c;
    return { scenario: scenario as Scenario, expect, phoneEnv, isCase: true };
  });
}

let code = 0;
switch (command) {
  case 'run': {
    const seeds = parseSeeds(flag('seeds', '1-5')!);
    code = await runAll(seeds.map((seed) => ({ scenario: generateScenario(seed, genOptions) })), 'run');
    break;
  }
  case 'replay': {
    const seed = Number(positional[0]);
    if (!Number.isFinite(seed)) throw new Error('replay needs a seed');
    const times = Number(flag('times', '1'));
    const scenario = generateScenario(seed, genOptions);
    code = await runAll(Array.from({ length: times }, () => ({ scenario })), `replay-${seed}`);
    break;
  }
  case 'show': {
    const seed = Number(positional[0]);
    const a = generateScenario(seed, genOptions);
    const b = generateScenario(seed, genOptions);
    if (scenarioText(a) !== scenarioText(b)) throw new Error('the same seed gave two different scenarios');
    console.log(JSON.stringify(a, null, 2));
    break;
  }
  case 'cases':
    code = await runAll(loadCases(positional), 'cases');
    break;
  case 'breaks': {
    // Each file in breaks/ is a scenario that passes as it is and must break one named
    // invariant once the break is switched on.
    const dir = join(RIG_DIR, 'breaks');
    const wanted = positional;
    mkdirSync(outDir, { recursive: true });
    await waitForStack(stack);
    await preflight(stack, outDir);
    await warmRoutes(stack);
    const stopWarming = keepRoutesWarm(stack);
    const rows: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
      const { break: name, caughtBy, ...scenario } = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Scenario & { break: string; caughtBy: string };
      if (wanted.length && !wanted.includes(name)) continue;
      const plain = await runScenario({ ...scenario, name: `${name}-off` }, { stack, outDir, keep });
      let broken: RunResult;
      if (name === 'widen-bucket') {
        await setSyncRules(stack, 'widened');
        try {
          broken = await runScenario({ ...scenario, name: `${name}-on` }, { stack, outDir, keep });
        } finally {
          await setSyncRules(stack, 'checkout');
        }
      } else {
        broken = await runScenario({ ...scenario, name: `${name}-on` }, { stack, outDir, keep, phoneEnv: { RIG_BREAK: name } });
      }
      const caught = [...new Set(broken.violations.map((x) => x.invariant))].sort();
      const good = plain.ok && caught.includes(caughtBy);
      if (!good) code = 1;
      rows.push(`${good ? 'ok   ' : 'FAIL '} ${name.padEnd(14)} without the break: ${plain.ok ? 'passes' : `fails (${plain.violations.map((x) => x.invariant).join('; ')})`}; with it: ${caught.length ? `caught by ${caught.join('; ')}` : 'NOT caught'}`);
      console.log(rows[rows.length - 1]);
      for (const x of broken.violations) console.log(`        ${x.invariant}: ${x.what}`);
    }
    stopWarming();
    await closePg();
    break;
  }
  case 'smoke': {
    const seeds = parseSeeds(flag('seeds', process.env.RIG_SMOKE_SEEDS ?? '1-3'));
    const smoke = existsSync(join(RIG_DIR, 'cases')) ? loadCases([]) : [];
    code = await runAll(
      [...smoke, ...seeds.map((seed) => ({ scenario: generateScenario(seed, { steps: 14, phones: 3, without: (process.env.RIG_SMOKE_WITHOUT ?? '').split(',').filter(Boolean) }) }))],
      'smoke',
    );
    break;
  }
  default:
    console.log(readFileSync(join(RIG_DIR, 'rig.ts'), 'utf8').split('\n').slice(1, 11).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}
process.exit(code);
