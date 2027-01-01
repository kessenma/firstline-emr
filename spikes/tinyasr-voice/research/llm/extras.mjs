// usage: node extras.mjs <label> [suite] -- list extraction outputs with extra/substituted drugs, lost drugs, or new numbers
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-llm-research');
const [label, suite = 'task'] = process.argv.slice(2);
const NOTES = JSON.parse(fs.readFileSync(path.join(ROOT, 'task/notes.json'), 'utf8'));
const rows = fs.readFileSync(path.join(ROOT, 'results', `${label}.${suite}.jsonl`), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
const D = NOTES.drugs;
for (const r of rows) {
  if (r.kind !== 'extract') continue;
  const note = NOTES.notes.find((n) => n.id === r.note);
  const out = r.out || '';
  const other = out.match(new RegExp(D._other_not_in_notes, 'giu')) || [];
  const extra = Object.entries(D).filter(([k, v]) => !k.startsWith('_') && !note.drugs.includes(k) && new RegExp(v, 'iu').test(out)).map(([k]) => k);
  const lost = note.drugs.filter((d) => !new RegExp(D[d], 'iu').test(out));
  if (other.length || extra.length || lost.length) console.log(r.note, r.lang, 'other:', other.join(','), 'extra:', extra.join(','), 'lost:', lost.join(','));
}
