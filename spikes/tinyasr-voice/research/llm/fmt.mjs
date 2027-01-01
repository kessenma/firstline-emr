// usage: node fmt.mjs <label> [suite]  -- show MCQ outputs that are not a clean letter
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-llm-research');
const [label, suite = 'include'] = process.argv.slice(2);
const rows = fs.readFileSync(path.join(ROOT, 'results', `${label}.${suite}.jsonl`), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
const bad = rows.filter((r) => !/^(?:\*\*)?(?:answer\s*[:：]?\s*)?\(?[ABCD](?:[).:\s*]|$)/i.test((r.out || '').trim()));
const byLang = {};
for (const r of bad) byLang[r.lang] = (byLang[r.lang] || 0) + 1;
console.log(bad.length, 'of', rows.length, byLang);
for (const r of bad.slice(0, 12)) console.log(r.lang, JSON.stringify((r.out || '').slice(0, 80)), r.error || '');
