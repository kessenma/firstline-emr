import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const r of j) console.log(f.split('/').pop(), 'threads', r.n_threads, 'pp', r.n_prompt, 'tg', r.n_gen, r.avg_ts.toFixed(1), 'tok/s');
}
