// usage: node langsw.mjs <label> <suite> -- proofreading suggestions whose 'corrected' is detected as another language
import fs from 'node:fs';
import path from 'node:path';
import { appParse, langId } from './score.mjs';
const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-llm-research');
const [label, suite] = process.argv.slice(2);
const S = { type: 'object' };
const rows = fs.readFileSync(path.join(ROOT, 'results', `${label}.${suite}.jsonl`), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
let n = 0;
for (const r of rows) {
  if (r.kind !== 'proof') continue;
  let o; try { o = appParse(r.out, S); } catch { continue; }
  for (const s of o.suggestions || []) {
    if (!s.original || !s.corrected || s.original === s.corrected) continue;
    const l = langId(s.corrected);
    if (l && l !== r.lang && n++ < 14) console.log(r.lang, '->', l, '|', s.original.slice(0, 60), '=>', s.corrected.slice(0, 60));
  }
}
console.log('total', n);
