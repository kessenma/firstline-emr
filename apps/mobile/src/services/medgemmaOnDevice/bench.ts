// apps/mobile/src/services/medgemmaOnDevice/bench.ts
//
// The measurement run of on-device-d1.md step 1 / 6 (spikes/medgemma-on-device-d1/): in a test
// build only (onDeviceBetaEnabled), when the test tools put a `bench.json` in the model folder,
// the app runs those cases with the same prompts and engine as Try it, writes one line per answer
// and a summary next to it, and deletes the request so it runs once. No patient data: the cases
// are the made-up Arabic intake forms of spikes/medgemma-telehealth-arabic. Logs say MGBENCH.

import { exists, moveFile, readFile, unlink, writeFile } from '@dr.pogodin/react-native-fs';
import type { OnDeviceRequest, TriageService, TriageSpecialtyFields } from '@firstline/shared/medgemma';
import { deviceBridge, onDeviceBetaEnabled } from './deviceBridge';
import * as engine from './engine';
import { checkModel, modelStatus } from './modelStore';

interface BenchConfig {
  label: string;
  /** Default: the model in the app's folder. The simulator may name a file on the Mac. */
  modelPath?: string;
  /** Hash the model first (the approved-fingerprint check, timed). */
  check?: boolean;
  specialties: string[];
  service?: TriageService;
  cases: Array<{ id: string; fields: TriageSpecialtyFields }>;
  requests?: OnDeviceRequest[];
  runs?: number;
}

const log = (...a: unknown[]) => console.warn('MGBENCH', ...a);

export async function maybeRunBench(): Promise<void> {
  if (!onDeviceBetaEnabled()) return;
  let dir: string;
  try {
    dir = await deviceBridge.modelDir();
  } catch {
    return;
  }
  const request = `${dir}/bench.json`;
  if (!(await exists(request))) return;
  const running = `${dir}/bench.running.json`;
  await moveFile(request, running);
  try {
    await runBench(dir, JSON.parse(await readFile(running, 'utf8')) as BenchConfig);
  } catch (e) {
    log('failed', e instanceof Error ? e.message : String(e));
    await writeFile(`${dir}/bench-error.txt`, String(e instanceof Error ? e.stack ?? e.message : e), 'utf8');
  } finally {
    await unlink(running).catch(() => undefined);
  }
}

// No `await` inside object literals here: one came back as `{}` in a minified Hermes bundle.
async function sample(t0: number) {
  const m = await deviceBridge.memory().catch(() => null);
  const thermal = await deviceBridge.thermal().catch(() => 'unknown');
  return { t: Date.now() - t0, availableBytes: m?.availableBytes ?? null, appBytes: m?.appBytes ?? null, thermal };
}

async function mark(samples: unknown[], at: string, t0: number): Promise<void> {
  const s = await sample(t0);
  samples.push({ at, ...s });
}

async function runBench(dir: string, cfg: BenchConfig): Promise<void> {
  const t0 = Date.now();
  const out = `${dir}/bench-${cfg.label}`;
  const meta: Record<string, unknown> = { label: cfg.label, startedAt: new Date().toISOString(), samples: [] };
  const samples = meta.samples as unknown[];
  await mark(samples, 'start', t0);
  let modelPath = cfg.modelPath;
  if (!modelPath) {
    if (cfg.check) {
      const c = await checkModel();
      meta.check = c;
      log('check', JSON.stringify(c));
      if (!c.ok) throw new Error('model is not the approved file');
    }
    const st = await modelStatus();
    if (st.state === 'missing') throw new Error('no model in ' + st.dir);
    modelPath = st.path;
  }
  const loaded = await engine.load(modelPath);
  meta.load = loaded;
  log('loaded', loaded.ms, 'ms gpu', loaded.gpu);
  await mark(samples, 'loaded', t0);
  const rows: string[] = [];
  const requests = cfg.requests ?? ['triage_specialty', 'look_first'];
  for (let run = 0; run < (cfg.runs ?? 1); run++) {
    for (const c of cfg.cases) {
      for (const req of requests) {
        const r = await engine.run(req, c.fields, cfg.specialties, cfg.service ?? 'telehealth');
        const s = await sample(t0);
        samples.push({ at: `${run}:${c.id}:${req}`, ...s });
        rows.push(JSON.stringify({ run, id: c.id, request: req, ...r, sample: s }));
        log(run, c.id, req, r.ms, 'ms', r.text.replace(/\s+/g, ' '));
        await writeFile(`${out}.jsonl`, rows.join('\n') + '\n', 'utf8');
      }
    }
  }
  await engine.unload();
  await mark(samples, 'unloaded', t0);
  meta.finishedAt = new Date().toISOString();
  meta.wallMs = Date.now() - t0;
  await writeFile(`${out}.meta.json`, JSON.stringify(meta, null, 1), 'utf8');
  log('done', cfg.label, rows.length, 'answers', meta.wallMs, 'ms');
}
