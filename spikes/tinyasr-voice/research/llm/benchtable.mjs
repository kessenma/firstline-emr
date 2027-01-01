// Bench table from bench/*.json (llama-bench, CPU only, Mac mini) + file sizes
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-llm-research');
const SIZE = { 'llama32-1b': 0.81, 'gemma4-e2b': 3.18, 'qwen35-2b': 1.28, 'qwen35-4b': 2.74, 'tiny-aya-global': 2.14, 'qwen3-1.7b': 1.11, 'qwen3-4b-2507': 2.5, 'lfm25-1.2b': 0.73, 'gemma3-1b': 0.81, 'smollm3-3b': 1.92, 'phi4-mini': 2.49, 'qwen35-0.8b': 0.53, 'lfm3-1.7b': 1.1, 'medgemma15-4b': 2.49 };
const labels = process.argv.slice(2);
const rows = ['| model | GGUF Q4_K_M GB | run | CPU 4 threads: prefill tok/s | CPU 4 threads: decode tok/s | CPU 1 thread: prefill | CPU 1 thread: decode | peak RSS 4-thread bench GB |', '| --- | --- | --- | --- | --- | --- | --- | --- |'];
for (const l of labels) {
  for (const sfx of ['', '-b2']) {
    const base = (l === 'llama32-1b' && sfx === '') ? 'llama32-1b-bench' : l + sfx;
    const f4 = path.join(ROOT, 'bench', `${base}.t4.json`), f1 = path.join(ROOT, 'bench', `${base}.t1.json`);
    if (!fs.existsSync(f4)) continue;
    const j4 = JSON.parse(fs.readFileSync(f4, 'utf8')), j1 = fs.existsSync(f1) ? JSON.parse(fs.readFileSync(f1, 'utf8')) : [];
    const g = (j, pp) => { const r = j.find((x) => (pp ? x.n_prompt > 0 : x.n_gen > 0)); return r ? r.avg_ts.toFixed(0) : '–'; };
    const err = fs.readFileSync(path.join(ROOT, 'bench', `${base}.t4.err`), 'utf8');
    const m = err.match(/(\d+)\s+maximum resident set size/);
    rows.push(`| ${l} | ${SIZE[l] ?? ''} | ${sfx ? 'run 2' : 'run 1'} | ${g(j4, true)} | ${g(j4, false)} | ${g(j1, true)} | ${g(j1, false)} | ${m ? (Number(m[1]) / 1e9).toFixed(1) : '–'} |`);
  }
}
console.log(rows.join('\n'));
