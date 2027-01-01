// usage: node peek_out.mjs <label> <suite> <note> <lang> [kind]  -- print one raw answer
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-device-models');
const [label, suite, note, lang, kind = 'extract'] = process.argv.slice(2);
const rows = fs.readFileSync(path.join(ROOT, 'results', `${label}.${suite}.jsonl`), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
const r = rows.find((x) => x.note === note && x.lang === lang && x.kind === kind);
console.log(r ? r.out : 'not found');
