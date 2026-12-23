// scripts/sync-rig/rig.ts
// The sync rig's command line. See README.md.
//
//   bun rig.ts run --seeds 1-20            random scenarios, one per seed
//   bun rig.ts replay 17                   the scenario of one seed again (twice: --times 2)
//   bun rig.ts show 17                     print a seed's scenario (no stack needed)
//   bun rig.ts cases [name…]               the named regression scenarios in cases/
//   bun rig.ts smoke                       the fixed small set (cases + a few seeds)
//
// Options: --stack <n> (default 1)  --out <dir>  --steps <n>  --phones <n>  --keep always|onFail|never
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runScenario, type RunResult } from './src/runner';
import { generateScenario, scenarioText, type Scenario } from './src/scenario';
import { closePg, RIG_DIR, stackFor, waitForStack } from './src/stack';

interface CaseFile extends Scenario {
  /** Invariants this case is known to break today (a finding). Empty or absent: it must pass. */
  expect?: string[];
  /** Environment for the phones (the on-purpose breaks). */
  phoneEnv?: Record<string, string>;
}

const args = process.argv.slice(2);
const command = args[0] ?? 'help';
const flag = (name: string, fallback?: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const positional = args.slice(1).filter((a, i, all) => !a.startsWith('--') && !(all[i - 1] ?? '').startsWith('--'));

const stateRoot = process.env.RIG_STATE_DIR ?? join(process.env.TMPDIR ?? '/tmp', 'fl-sync-rig');
const outDir = flag('out') ?? join(stateRoot, 'runs');
const stack = stackFor(Number(flag('stack', process.env.RIG_STACK ?? '1')), stateRoot);
const keep = (flag('keep') as 'always' | 'onFail' | 'never' | undefined) ?? 'onFail';
const genOptions = {
  steps: flag('steps') ? Number(flag('steps')) : undefined,
  phones: flag('phones') ? Number(flag('phones')) : undefined,
  without: flag('without')?.split(','),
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

function line(result: RunResult, expected: string[] = []): string {
  const s = result.stats;
  const head = `${result.name.padEnd(28)} ${String(s.steps).padStart(3)} steps ${String(s.applied).padStart(3)}/${String(s.writes).padEnd(3)} writes ${String(s.requests).padStart(4)} requests ${(s.ms / 1000).toFixed(1).padStart(6)} s`;
  if (result.ok) return `ok    ${head}`;
  const broken = [...new Set(result.violations.map((x) => x.invariant))].sort();
  const known = expected.length > 0 && broken.every((b) => expected.includes(b));
  return `${known ? 'known' : 'FAIL '} ${head}  ${broken.join('; ')}`;
}

/** Does the outcome match what the case file says? */
function asExpected(result: RunResult, expected: string[] | undefined): boolean {
  const broken = [...new Set(result.violations.map((x) => x.invariant))].sort();
  const want = [...(expected ?? [])].sort();
  return broken.length === want.length && broken.every((b, i) => b === want[i]);
}

async function runAll(list: { scenario: Scenario; expect?: string[]; phoneEnv?: Record<string, string> }[], label: string): Promise<number> {
  mkdirSync(outDir, { recursive: true });
  await waitForStack(stack);
  const results: { result: RunResult; expect?: string[]; matches: boolean }[] = [];
  const t0 = Date.now();
  for (const item of list) {
    const result = await runScenario(item.scenario, { stack, outDir, keep, phoneEnv: item.phoneEnv });
    const matches = asExpected(result, item.expect);
    results.push({ result, expect: item.expect, matches });
    console.log(line(result, item.expect));
    if (!matches) {
      for (const x of result.violations) console.log(`        ${x.invariant}: ${x.what}`);
      if (result.ok && item.expect?.length) console.log(`        expected to break ${item.expect.join('; ')} and did not (fixed?)`);
      if (!result.ok) console.log(`        kept: ${result.dir}`);
    }
  }
  const bad = results.filter((r) => !r.matches).length;
  const summary = {
    label,
    at: new Date().toISOString(),
    scenarios: results.length,
    asExpected: results.length - bad,
    notAsExpected: bad,
    seconds: Math.round((Date.now() - t0) / 1000),
    steps: results.reduce((n, r) => n + r.result.stats.steps, 0),
    results: results.map((r) => ({ name: r.result.name, seed: r.result.seed, ok: r.result.ok, matches: r.matches, expect: r.expect ?? [], stats: r.result.stats, violations: r.result.violations })),
  };
  const file = join(outDir, `summary-${label}-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify(summary, null, 1));
  console.log(`\n${results.length} scenario(s), ${results.length - bad} as expected, ${bad} not; ${summary.seconds} s. Summary: ${file}`);
  await closePg();
  return bad === 0 ? 0 : 1;
}

function loadCases(names: string[]): { scenario: Scenario; expect?: string[]; phoneEnv?: Record<string, string> }[] {
  const dir = join(RIG_DIR, 'cases');
  const files = names.length
    ? names.map((n) => (existsSync(n) ? n : join(dir, n.endsWith('.json') ? n : `${n}.json`)))
    : readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => join(dir, f));
  return files.map((file) => {
    const c = JSON.parse(readFileSync(file, 'utf8')) as CaseFile;
    const { expect, phoneEnv, ...scenario } = c;
    return { scenario: scenario as Scenario, expect, phoneEnv };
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
