// usage: node peek_long.mjs <label> <suite-long> [n]  -- show the ends of replies where no letter was read
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-device-models');
const [label, suite, n = '4'] = process.argv.slice(2);
const rows = fs.readFileSync(path.join(ROOT, 'results', `${label}.${suite}.jsonl`), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
for (const r of rows.filter((x) => !x.letter).slice(0, Number(n))) console.log(r.lang, JSON.stringify(r.out.slice(-260)), '\n');
