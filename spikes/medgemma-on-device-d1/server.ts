// Spike tooling (on-device-d1.md, never shipped): asks a llama-server the same 20 cases with the
// prompts the app builds (@firstline/shared/medgemma onDevice.ts, the server's own builders), the way
// apps/web/lib/medgemma/client.ts calls it, to tell apart "different hardware" from "different file".
//
//   bun spikes/medgemma-on-device-d1/server.ts --server http://127.0.0.1:8197 --save results/server-mac-cpu.jsonl
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isUnsure, lookFirstPrompt, readOnDeviceAnswer, triageSpecialtyPrompt } from '../../packages/shared/src/medgemma/index.ts';

const HERE = dirname(new URL(import.meta.url).pathname);
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const tmp = join(HERE, 'results', '.bench-20.json');
Bun.spawnSync(['bun', join(HERE, 'make_bench.ts'), '--label', 'server', '--cases', '20', '--out', tmp]);
const cfg = JSON.parse(readFileSync(tmp, 'utf8'));
const rows: string[] = [];
for (const c of cfg.cases) {
  for (const p of [triageSpecialtyPrompt(c.fields, cfg.specialties, 'telehealth'), lookFirstPrompt(c.fields)]) {
    const body = {
      messages: [
        { role: 'system', content: p.system },
        { role: 'user', content: p.user },
      ],
      temperature: 0,
      max_tokens: p.maxTokens,
      stream: false,
      response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: p.schema } },
    };
    const t0 = Date.now();
    const res = await fetch(`${arg('--server')}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j: any = await res.json();
    const text = j?.choices?.[0]?.message?.content ?? '';
    const answer = readOnDeviceAnswer(p.request, text, cfg.specialties);
    const a: any = answer.answer;
    rows.push(JSON.stringify({ id: c.id, request: p.request, ms: Date.now() - t0, text, answer: a, unsure: a.state === 'suggested' ? isUnsure(a.confidence) : null, timings: j?.timings }));
    console.log(c.id, p.request, Date.now() - t0, text.replace(/\s+/g, ' '));
  }
}
writeFileSync(arg('--save')!, rows.join('\n') + '\n', 'utf8');
Bun.spawnSync(['rm', '-f', tmp]);
